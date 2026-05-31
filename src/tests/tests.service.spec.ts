import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { QuestionType, TestAccess, TestStatus, TestType } from '@prisma/client';
import { TestsService } from './tests.service';
import { createMockPrisma, PrismaMock } from '../test-utils/mock-prisma';

describe('TestsService', () => {
  let prisma: PrismaMock;
  let aiService: {
    buildAuthoringContext: jest.Mock;
    generateTestQuestions: jest.Mock;
    generateRecommendations: jest.Mock;
    evaluateTextAnswer: jest.Mock;
  };
  let service: TestsService;

  beforeEach(() => {
    prisma = createMockPrisma();
    aiService = {
      buildAuthoringContext: jest.fn(),
      generateTestQuestions: jest.fn(),
      generateRecommendations: jest.fn(),
      evaluateTextAnswer: jest.fn(),
    };
    service = new TestsService(prisma as any, aiService as any);
  });

  it('creates lesson tests only for the course creator', async () => {
    prisma.lesson.findUnique.mockResolvedValue({
      id: 'lesson-1',
      module: { course: { creatorId: 'teacher-1' } },
    });
    prisma.test.create.mockResolvedValue({ id: 'test-1' });

    await service.create({ title: 'Контроль' }, 'lesson-1', 'teacher-1');

    expect(prisma.test.create).toHaveBeenCalledWith({
      data: { title: 'Контроль', lessonId: 'lesson-1', creatorId: 'teacher-1' },
    });

    await expect(service.create({ title: 'Контроль' }, 'lesson-1', 'other')).rejects.toThrow(ForbiddenException);
  });

  it('starts published tests, reuses active attempts, and enforces attempt limits', async () => {
    prisma.test.findUnique.mockResolvedValue({
      id: 'test-1',
      status: TestStatus.PUBLISHED,
      lessonId: null,
      access: TestAccess.AUTH_LINK,
      creatorId: 'teacher-1',
      maxAttempts: 1,
    });
    prisma.testAttempt.findFirst.mockResolvedValueOnce({ id: 'active-attempt' });

    await expect(service.startTest('test-1', 'student-1')).resolves.toEqual({ id: 'active-attempt' });

    prisma.testAttempt.findFirst.mockResolvedValueOnce(null);
    prisma.testAttempt.count.mockResolvedValueOnce(1);

    await expect(service.startTest('test-1', 'student-1')).rejects.toThrow(ForbiddenException);
  });

  it('blocks enrolled-only lesson tests for users outside the course', async () => {
    prisma.test.findUnique.mockResolvedValue({
      id: 'test-1',
      status: TestStatus.PUBLISHED,
      lessonId: 'lesson-1',
      access: TestAccess.ENROLLED,
      creatorId: 'teacher-1',
      maxAttempts: null,
      lesson: { module: { course: { id: 'course-1' } } },
    });
    prisma.enrollment.findUnique.mockResolvedValue(null);

    await expect(service.startTest('test-1', 'student-1')).rejects.toThrow(ForbiddenException);
  });

  it('submits multiple-choice and true-false answers with calculated score', async () => {
    prisma.testAttempt.findFirst.mockResolvedValue({
      id: 'attempt-1',
      completed: false,
      test: {
        type: TestType.TEST,
        lesson: null,
        questions: [
          { id: 'q1', type: QuestionType.MULTIPLE_CHOICE, correctAnswer: 'A', options: ['A', 'B'] },
          { id: 'q2', type: QuestionType.TRUE_FALSE, correctAnswer: 'true', options: ['true', 'false'] },
        ],
      },
    });
    prisma.answer.create
      .mockResolvedValueOnce({ id: 'answer-1' })
      .mockResolvedValueOnce({ id: 'answer-2' });
    prisma.testAttempt.update.mockResolvedValue({ id: 'attempt-1', score: 50, completed: true });

    const result = await service.submitTest('test-1', {
      answers: [
        { questionId: 'q1', answer: 'A' },
        { questionId: 'q2', answer: 'false' },
      ],
    }, 'student-1');

    expect(result.score).toBe(50);
    expect(prisma.answer.create).toHaveBeenNthCalledWith(1, expect.objectContaining({
      data: expect.objectContaining({ isCorrect: true, feedback: expect.stringContaining('Правильный') }),
    }));
    expect(prisma.answer.create).toHaveBeenNthCalledWith(2, expect.objectContaining({
      data: expect.objectContaining({ isCorrect: false, feedback: expect.stringContaining('Неправильный') }),
    }));
  });

  it('returns survey submissions with null score and accepted feedback', async () => {
    prisma.testAttempt.findFirst.mockResolvedValue({
      id: 'attempt-1',
      completed: false,
      test: {
        type: TestType.SURVEY,
        lesson: null,
        questions: [{ id: 'q1', type: QuestionType.MULTIPLE_CHOICE, correctAnswer: '', options: ['Да', 'Нет'] }],
      },
    });
    prisma.answer.create.mockResolvedValue({ id: 'answer-1' });
    prisma.testAttempt.update.mockResolvedValue({ id: 'attempt-1', score: null, completed: true });

    await service.submitTest('survey-1', { answers: [{ questionId: 'q1', answer: 'Да' }] }, 'student-1');

    expect(prisma.testAttempt.update).toHaveBeenCalledWith(expect.objectContaining({
      data: { score: null, completed: true },
    }));
    expect(prisma.answer.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ isCorrect: null, feedback: 'Ответ принят' }),
    }));
  });

  it('builds statistics from attempts and answers', async () => {
    prisma.test.findUnique.mockResolvedValue({
      id: 'test-1',
      title: 'Контроль',
      type: TestType.TEST,
      creatorId: 'teacher-1',
      questions: [
        { id: 'q1', text: 'Выберите A', type: QuestionType.MULTIPLE_CHOICE, options: ['A', 'B'], correctAnswer: 'A', showStats: true },
      ],
      _count: { attempts: 3 },
    });
    prisma.testAttempt.count.mockResolvedValue(2);
    prisma.answer.findMany.mockResolvedValue([
      { questionId: 'q1', text: 'A', isCorrect: true },
      { questionId: 'q1', text: 'B', isCorrect: false },
    ]);
    prisma.testAttempt.aggregate.mockResolvedValue({ _avg: { score: 75 } });

    const stats = await service.getTestStatistics('test-1', 'teacher-1');

    expect(stats.avgScore).toBe(75);
    expect(stats.questions[0]).toMatchObject({
      total: 2,
      correctCount: 1,
      incorrectCount: 1,
      correctPercent: 50,
    });
  });

  it('generates lesson questions only when lesson content is rich enough', async () => {
    prisma.lesson.findUnique.mockResolvedValueOnce({
      title: 'Короткий',
      content: '<p>мало</p>',
      module: { course: { creatorId: 'teacher-1' } },
    });

    await expect(service.generateQuestions('lesson-1', 'teacher-1')).rejects.toThrow(BadRequestException);

    prisma.lesson.findUnique.mockResolvedValueOnce({
      id: 'lesson-1',
      title: 'Большой урок',
      content: '<p>Это подробный учебный материал, в котором достаточно текста для генерации вопросов по теме.</p>',
      module: { course: { creatorId: 'teacher-1' } },
    });
    aiService.buildAuthoringContext.mockResolvedValue({ text: 'Контекст курса' });
    aiService.generateTestQuestions.mockResolvedValue([{ text: 'Вопрос?' }]);

    await expect(service.generateQuestions('lesson-1', 'teacher-1', 3)).resolves.toEqual([{ text: 'Вопрос?' }]);
  });

  it('deletes all questions for users who can manage the test', async () => {
    prisma.test.findUnique.mockResolvedValue({
      id: 'test-1',
      creatorId: 'owner-1',
      lesson: { module: { course: { id: 'course-1' } } },
    });
    prisma.courseCoAuthor.findUnique.mockResolvedValue({
      fullAccess: false,
      canManageTests: true,
    });
    prisma.question.deleteMany.mockResolvedValue({ count: 3 });

    await expect(service.deleteAllQuestions('test-1', { userId: 'coauthor-1' } as any))
      .resolves.toEqual({ count: 3 });

    expect(prisma.question.deleteMany).toHaveBeenCalledWith({ where: { testId: 'test-1' } });
  });

  it('protects attempt results and recommendation generation by owner', async () => {
    prisma.testAttempt.findUnique.mockResolvedValueOnce(null);
    await expect(service.getAttemptById('missing', 'student-1')).rejects.toThrow(NotFoundException);

    prisma.testAttempt.findUnique.mockResolvedValueOnce({ id: 'attempt-1', userId: 'other' });
    await expect(service.generateRecommendationsForAttempt('attempt-1', 'student-1')).rejects.toThrow(ForbiddenException);

    prisma.testAttempt.findUnique.mockResolvedValueOnce({
      id: 'attempt-1',
      userId: 'student-1',
      test: { title: 'Контроль', questions: [] },
      answers: [{ text: 'A', isCorrect: true, question: { text: 'Q' } }],
    });
    aiService.generateRecommendations.mockResolvedValue('Повторите тему');

    await expect(service.generateRecommendationsForAttempt('attempt-1', 'student-1'))
      .resolves.toEqual({ recommendations: 'Повторите тему' });
  });
});
