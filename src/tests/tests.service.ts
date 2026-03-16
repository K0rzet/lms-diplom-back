import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AIService } from '../ai/ai.service';
import { CreateTestDto } from './dto/create-test.dto';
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

    if (test.status !== TestStatus.PUBLISHED) {
      throw new ForbiddenException('Тест еще не опубликован');
    }

    // Check if user is enrolled in the course
    const enrollment = await this.prisma.enrollment.findUnique({
      where: {
        userId_courseId: {
          userId,
          courseId: test.lesson.module.course.id,
        },
      },
    });

    if (!enrollment) {
      throw new ForbiddenException('Вы не записаны на этот курс');
    }

    // Check if user already has an attempt
    const existingAttempt = await this.prisma.testAttempt.findFirst({
      where: {
        userId,
        testId,
      },
    });

    if (existingAttempt) {
      return existingAttempt;
    }

    return this.prisma.testAttempt.create({
      data: {
        userId,
        testId,
      },
    });
  }

  async submitTest(testId: string, submitTestDto: SubmitTestDto, userId: string) {
    const attempt = await this.prisma.testAttempt.findFirst({
      where: {
        userId,
        testId,
      },
      include: {
        test: {
          include: {
            questions: true,
            lesson: true,
          },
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
    const testResults: { question: string; studentAnswer: string; isCorrect: boolean }[] = [];

    // Process answers
    for (const answerData of submitTestDto.answers) {
      const question = attempt.test.questions.find(q => q.id === answerData.questionId);
      if (!question) continue;

      let isCorrect = false;
      let feedback = '';
      let partialScore = 0;

      // Check answer based on question type
      if (question.type === QuestionType.MULTIPLE_CHOICE) {
        const correctAnswer = JSON.parse(question.correctAnswer);
        isCorrect = answerData.answer === correctAnswer;
        feedback = isCorrect 
          ? '✅ Правильный ответ!' 
          : `❌ Неправильный ответ. Правильный: ${correctAnswer}`;
        partialScore = isCorrect ? 100 : 0;
      } else if (question.type === QuestionType.TRUE_FALSE) {
        const correctAnswer = JSON.parse(question.correctAnswer);
        isCorrect = answerData.answer === correctAnswer.toString();
        feedback = isCorrect 
          ? '✅ Правильный ответ!' 
          : '❌ Неправильный ответ.';
        partialScore = isCorrect ? 100 : 0;
      } else if (question.type === QuestionType.TEXT) {
        // Use AI to evaluate text answers
        const evaluation = await this.aiService.evaluateTextAnswer(
          question.text,
          answerData.answer,
          question.correctAnswer,
          attempt.test.lesson?.content || undefined,
        );
        
        isCorrect = evaluation.isCorrect;
        partialScore = evaluation.score;
        feedback = `${evaluation.feedback}\n\n💡 Рекомендации: ${evaluation.suggestions.join(', ')}`;
      }

      if (isCorrect) {
        correctAnswers++;
      }
      totalScore += partialScore;

      testResults.push({
        question: question.text,
        studentAnswer: answerData.answer,
        isCorrect,
      });

      await this.prisma.answer.create({
        data: {
          text: answerData.answer,
          isCorrect,
          feedback,
          questionId: answerData.questionId,
          attemptId: attempt.id,
        },
      });
    }

    const score = totalScore / attempt.test.questions.length;

    // Generate AI recommendations
    const recommendations = await this.aiService.generateRecommendations(
      testResults,
      attempt.test.title,
    );

    const result = await this.prisma.testAttempt.update({
      where: { id: attempt.id },
      data: {
        score,
        completed: true,
      },
      include: {
        answers: {
          include: {
            question: true,
          },
        },
      },
    });

    return {
      ...result,
      recommendations,
      summary: {
        totalQuestions: attempt.test.questions.length,
        correctAnswers,
        score: Math.round(score),
        passed: score >= 60,
      },
    };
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
          },
        },
      },
    });

    if (!attempt) {
      throw new NotFoundException('Результаты теста не найдены');
    }

    return attempt;
  }
}