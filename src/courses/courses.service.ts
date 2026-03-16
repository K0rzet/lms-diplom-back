import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateCourseDto } from './dto/create-course.dto';
import { CreateModuleDto } from './dto/create-module.dto';
import { CreateLessonDto } from './dto/create-lesson.dto';
import { EnrollCourseDto } from './dto/enroll-course.dto';

interface SearchParams {
  search?: string;
  teacherId?: string;
  sortBy?: 'newest' | 'popular' | 'title';
}

@Injectable()
export class CoursesService {
  constructor(
    private prisma: PrismaService,
    private notificationsService: NotificationsService,
  ) {}

  async create(createCourseDto: CreateCourseDto, creatorId: string) {
    return this.prisma.course.create({
      data: {
        ...createCourseDto,
        creatorId,
      },
      include: {
        creator: {
          select: {
            firstName: true,
            lastName: true,
          },
        },
      },
    });
  }

  async findAll(params?: SearchParams) {
    const { search, teacherId, sortBy = 'newest' } = params || {};

    const where: any = {};

    // Поиск по названию и описанию
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    // Фильтрация по преподавателю
    if (teacherId) {
      where.creatorId = teacherId;
    }

    // Сортировка
    let orderBy: any = { createdAt: 'desc' }; // newest
    if (sortBy === 'popular') {
      orderBy = { enrollments: { _count: 'desc' } };
    } else if (sortBy === 'title') {
      orderBy = { title: 'asc' };
    }

    return this.prisma.course.findMany({
      where,
      orderBy,
      include: {
        creator: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
        _count: {
          select: {
            enrollments: true,
            modules: true,
          },
        },
      },
    });
  }

  async findOne(id: string) {
    const course = await this.prisma.course.findUnique({
      where: { id },
      include: {
        creator: {
          select: {
            firstName: true,
            lastName: true,
          },
        },
        modules: {
          include: {
            lessons: {
              include: {
                tests: {
                  select: {
                    id: true,
                    title: true,
                    status: true,
                  },
                },
              },
            },
          },
          orderBy: { order: 'asc' },
        },
        _count: {
          select: {
            enrollments: true,
          },
        },
      },
    });

    if (!course) {
      throw new NotFoundException('Курс не найден');
    }

    return course;
  }

  async update(id: string, updateData: Partial<CreateCourseDto>, userId: string) {
    const course = await this.prisma.course.findUnique({
      where: { id },
    });

    if (!course) {
      throw new NotFoundException('Курс не найден');
    }

    if (course.creatorId !== userId) {
      throw new ForbiddenException('У вас нет прав для редактирования этого курса');
    }

    return this.prisma.course.update({
      where: { id },
      data: updateData,
    });
  }

  async remove(id: string, userId: string) {
    const course = await this.prisma.course.findUnique({
      where: { id },
    });

    if (!course) {
      throw new NotFoundException('Курс не найден');
    }

    if (course.creatorId !== userId) {
      throw new ForbiddenException('У вас нет прав для удаления этого курса');
    }

    return this.prisma.course.delete({
      where: { id },
    });
  }

  async enroll(enrollCourseDto: EnrollCourseDto, userId: string) {
    const { courseId } = enrollCourseDto;

    // Check if already enrolled
    const existingEnrollment = await this.prisma.enrollment.findUnique({
      where: {
        userId_courseId: {
          userId,
          courseId,
        },
      },
    });

    if (existingEnrollment) {
      throw new ForbiddenException('Вы уже записаны на этот курс');
    }

    const enrollment = await this.prisma.enrollment.create({
      data: {
        userId,
        courseId,
      },
      include: {
        course: {
          select: {
            title: true,
            description: true,
          },
        },
      },
    });

    // Отправляем уведомление о записи
    await this.notificationsService.notifyEnrollment(
      userId,
      enrollment.course.title,
      courseId,
    );

    return enrollment;
  }

  async createModule(createModuleDto: CreateModuleDto, courseId: string, userId: string) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
    });

    if (!course) {
      throw new NotFoundException('Курс не найден');
    }

    if (course.creatorId !== userId) {
      throw new ForbiddenException('У вас нет прав для создания модулей в этом курсе');
    }

    return this.prisma.module.create({
      data: {
        ...createModuleDto,
        courseId,
      },
    });
  }

  async createLesson(createLessonDto: CreateLessonDto, moduleId: string, userId: string) {
    const module = await this.prisma.module.findUnique({
      where: { id: moduleId },
      include: { course: true },
    });

    if (!module) {
      throw new NotFoundException('Модуль не найден');
    }

    if (module.course.creatorId !== userId) {
      throw new ForbiddenException('У вас нет прав для создания уроков в этом модуле');
    }

    return this.prisma.lesson.create({
      data: {
        ...createLessonDto,
        moduleId,
      },
    });
  }
}