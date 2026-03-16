import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UserRole } from '@prisma/client';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    return this.prisma.user.findMany({
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        createdAt: true,
      },
    });
  }

  async findOne(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        bio: true,
        avatar: true,
        createdAt: true,
      },
    });
  }

  // Публичный профиль преподавателя
  async getTeacherProfile(teacherId: string) {
    const teacher = await this.prisma.user.findFirst({
      where: {
        id: teacherId,
        role: UserRole.TEACHER,
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        bio: true,
        avatar: true,
        createdAt: true,
        createdCourses: {
          include: {
            _count: {
              select: { enrollments: true, modules: true },
            },
          },
        },
      },
    });

    if (!teacher) {
      throw new NotFoundException('Преподаватель не найден');
    }

    // Статистика преподавателя
    const totalStudents = await this.prisma.enrollment.count({
      where: {
        course: { creatorId: teacherId },
      },
    });

    return {
      ...teacher,
      stats: {
        totalCourses: teacher.createdCourses.length,
        totalStudents,
      },
    };
  }

  // Список всех преподавателей
  async getTeachers() {
    return this.prisma.user.findMany({
      where: { role: UserRole.TEACHER },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        bio: true,
        avatar: true,
        _count: {
          select: { createdCourses: true },
        },
      },
    });
  }

  async getEnrollments(userId: string) {
    return this.prisma.enrollment.findMany({
      where: { userId },
      include: {
        course: {
          select: {
            id: true,
            title: true,
            description: true,
            creator: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
            _count: {
              select: { modules: true, enrollments: true },
            },
          },
        },
      },
    });
  }

  async getTestAttempts(userId: string) {
    return this.prisma.testAttempt.findMany({
      where: { userId },
      include: {
        test: {
          select: {
            id: true,
            title: true,
            lesson: {
              select: {
                title: true,
                module: {
                  select: {
                    title: true,
                    course: {
                      select: {
                        id: true,
                        title: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  // Обновление профиля
  async updateProfile(userId: string, data: { firstName?: string; lastName?: string; bio?: string }) {
    return this.prisma.user.update({
      where: { id: userId },
      data,
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        bio: true,
        avatar: true,
      },
    });
  }

  // Прогресс урока
  async markLessonComplete(userId: string, lessonId: string) {
    const existing = await this.prisma.lessonProgress.findUnique({
      where: {
        userId_lessonId: { userId, lessonId },
      },
    });

    if (existing) {
      return this.prisma.lessonProgress.update({
        where: { id: existing.id },
        data: {
          completed: true,
          completedAt: new Date(),
        },
      });
    }

    return this.prisma.lessonProgress.create({
      data: {
        userId,
        lessonId,
        completed: true,
        completedAt: new Date(),
      },
    });
  }

  // Получить прогресс курса
  async getCourseProgress(userId: string, courseId: string) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: {
        modules: {
          include: {
            lessons: {
              include: {
                progress: {
                  where: { userId },
                },
                tests: {
                  include: {
                    attempts: {
                      where: { userId, completed: true },
                      orderBy: { createdAt: 'desc' },
                      take: 1,
                    },
                  },
                },
              },
            },
          },
          orderBy: { order: 'asc' },
        },
      },
    });

    if (!course) {
      throw new NotFoundException('Курс не найден');
    }

    const totalLessons = course.modules.reduce((acc, m) => acc + m.lessons.length, 0);
    const completedLessons = course.modules.reduce(
      (acc, m) => acc + m.lessons.filter((l) => l.progress.some((p) => p.completed)).length,
      0,
    );

    const moduleProgress = course.modules.map((module) => ({
      id: module.id,
      title: module.title,
      lessons: module.lessons.map((lesson) => ({
        id: lesson.id,
        title: lesson.title,
        completed: lesson.progress.some((p) => p.completed),
        testScore: lesson.tests[0]?.attempts[0]?.score || null,
      })),
    }));

    return {
      courseId,
      totalLessons,
      completedLessons,
      progressPercent: totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0,
      modules: moduleProgress,
    };
  }
}