import { ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { CourseStatus, TestStatus } from '@prisma/client';
import { createHmac } from 'crypto';
import { EmbedService } from './embed.service';
import { createMockPrisma, PrismaMock } from '../test-utils/mock-prisma';

describe('EmbedService', () => {
  let prisma: PrismaMock;
  let service: EmbedService;

  beforeEach(() => {
    prisma = createMockPrisma();
    service = new EmbedService(prisma as any);
  });

  it('normalizes domains and prevents duplicates', async () => {
    prisma.allowedDomain.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'domain-1' });
    prisma.allowedDomain.create.mockResolvedValue({ id: 'domain-1', domain: 'example.com' });

    await service.addDomain('user-1', ' Example.COM ');

    expect(prisma.allowedDomain.create).toHaveBeenCalledWith({
      data: { userId: 'user-1', domain: 'example.com' },
    });
    await expect(service.addDomain('user-1', 'example.com')).rejects.toThrow(ConflictException);
  });

  it('matches origins against active domains and subdomains', async () => {
    prisma.allowedDomain.findMany.mockResolvedValue([{ domain: 'example.com' }]);

    await expect(service.isOriginAllowed('https://learn.example.com/path')).resolves.toBe(true);
    await expect(service.isOriginAllowed('not a url')).resolves.toBe(false);
  });

  it('creates anonymous embed sessions only when the key allows them', async () => {
    prisma.integrationKey.findUnique.mockResolvedValue({ id: 'key-1', apiKey: 'ek_1', isActive: true, allowAnonymous: true });
    prisma.embedSession.create.mockResolvedValue({ id: 'session-1', isAnonymous: true });

    await expect(service.validateEmbedAccess('ek_1')).resolves.toEqual({
      session: { id: 'session-1', isAnonymous: true },
      integrationKey: expect.objectContaining({ id: 'key-1' }),
    });

    prisma.integrationKey.findUnique.mockResolvedValueOnce({ id: 'key-1', apiKey: 'ek_1', isActive: true, allowAnonymous: false });
    await expect(service.validateEmbedAccess('ek_1')).rejects.toThrow(UnauthorizedException);
  });

  it('validates signed embed access and refreshes existing sessions', async () => {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const secretHash = 'secret-hash';
    const signature = createHmac('sha256', secretHash).update(`ek_1:external-1:${timestamp}`).digest('hex');
    prisma.integrationKey.findUnique.mockResolvedValue({
      id: 'key-1',
      apiKey: 'ek_1',
      isActive: true,
      allowAnonymous: false,
      secretHash,
    });
    prisma.embedSession.findUnique.mockResolvedValue({ id: 'session-1', externalUserId: 'external-1' });
    prisma.embedSession.update.mockResolvedValue({ id: 'session-1' });

    await service.validateEmbedAccess('ek_1', 'external-1', timestamp, signature);

    expect(prisma.embedSession.update).toHaveBeenCalledWith({
      where: { id: 'session-1' },
      data: { lastAccessedAt: expect.any(Date) },
    });
  });

  it('returns embeddable tests without correct answers', async () => {
    prisma.test.findUnique.mockResolvedValue({
      id: 'test-1',
      title: 'Проверка',
      description: 'Контроль',
      type: 'TEST',
      status: TestStatus.PUBLISHED,
      lessonId: null,
      isEmbeddable: true,
      lesson: null,
      questions: [
        { id: 'q1', text: 'Вопрос?', type: 'MULTIPLE_CHOICE', options: ['A'], showStats: true, correctAnswer: 'A' },
      ],
    });

    const test = await service.getEmbedTest('test-1');

    expect(test.questions[0]).toEqual({ id: 'q1', text: 'Вопрос?', type: 'MULTIPLE_CHOICE', options: ['A'], showStats: true });
  });

  it('blocks unpublished or non-embeddable content', async () => {
    prisma.course.findUnique.mockResolvedValue({
      status: CourseStatus.PUBLISHED,
      isEmbeddable: false,
    });

    await expect(service.getEmbedCourse('course-1')).rejects.toThrow(ForbiddenException);
  });
});
