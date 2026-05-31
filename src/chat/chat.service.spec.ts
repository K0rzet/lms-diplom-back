import { ChatService } from './chat.service';
import { createMockPrisma, PrismaMock } from '../test-utils/mock-prisma';

describe('ChatService', () => {
  let prisma: PrismaMock;
  let aiService: { buildAuthoringContext: jest.Mock; generateChatResponse: jest.Mock };
  let service: ChatService;

  beforeEach(() => {
    prisma = createMockPrisma();
    aiService = {
      buildAuthoringContext: jest.fn(),
      generateChatResponse: jest.fn(),
    };
    service = new ChatService(prisma as any, aiService as any);
  });

  it('stores user and AI messages with authoring context', async () => {
    prisma.chatMessage.create
      .mockResolvedValueOnce({ id: 'message-user', message: 'Что такое React?', isFromAI: false })
      .mockResolvedValueOnce({ id: 'message-ai', message: 'React - библиотека', isFromAI: true });
    prisma.chatMessage.findMany.mockResolvedValue([
      { isFromAI: false, message: 'Предыдущий вопрос' },
      { isFromAI: true, message: 'Предыдущий ответ' },
    ]);
    aiService.buildAuthoringContext.mockResolvedValue({
      courseTitle: 'Frontend',
      lessonTitle: 'React',
      text: 'Учебный контекст',
    });
    aiService.generateChatResponse.mockResolvedValue('React - библиотека');

    const result = await service.sendMessage(
      { message: 'Что такое React?' },
      'student-1',
      { courseId: 'course-1', lessonId: 'lesson-1' },
    );

    expect(result.aiMessage.id).toBe('message-ai');
    expect(aiService.generateChatResponse).toHaveBeenCalledWith('Что такое React?', expect.objectContaining({
      courseTitle: 'Frontend',
      lessonTitle: 'React',
      authoringContext: 'Учебный контекст',
    }));
  });

  it('reads and clears chat history by user', async () => {
    prisma.chatMessage.findMany.mockResolvedValue([{ id: 'message-1' }]);
    prisma.chatMessage.deleteMany.mockResolvedValue({ count: 1 });

    await expect(service.getChatHistory('student-1', 5)).resolves.toEqual([{ id: 'message-1' }]);
    await service.clearHistory('student-1');

    expect(prisma.chatMessage.findMany).toHaveBeenCalledWith({
      where: { userId: 'student-1' },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
    expect(prisma.chatMessage.deleteMany).toHaveBeenCalledWith({ where: { userId: 'student-1' } });
  });
});
