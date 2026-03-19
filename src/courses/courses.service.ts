import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateCourseDto } from './dto/create-course.dto';
import { CreateModuleDto } from './dto/create-module.dto';
import { CreateLessonDto } from './dto/create-lesson.dto';
import { UpdateModuleDto } from './dto/update-module.dto';
import { UpdateLessonDto } from './dto/update-lesson.dto';
import { CourseStatus, UserRole } from '@prisma/client';

interface SearchParams {
  search?: string;
  teacherId?: string;
  sortBy?: 'newest' | 'popular' | 'title';
  status?: string;
}

interface RequestUser {
  userId: string;
  role: UserRole;
}

@Injectable()
export class CoursesService {
  constructor(
    private prisma: PrismaService,
    private notificationsService: NotificationsService,
  ) {}

  private canManageCourse(course: { creatorId: string }, user: RequestUser): boolean {
    return course.creatorId === user.userId || user.role === UserRole.ADMIN;
  }

  async create(createCourseDto: CreateCourseDto, creatorId: string) {
    return this.prisma.course.create({
      data: {
        ...createCourseDto,
        status: CourseStatus.DRAFT,
        creatorId,
      },
      include: {
        creator: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  }

  async findAll(params?: SearchParams, user?: RequestUser) {
    const { search, teacherId, sortBy = 'newest', status } = params || {};

    const where: any = {};

    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (teacherId) {
      where.creatorId = teacherId;
      if (user && (teacherId === user.userId || user.role === UserRole.ADMIN)) {
        if (status && status !== 'ALL') {
          where.status = status;
        }
      } else {
        where.status = CourseStatus.PUBLISHED;
      }
    } else {
      where.status = CourseStatus.PUBLISHED;
    }

    let orderBy: any = { createdAt: 'desc' };
    if (sortBy === 'popular') {
      orderBy = { enrollments: { _count: 'desc' } };
    } else if (sortBy === 'title') {
      orderBy = { title: 'asc' };
    }

    return this.prisma.course.findMany({
      where,
      orderBy,
      include: {
        creator: { select: { id: true, firstName: true, lastName: true } },
        _count: { select: { enrollments: true, modules: true } },
      },
    });
  }

  async findOne(id: string, user?: RequestUser) {
    const course = await this.prisma.course.findUnique({
      where: { id },
      include: {
        creator: { select: { id: true, firstName: true, lastName: true } },
        modules: {
          include: {
            lessons: {
              include: {
                tests: { select: { id: true, title: true, status: true } },
              },
              orderBy: { order: 'asc' },
            },
            assignments: {
              select: { id: true, title: true, responseType: true, order: true, _count: { select: { submissions: true } } },
              orderBy: { order: 'asc' },
            },
          },
          orderBy: { order: 'asc' },
        },
        enrollments: user ? {
          where: { userId: user.userId },
          select: { id: true },
        } : false,
        _count: { select: { enrollments: true } },
      },
    });

    if (!course) {
      throw new NotFoundException('Курс не найден');
    }

    if (course.status !== CourseStatus.PUBLISHED) {
      if (!user || !this.canManageCourse(course, user)) {
        if (course.status === CourseStatus.ARCHIVED) {
          const isEnrolled = user ? await this.prisma.enrollment.findUnique({
            where: { userId_courseId: { userId: user.userId, courseId: id } },
          }) : null;
          if (!isEnrolled) {
            throw new NotFoundException('Курс не найден');
          }
        } else {
          throw new NotFoundException('Курс не найден');
        }
      }
    }

    const isOwner = user ? this.canManageCourse(course, user) : false;
    const isEnrolled = user && Array.isArray(course.enrollments) ? course.enrollments.length > 0 : false;

    if (!isOwner && !isEnrolled && course.status === CourseStatus.PUBLISHED) {
      return {
        ...course,
        isOwner,
        isEnrolled,
        modules: course.modules.map(m => ({
          ...m,
          lessons: m.lessons.map(l => ({
            ...l,
            content: null,
          })),
        })),
      };
    }

    return { ...course, isOwner, isEnrolled };
  }

  async update(id: string, updateData: Partial<CreateCourseDto>, user: RequestUser) {
    const course = await this.prisma.course.findUnique({ where: { id } });
    if (!course) throw new NotFoundException('Курс не найден');
    if (!this.canManageCourse(course, user)) {
      throw new ForbiddenException('У вас нет прав для редактирования этого курса');
    }
    return this.prisma.course.update({
      where: { id },
      data: updateData,
      include: {
        creator: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  }

  async updateStatus(id: string, status: CourseStatus, user: RequestUser) {
    const course = await this.prisma.course.findUnique({ where: { id } });
    if (!course) throw new NotFoundException('Курс не найден');
    if (!this.canManageCourse(course, user)) {
      throw new ForbiddenException('У вас нет прав для изменения статуса курса');
    }
    return this.prisma.course.update({
      where: { id },
      data: { status },
      include: {
        creator: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  }

  async remove(id: string, user: RequestUser) {
    const course = await this.prisma.course.findUnique({ where: { id } });
    if (!course) throw new NotFoundException('Курс не найден');
    if (!this.canManageCourse(course, user)) {
      throw new ForbiddenException('У вас нет прав для удаления этого курса');
    }
    return this.prisma.course.delete({ where: { id } });
  }

  async enroll(courseId: string, userId: string) {
    const course = await this.prisma.course.findUnique({ where: { id: courseId } });
    if (!course) throw new NotFoundException('Курс не найден');
    if (course.status !== CourseStatus.PUBLISHED) {
      throw new ForbiddenException('Запись возможна только на опубликованные курсы');
    }
    if (course.creatorId === userId) {
      throw new ForbiddenException('Преподаватель не может записаться на свой курс');
    }

    const existing = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
    if (existing) throw new ForbiddenException('Вы уже записаны на этот курс');

    const enrollment = await this.prisma.enrollment.create({
      data: { userId, courseId },
      include: { course: { select: { title: true, description: true } } },
    });

    await this.notificationsService.notifyEnrollment(userId, enrollment.course.title, courseId);
    return enrollment;
  }

  async createModule(dto: CreateModuleDto, courseId: string, user: RequestUser) {
    const course = await this.prisma.course.findUnique({ where: { id: courseId } });
    if (!course) throw new NotFoundException('Курс не найден');
    if (!this.canManageCourse(course, user)) {
      throw new ForbiddenException('У вас нет прав для создания модулей в этом курсе');
    }
    return this.prisma.module.create({
      data: { ...dto, courseId },
    });
  }

  async updateModule(moduleId: string, dto: UpdateModuleDto, user: RequestUser) {
    const module = await this.prisma.module.findUnique({
      where: { id: moduleId },
      include: { course: true },
    });
    if (!module) throw new NotFoundException('Модуль не найден');
    if (!this.canManageCourse(module.course, user)) {
      throw new ForbiddenException('У вас нет прав для редактирования этого модуля');
    }
    return this.prisma.module.update({ where: { id: moduleId }, data: dto });
  }

  async removeModule(moduleId: string, user: RequestUser) {
    const module = await this.prisma.module.findUnique({
      where: { id: moduleId },
      include: { course: true },
    });
    if (!module) throw new NotFoundException('Модуль не найден');
    if (!this.canManageCourse(module.course, user)) {
      throw new ForbiddenException('У вас нет прав для удаления этого модуля');
    }
    return this.prisma.module.delete({ where: { id: moduleId } });
  }

  async createLesson(dto: CreateLessonDto, moduleId: string, user: RequestUser) {
    const module = await this.prisma.module.findUnique({
      where: { id: moduleId },
      include: { course: true },
    });
    if (!module) throw new NotFoundException('Модуль не найден');
    if (!this.canManageCourse(module.course, user)) {
      throw new ForbiddenException('У вас нет прав для создания уроков в этом модуле');
    }
    return this.prisma.lesson.create({ data: { ...dto, moduleId } });
  }

  async updateLesson(lessonId: string, dto: UpdateLessonDto, user: RequestUser) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      include: { module: { include: { course: true } } },
    });
    if (!lesson) throw new NotFoundException('Урок не найден');
    if (!this.canManageCourse(lesson.module.course, user)) {
      throw new ForbiddenException('У вас нет прав для редактирования этого урока');
    }
    return this.prisma.lesson.update({ where: { id: lessonId }, data: dto });
  }

  async removeLesson(lessonId: string, user: RequestUser) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      include: { module: { include: { course: true } } },
    });
    if (!lesson) throw new NotFoundException('Урок не найден');
    if (!this.canManageCourse(lesson.module.course, user)) {
      throw new ForbiddenException('У вас нет прав для удаления этого урока');
    }
    return this.prisma.lesson.delete({ where: { id: lessonId } });
  }

  async getLesson(lessonId: string, user: RequestUser) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      include: {
        module: {
          include: {
            course: {
              select: { id: true, title: true, creatorId: true, status: true },
            },
            lessons: {
              select: { id: true, title: true, order: true },
              orderBy: { order: 'asc' },
            },
          },
        },
        tests: {
          include: {
            questions: { select: { id: true } },
            attempts: {
              where: { userId: user.userId },
              select: { id: true, score: true, completed: true },
              orderBy: { createdAt: 'desc' },
            },
          },
        },
        progress: {
          where: { userId: user.userId },
          select: { completed: true },
        },
      },
    });

    if (!lesson) throw new NotFoundException('Урок не найден');

    const course = lesson.module.course;
    const allLessons = lesson.module.lessons;
    const currentIdx = allLessons.findIndex(l => l.id === lessonId);

    const prevLesson = currentIdx > 0 ? allLessons[currentIdx - 1] : undefined;
    const nextLesson = currentIdx < allLessons.length - 1 ? allLessons[currentIdx + 1] : undefined;

    return {
      id: lesson.id,
      title: lesson.title,
      content: lesson.content || '',
      order: lesson.order,
      moduleId: lesson.module.id,
      moduleName: lesson.module.title,
      courseId: course.id,
      courseName: course.title,
      isCompleted: lesson.progress.length > 0 && lesson.progress[0].completed,
      tests: lesson.tests.map(t => ({
        id: t.id,
        title: t.title,
        description: t.description,
        status: t.status,
        questionsCount: t.questions.length,
        userAttempts: t.attempts.length,
        bestScore: t.attempts.length > 0
          ? Math.max(...t.attempts.filter(a => a.completed).map(a => a.score ?? 0))
          : undefined,
      })),
      prevLesson: prevLesson ? { id: prevLesson.id, title: prevLesson.title } : undefined,
      nextLesson: nextLesson ? { id: nextLesson.id, title: nextLesson.title } : undefined,
    };
  }
}
