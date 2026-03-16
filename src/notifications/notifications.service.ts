import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationType } from '@prisma/client';

@Injectable()
export class NotificationsService {
  constructor(private prisma: PrismaService) {}

  async create(
    userId: string,
    type: NotificationType,
    title: string,
    message: string,
    data?: Record<string, any>,
  ) {
    return this.prisma.notification.create({
      data: {
        userId,
        type,
        title,
        message,
        data: data ? JSON.stringify(data) : null,
      },
    });
  }

  async findAllByUser(userId: string, limit: number = 20) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async getUnreadCount(userId: string) {
    return this.prisma.notification.count({
      where: {
        userId,
        isRead: false,
      },
    });
  }

  async markAsRead(id: string, userId: string) {
    return this.prisma.notification.updateMany({
      where: {
        id,
        userId,
      },
      data: { isRead: true },
    });
  }

  async markAllAsRead(userId: string) {
    return this.prisma.notification.updateMany({
      where: {
        userId,
        isRead: false,
      },
      data: { isRead: true },
    });
  }

  // Хелперы для создания типовых уведомлений
  async notifyEnrollment(userId: string, courseTitle: string, courseId: string) {
    return this.create(
      userId,
      NotificationType.ENROLLMENT,
      'Запись на курс',
      `Вы успешно записались на курс "${courseTitle}"`,
      { courseId },
    );
  }

  async notifyTestCompleted(
    userId: string,
    testTitle: string,
    score: number,
    testId: string,
  ) {
    return this.create(
      userId,
      NotificationType.TEST_COMPLETED,
      'Тест завершён',
      `Вы прошли тест "${testTitle}" с результатом ${Math.round(score)}%`,
      { testId, score },
    );
  }

  async notifyNewLesson(
    userIds: string[],
    courseTitle: string,
    lessonTitle: string,
    lessonId: string,
  ) {
    const notifications = userIds.map((userId) => ({
      userId,
      type: NotificationType.NEW_LESSON,
      title: 'Новый урок',
      message: `В курсе "${courseTitle}" добавлен новый урок: "${lessonTitle}"`,
      data: JSON.stringify({ lessonId }),
    }));

    return this.prisma.notification.createMany({
      data: notifications,
    });
  }

  async notifyCourseUpdated(
    userIds: string[],
    courseTitle: string,
    courseId: string,
  ) {
    const notifications = userIds.map((userId) => ({
      userId,
      type: NotificationType.COURSE_UPDATED,
      title: 'Курс обновлён',
      message: `Курс "${courseTitle}" был обновлён`,
      data: JSON.stringify({ courseId }),
    }));

    return this.prisma.notification.createMany({
      data: notifications,
    });
  }
}

