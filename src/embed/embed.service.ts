import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TestStatus } from '@prisma/client';

@Injectable()
export class EmbedService {
  constructor(private prisma: PrismaService) {}

  async getEmbedTest(id: string) {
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

    if (test.status !== TestStatus.PUBLISHED) {
      throw new ForbiddenException('Тест не опубликован');
    }

    return {
      id: test.id,
      title: test.title,
      description: test.description,
      questions: test.questions.map(question => ({
        id: question.id,
        text: question.text,
        type: question.type,
        options: question.options,
        // Не возвращаем правильные ответы для встраивания
      })),
      course: {
        id: test.lesson.module.course.id,
        title: test.lesson.module.course.title,
      },
    };
  }

  async getPublicEmbedTest(id: string) {
    // Публичный доступ к тесту для встраивания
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

    if (test.status !== TestStatus.PUBLISHED) {
      throw new ForbiddenException('Тест не опубликован');
    }

    return {
      id: test.id,
      title: test.title,
      description: test.description,
      questions: test.questions.map(question => ({
        id: question.id,
        text: question.text,
        type: question.type,
        options: question.options,
      })),
      course: {
        id: test.lesson.module.course.id,
        title: test.lesson.module.course.title,
      },
    };
  }

  async startEmbedTest(testId: string, userId: string) {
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
      throw new ForbiddenException('Тест не опубликован');
    }

    // Проверяем, есть ли уже попытка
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

  async submitEmbedTest(testId: string, userId: string) {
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
      },
    });

    if (!attempt) {
      throw new NotFoundException('Попытка прохождения теста не найдена');
    }

    if (attempt.completed) {
      throw new ForbiddenException('Тест уже пройден');
    }

    // Здесь можно добавить логику для получения ответов из запроса
    // Пока возвращаем базовую информацию о попытке
    return {
      id: attempt.id,
      testId: attempt.testId,
      userId: attempt.userId,
      completed: attempt.completed,
      score: attempt.score,
      createdAt: attempt.createdAt,
    };
  }
}