import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AIService } from '../ai/ai.service';
import { CreateTestDto } from './dto/create-test.dto';
import { UpdateTestDto } from './dto/update-test.dto';
import { CreateQuestionDto } from './dto/create-question.dto';
import { SubmitTestDto } from './dto/submit-test.dto';
import { TestStatus, QuestionType } from '@prisma/client';

@Injectable()
export class TestsService {
  constructor(
    private prisma: PrismaService,
    private aiService: AIService,
  ) {}

  async create(createTestDto: CreateTestDto, lessonId: string, userId: string) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      include: { module: { include: { course: true } } },
    });

    if (!lesson) {
      throw new NotFoundException('Урок не найден');
    }

    if (lesson.module.course.creatorId !== userId) {
      throw new ForbiddenException('У вас нет прав для создания тестов в этом уроке');
    }

    return this.prisma.test.create({
      data: {
        ...createTestDto,
        lessonId,
      },
    });
  }

  async findOne(id: string) {
    const test = await this.prisma.test.findUnique({
      where: { id },
      include: {
        lesson: {
          include: {
            module: {
              include: {
                course: true,
              },
            },
          },
        },
        questions: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!test) {
      throw new NotFoundException('Тест не найден');
    }

    return test;
  }

  async publishTest(id: string, userId: string) {
    const test = await this.prisma.test.findUnique({
      where: { id },
      include: {
        lesson: {
          include: {
            module: {
              include: {
                course: true,
              },
            },
          },
        },
      },
    });

    if (!test) {
      throw new NotFoundException('Тест не найден');
    }

    if (test.lesson.module.course.creatorId !== userId) {
      throw new ForbiddenException('У вас нет прав для публикации этого теста');
    }

    return this.prisma.test.update({
      where: { id },
      data: { status: TestStatus.PUBLISHED },
    });
  }

  async updateTest(id: string, dto: UpdateTestDto, userId: string) {
    const test = await this.prisma.test.findUnique({
      where: { id },
      include: { lesson: { include: { module: { include: { course: true } } } } },
    });
    if (!test) throw new NotFoundException('Тест не найден');
    if (test.lesson.module.course.creatorId !== userId) {
      throw new ForbiddenException('Нет прав');
    }
    const data: Record<string, unknown> = {};
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.maxAttempts !== undefined) data.maxAttempts = dto.maxAttempts;
    return this.prisma.test.update({ where: { id }, data });
  }

  async createQuestion(createQuestionDto: CreateQuestionDto, testId: string, userId: string) {
    const test = await this.prisma.test.findUnique({
      where: { id: testId },
      include: {
        lesson: {
          include: {
            module: {
              include: {
                course: true,
              },
            },
          },
        },
      },
    });

    if (!test) {
      throw new NotFoundException('Тест не найден');
    }

    if (test.lesson.module.course.creatorId !== userId) {
      throw new ForbiddenException('У вас нет прав для создания вопросов в этом тесте');
    }

    return this.prisma.question.create({
      data: {
        ...createQuestionDto,
        testId,
      },
    });
  }

  async startTest(testId: string, userId: string) {
    const test = await this.prisma.test.findUnique({
      where: { id: testId },
      include: {
        lesson: { include: { module: { include: { course: true } } } },
      },
    });

    if (!test) throw new NotFoundException('Тест не найден');
    if (test.status !== TestStatus.PUBLISHED) {
      throw new ForbiddenException('Тест еще не опубликован');
    }

    const enrollment = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId: test.lesson.module.course.id } },
    });
    if (!enrollment) throw new ForbiddenException('Вы не записаны на этот курс');

    const activeAttempt = await this.prisma.testAttempt.findFirst({
      where: { userId, testId, completed: false },
    });
    if (activeAttempt) return activeAttempt;

    const completedCount = await this.prisma.testAttempt.count({
      where: { userId, testId, completed: true },
    });

    if (test.maxAttempts !== null && completedCount >= test.maxAttempts) {
      throw new ForbiddenException(
        `Достигнут лимит попыток (${test.maxAttempts}). Больше попыток нет.`,
      );
    }

    return this.prisma.testAttempt.create({
      data: { userId, testId },
    });
  }

  async submitTest(testId: string, submitTestDto: SubmitTestDto, userId: string) {
    const attempt = await this.prisma.testAttempt.findFirst({
      where: { userId, testId, completed: false },
      include: {
        test: {
          include: { questions: true, lesson: true },
        },
      },
    });

    if (!attempt) {
      throw new NotFoundException('Попытка прохождения теста не найдена');
    }

    if (attempt.completed) {
      throw new ForbiddenException('Тест уже пройден');
    }

    let totalScore = 0;
    let correctAnswers = 0;
    const textAnswerIds: string[] = [];

    for (const answerData of submitTestDto.answers) {
      const question = attempt.test.questions.find(q => q.id === answerData.questionId);
      if (!question) continue;

      let isCorrect = false;
      let feedback = '';
      let partialScore = 0;

      if (question.type === QuestionType.MULTIPLE_CHOICE) {
        let correctAnswer: string;
        try { correctAnswer = JSON.parse(question.correctAnswer); } catch { correctAnswer = question.correctAnswer; }
        isCorrect = answerData.answer === correctAnswer;
        feedback = isCorrect
          ? '✅ Правильный ответ!'
          : `❌ Неправильный ответ. Правильный: ${correctAnswer}`;
        partialScore = isCorrect ? 100 : 0;
      } else if (question.type === QuestionType.TRUE_FALSE) {
        let correctAnswer: string;
        try { correctAnswer = JSON.parse(question.correctAnswer)?.toString(); } catch { correctAnswer = question.correctAnswer; }
        isCorrect = answerData.answer === correctAnswer;
        feedback = isCorrect
          ? '✅ Правильный ответ!'
          : '❌ Неправильный ответ.';
        partialScore = isCorrect ? 100 : 0;
      } else if (question.type === QuestionType.TEXT) {
        feedback = '⏳ Ожидает AI-проверки';
        partialScore = 0;
      }

      if (isCorrect) correctAnswers++;
      totalScore += partialScore;

      const answer = await this.prisma.answer.create({
        data: {
          text: answerData.answer,
          isCorrect: question.type === QuestionType.TEXT ? null : isCorrect,
          feedback,
          questionId: answerData.questionId,
          attemptId: attempt.id,
        },
      });

      if (question.type === QuestionType.TEXT) {
        textAnswerIds.push(answer.id);
      }
    }

    const nonTextCount = attempt.test.questions.filter(q => q.type !== QuestionType.TEXT).length;
    const score = nonTextCount > 0 ? totalScore / nonTextCount : 0;

    const result = await this.prisma.testAttempt.update({
      where: { id: attempt.id },
      data: { score, completed: true },
      include: {
        answers: { include: { question: true } },
      },
    });

    if (textAnswerIds.length > 0) {
      this.evaluateTextAnswersInBackground(attempt.id, attempt.test.lesson?.content || undefined).catch(() => {});
    }

    return result;
  }

  private async evaluateTextAnswersInBackground(attemptId: string, lessonContent?: string) {
    const attempt = await this.prisma.testAttempt.findUnique({
      where: { id: attemptId },
      include: {
        test: { include: { questions: true } },
        answers: { include: { question: true } },
      },
    });
    if (!attempt) return;

    let updatedScore = 0;
    let totalQuestions = attempt.test.questions.length;

    for (const answer of attempt.answers) {
      if (answer.question.type === QuestionType.TEXT && answer.isCorrect === null) {
        try {
          const evaluation = await this.aiService.evaluateTextAnswer(
            answer.question.text,
            answer.text,
            answer.question.correctAnswer,
            lessonContent,
          );
          await this.prisma.answer.update({
            where: { id: answer.id },
            data: {
              isCorrect: evaluation.isCorrect,
              feedback: `${evaluation.feedback}\n\n💡 Рекомендации: ${evaluation.suggestions.join(', ')}`,
            },
          });
          updatedScore += evaluation.score;
        } catch {
          await this.prisma.answer.update({
            where: { id: answer.id },
            data: { feedback: '⚠️ AI-проверка не удалась. Ожидает ручной проверки.' },
          });
        }
      } else {
        updatedScore += answer.isCorrect ? 100 : 0;
      }
    }

    const finalScore = totalQuestions > 0 ? updatedScore / totalQuestions : 0;
    await this.prisma.testAttempt.update({
      where: { id: attemptId },
      data: { score: finalScore },
    });
  }

  // Генерация вопросов с помощью AI
  async generateQuestions(lessonId: string, userId: string, count: number = 5) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      include: {
        module: {
          include: {
            course: true,
          },
        },
      },
    });

    if (!lesson) {
      throw new NotFoundException('Урок не найден');
    }

    if (lesson.module.course.creatorId !== userId) {
      throw new ForbiddenException('У вас нет прав для генерации вопросов');
    }

    if (!lesson.content || lesson.content.trim().length < 100) {
      throw new ForbiddenException('Содержимое урока слишком короткое для генерации вопросов');
    }

    const questions = await this.aiService.generateTestQuestions(
      lesson.content,
      lesson.title,
      count,
    );

    return questions;
  }

  async getMyAttempts(testId: string, userId: string) {
    return this.prisma.testAttempt.findMany({
      where: { testId, userId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        score: true,
        completed: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async getAttemptById(attemptId: string, userId: string) {
    const attempt = await this.prisma.testAttempt.findUnique({
      where: { id: attemptId },
      include: {
        test: {
          include: {
            questions: true,
            lesson: { include: { module: { include: { course: { select: { id: true, title: true } } } } } },
          },
        },
        answers: {
          include: { question: true, files: true },
        },
      },
    });
    if (!attempt) throw new NotFoundException('Попытка не найдена');
    if (attempt.userId !== userId) throw new ForbiddenException('Нет доступа');
    return attempt;
  }

  async generateRecommendationsForAttempt(attemptId: string, userId: string) {
    const attempt = await this.prisma.testAttempt.findUnique({
      where: { id: attemptId },
      include: {
        test: { include: { questions: true } },
        answers: { include: { question: true } },
      },
    });
    if (!attempt) throw new NotFoundException('Попытка не найдена');
    if (attempt.userId !== userId) throw new ForbiddenException('Нет доступа');

    const testResults = attempt.answers.map(a => ({
      question: a.question.text,
      studentAnswer: a.text,
      isCorrect: a.isCorrect ?? false,
    }));

    const recommendations = await this.aiService.generateRecommendations(
      testResults,
      attempt.test.title,
    );
    return { recommendations };
  }

  async getTestResults(testId: string, userId: string) {
    const attempt = await this.prisma.testAttempt.findFirst({
      where: {
        userId,
        testId,
      },
      include: {
        test: {
          include: {
            questions: true,
          },
        },
        answers: {
          include: {
            question: true,
            files: true,
          },
        },
      },
    });

    if (!attempt) {
      throw new NotFoundException('Результаты теста не найдены');
    }

    return attempt;
  }

  async uploadAnswerFile(answerId: string, file: Express.Multer.File, userId: string) {
    const answer = await this.prisma.answer.findUnique({
      where: { id: answerId },
      include: { attempt: true },
    });
    if (!answer) throw new NotFoundException('Ответ не найден');
    if (answer.attempt.userId !== userId) {
      throw new ForbiddenException('Нет прав');
    }

    const originalName = (() => {
      try { return Buffer.from(file.originalname, 'latin1').toString('utf8'); }
      catch { return file.originalname; }
    })();

    const rel = file.path.replace(/\\/g, '/');
    const idx = rel.indexOf('uploads/');
    const url = `/${rel.substring(idx)}`;

    return this.prisma.answerFile.create({
      data: {
        filename: file.filename,
        originalName,
        mimeType: file.mimetype,
        size: file.size,
        url,
        answerId,
      },
    });
  }
}