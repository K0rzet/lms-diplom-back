import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UserRole } from '@prisma/client';

@Injectable()
export class AdminService {
  constructor(private prisma: PrismaService) {}

  // Получить всех пользователей
  async getUsers(page: number = 1, limit: number = 20, search?: string) {
    const skip = (page - 1) * limit;

    const where: any = {};
    if (search) {
      where.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
          isActive: true,
          createdAt: true,
          _count: {
            select: {
              enrollments: true,
              createdCourses: true,
              testAttempts: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      users,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // Изменить роль пользователя
  async changeUserRole(userId: string, newRole: UserRole, adminId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('Пользователь не найден');
    }

    if (userId === adminId) {
      throw new ForbiddenException('Нельзя изменить свою роль');
    }

    return this.prisma.user.update({
      where: { id: userId },
      data: { role: newRole },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
      },
    });
  }

  // Заблокировать/разблокировать пользователя
  async toggleUserActive(userId: string, adminId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('Пользователь не найден');
    }

    if (userId === adminId) {
      throw new ForbiddenException('Нельзя заблокировать себя');
    }

    return this.prisma.user.update({
      where: { id: userId },
      data: { isActive: !user.isActive },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        isActive: true,
      },
    });
  }

  // Удалить пользователя
  async deleteUser(userId: string, adminId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('Пользователь не найден');
    }

    if (userId === adminId) {
      throw new ForbiddenException('Нельзя удалить себя');
    }

    return this.prisma.user.delete({
      where: { id: userId },
    });
  }

  // Получить все курсы для модерации
  async getCourses(page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;

    const [courses, total] = await Promise.all([
      this.prisma.course.findMany({
        skip,
        take: limit,
        include: {
          creator: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
          _count: {
            select: { enrollments: true, modules: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.course.count(),
    ]);

    return {
      courses,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // Удалить курс (админ может удалить любой курс)
  async deleteCourse(courseId: string) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
    });

    if (!course) {
      throw new NotFoundException('Курс не найден');
    }

    return this.prisma.course.delete({
      where: { id: courseId },
    });
  }

  // Системная статистика
  async getSystemStats() {
    const [
      totalUsers,
      activeUsers,
      totalCourses,
      totalEnrollments,
      totalTests,
      totalTestAttempts,
      totalChatMessages,
      recentUsers,
      recentEnrollments,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { isActive: true } }),
      this.prisma.course.count(),
      this.prisma.enrollment.count(),
      this.prisma.test.count(),
      this.prisma.testAttempt.count(),
      this.prisma.chatMessage.count(),
      this.prisma.user.count({
        where: {
          createdAt: {
            gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000), // За последние 7 дней
          },
        },
      }),
      this.prisma.enrollment.count({
        where: {
          enrolledAt: {
            gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
          },
        },
      }),
    ]);

    // Распределение ролей
    const roleDistribution = await this.prisma.user.groupBy({
      by: ['role'],
      _count: { role: true },
    });

    return {
      users: {
        total: totalUsers,
        active: activeUsers,
        newThisWeek: recentUsers,
      },
      courses: {
        total: totalCourses,
      },
      enrollments: {
        total: totalEnrollments,
        newThisWeek: recentEnrollments,
      },
      tests: {
        total: totalTests,
        attempts: totalTestAttempts,
      },
      chat: {
        totalMessages: totalChatMessages,
      },
      roleDistribution: roleDistribution.map((r) => ({
        role: r.role,
        count: r._count.role,
      })),
    };
  }
}

