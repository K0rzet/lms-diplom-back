import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AssignmentResponseType, UserRole } from '@prisma/client';
import { AssignmentsService } from './assignments.service';
import { createMockPrisma, PrismaMock } from '../test-utils/mock-prisma';

describe('AssignmentsService', () => {
  let prisma: PrismaMock;
  let aiService: { evaluateTextAnswer: jest.Mock };
  let service: AssignmentsService;

  const teacher = { userId: 'teacher-1', role: UserRole.TEACHER };
  const admin = { userId: 'admin-1', role: UserRole.ADMIN };
  const studentId = 'student-1';

  beforeEach(() => {
    prisma = createMockPrisma();
    aiService = { evaluateTextAnswer: jest.fn() };
    service = new AssignmentsService(prisma as any, aiService as any);
  });

  it('creates assignments only for course owners or admins', async () => {
    prisma.module.findUnique.mockResolvedValue({ id: 'module-1', course: { creatorId: teacher.userId } });
    prisma.assignment.create.mockResolvedValue({ id: 'assignment-1' });

    await service.create({ title: 'Практика', order: 1 }, 'module-1', teacher);

    expect(prisma.assignment.create).toHaveBeenCalledWith({
      data: { title: 'Практика', order: 1, moduleId: 'module-1' },
    });

    await expect(service.create({ title: 'Практика', order: 1 }, 'module-1', { userId: 'other', role: UserRole.TEACHER }))
      .rejects.toThrow(ForbiddenException);
  });

  it('returns assignment with the current student submission', async () => {
    prisma.assignment.findUnique.mockResolvedValue({ id: 'assignment-1', title: 'Практика' });
    prisma.assignmentSubmission.findUnique.mockResolvedValue({ id: 'submission-1', files: [] });

    await expect(service.getById('assignment-1', studentId)).resolves.toEqual({
      id: 'assignment-1',
      title: 'Практика',
      submission: { id: 'submission-1', files: [] },
    });
  });

  it('validates submission requirements and stores uploaded files', async () => {
    prisma.assignment.findUnique.mockResolvedValue({
      id: 'assignment-1',
      responseType: AssignmentResponseType.FILE_ONLY,
    });

    await expect(service.submit('assignment-1', studentId)).rejects.toThrow(BadRequestException);

    prisma.assignment.findUnique.mockResolvedValue({
      id: 'assignment-1',
      responseType: AssignmentResponseType.TEXT_WITH_FILE,
    });
    prisma.assignmentSubmission.findUnique.mockResolvedValue(null);
    prisma.assignmentSubmission.create.mockResolvedValue({ id: 'submission-1' });
    prisma.assignmentSubmission.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: 'submission-1',
      files: [{ originalName: 'answer.pdf' }],
    });

    const file = {
      filename: 'answer.pdf',
      originalname: 'answer.pdf',
      mimetype: 'application/pdf',
      size: 1024,
      path: '/tmp/uploads/documents/answer.pdf',
    } as Express.Multer.File;

    await service.submit('assignment-1', studentId, 'Ответ', [file]);

    expect(prisma.submissionFile.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({
        filename: 'answer.pdf',
        mimeType: 'application/pdf',
        url: '/uploads/documents/answer.pdf',
      })],
    });
  });

  it('grades and AI-grades submissions only for managers', async () => {
    prisma.assignmentSubmission.findUnique.mockResolvedValueOnce({
      id: 'submission-1',
      assignment: { module: { course: { creatorId: teacher.userId } } },
    });
    prisma.assignmentSubmission.update.mockResolvedValue({ id: 'submission-1', grade: 95 });

    await service.grade('submission-1', { grade: 95, feedback: 'Отлично' }, teacher);

    expect(prisma.assignmentSubmission.update).toHaveBeenCalledWith(expect.objectContaining({
      data: { grade: 95, feedback: 'Отлично', status: 'GRADED' },
    }));

    prisma.assignmentSubmission.findUnique.mockResolvedValueOnce({
      id: 'submission-2',
      text: 'Ответ',
      assignmentId: 'assignment-1',
      assignment: { title: 'Эссе', description: 'Аргументы' },
    });
    prisma.assignment.findUnique.mockResolvedValueOnce({
      module: { course: { creatorId: 'other' } },
    });
    aiService.evaluateTextAnswer.mockResolvedValue({ score: 88, feedback: 'Хорошо' });

    await service.aiGrade('submission-2', admin);

    expect(aiService.evaluateTextAnswer).toHaveBeenCalledWith(
      'Эссе\nАргументы',
      'Ответ',
      'Развёрнутый корректный ответ на задание',
    );
  });

  it('throws for missing assignment records', async () => {
    prisma.assignment.findUnique.mockResolvedValue(null);

    await expect(service.getById('missing', studentId)).rejects.toThrow(NotFoundException);
  });
});
