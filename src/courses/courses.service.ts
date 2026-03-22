import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateCourseDto } from './dto/create-course.dto';
import { CreateModuleDto } from './dto/create-module.dto';
import { CreateLessonDto } from './dto/create-lesson.dto';
import { UpdateModuleDto } from './dto/update-module.dto';
import { UpdateLessonDto } from './dto/update-lesson.dto';
import { AddCoAuthorDto, UpdateCoAuthorDto } from './dto/add-co-author.dto';
import { EnrollStudentDto, EnrollGroupDto } from './dto/enroll-student.dto';
import { CourseStatus, EnrollmentType, EnrollmentRequestStatus, UserRole } from '@prisma/client';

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

type CoAuthorPermission = 'canManageModules' | 'canManageLessons' | 'canManageTests' | 'canManageAssignments' | 'canEnrollStudents';

@Injectable()
export class CoursesService {
  constructor(
    private prisma: PrismaService,
    private notificationsService: NotificationsService,
  ) {}

  private async canManageCourse(courseId: string, user: RequestUser, permission?: CoAuthorPermission): Promise<boolean> {
    if (user.role === UserRole.ADMIN) return true;

    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { creatorId: true },
    });
    if (!course) return false;
    if (course.creatorId === user.userId) return true;

    const coAuthor = await this.prisma.courseCoAuthor.findUnique({
      where: { courseId_userId: { courseId, userId: user.userId } },
    });
    if (!coAuthor) return false;
    if (coAuthor.fullAccess) return true;
    if (permission) return coAuthor[permission] === true;
    return false;
  }

  async create(createCourseDto: CreateCourseDto, creatorId: string) {
    return this.prisma.course.create({
      data: {
        title: createCourseDto.title,
        description: createCourseDto.description,
        enrollmentType: createCourseDto.enrollmentType || EnrollmentType.OPEN,
        isEmbeddable: createCourseDto.isEmbeddable ?? false,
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
        coAuthors: {
          include: {
            user: { select: { id: true, firstName: true, lastName: true, email: true } },
          },
        },
        _count: { select: { enrollments: true } },
      },
    });

    if (!course) {
      throw new NotFoundException('Курс не найден');
    }

    const isCreator = user ? course.creatorId === user.userId : false;
    const isAdmin = user ? user.role === UserRole.ADMIN : false;
    const coAuthorRecord = user ? course.coAuthors.find(ca => ca.userId === user.userId) : null;
    const isCoAuthor = !!coAuthorRecord;

    if (course.status !== CourseStatus.PUBLISHED) {
      if (!user || (!isCreator && !isAdmin && !isCoAuthor)) {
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

    const isOwner = isCreator || isAdmin;
    const isEnrolled = user && Array.isArray(course.enrollments) ? course.enrollments.length > 0 : false;

    let enrollmentRequestStatus: string | null = null;
    if (user && !isOwner && !isCoAuthor && !isEnrolled && course.enrollmentType === EnrollmentType.BY_REQUEST) {
      const req = await this.prisma.enrollmentRequest.findUnique({
        where: { userId_courseId: { userId: user.userId, courseId: id } },
      });
      if (req) enrollmentRequestStatus = req.status;
    }

    if (!isOwner && !isCoAuthor && !isEnrolled && course.status === CourseStatus.PUBLISHED) {
      return {
        ...course,
        isOwner,
        isEnrolled,
        isCoAuthor,
        coAuthorPermissions: null,
        enrollmentRequestStatus,
        modules: course.modules.map(m => ({
          ...m,
          lessons: m.lessons.map(l => ({
            ...l,
            content: null,
          })),
        })),
      };
    }

    return {
      ...course,
      isOwner,
      isEnrolled,
      isCoAuthor,
      coAuthorPermissions: coAuthorRecord ? {
        canManageModules: coAuthorRecord.canManageModules,
        canManageLessons: coAuthorRecord.canManageLessons,
        canManageTests: coAuthorRecord.canManageTests,
        canManageAssignments: coAuthorRecord.canManageAssignments,
        canEnrollStudents: coAuthorRecord.canEnrollStudents,
        canIntegrate: coAuthorRecord.canIntegrate,
        fullAccess: coAuthorRecord.fullAccess,
      } : null,
      enrollmentRequestStatus,
    };
  }

  async update(id: string, updateData: Partial<CreateCourseDto>, user: RequestUser) {
    if (!await this.canManageCourse(id, user)) {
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
    if (!await this.canManageCourse(id, user)) {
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
    if (course.creatorId !== user.userId && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Только создатель или админ может удалить курс');
    }
    return this.prisma.course.delete({ where: { id } });
  }

  // =================== ENROLLMENT ===================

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

    if (course.enrollmentType === EnrollmentType.CLOSED) {
      throw new ForbiddenException('Запись на этот курс закрыта. Запишитесь по приглашению от преподавателя.');
    }

    if (course.enrollmentType === EnrollmentType.BY_REQUEST) {
      const existingRequest = await this.prisma.enrollmentRequest.findUnique({
        where: { userId_courseId: { userId, courseId } },
      });
      if (existingRequest) {
        if (existingRequest.status === EnrollmentRequestStatus.PENDING) {
          throw new ForbiddenException('Ваш запрос уже отправлен и ожидает рассмотрения');
        }
        if (existingRequest.status === EnrollmentRequestStatus.REJECTED) {
          await this.prisma.enrollmentRequest.update({
            where: { id: existingRequest.id },
            data: { status: EnrollmentRequestStatus.PENDING, reviewedAt: null, reviewedById: null },
          });
          return { requestSent: true, message: 'Запрос на запись отправлен повторно' };
        }
      }
      await this.prisma.enrollmentRequest.create({
        data: { userId, courseId },
      });
      return { requestSent: true, message: 'Запрос на запись отправлен' };
    }

    const enrollment = await this.prisma.enrollment.create({
      data: { userId, courseId },
      include: { course: { select: { title: true, description: true } } },
    });

    await this.notificationsService.notifyEnrollment(userId, enrollment.course.title, courseId);
    return enrollment;
  }

  async enrollStudentDirectly(courseId: string, dto: EnrollStudentDto, user: RequestUser) {
    if (!await this.canManageCourse(courseId, user, 'canEnrollStudents')) {
      throw new ForbiddenException('У вас нет прав для записи студентов');
    }

    let studentId: string;
    if (dto.userId) {
      studentId = dto.userId;
    } else if (dto.email) {
      const student = await this.prisma.user.findUnique({ where: { email: dto.email } });
      if (!student) throw new NotFoundException('Пользователь с таким email не найден');
      studentId = student.id;
    } else {
      throw new BadRequestException('Укажите email или userId');
    }

    const existing = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: studentId, courseId } },
    });
    if (existing) throw new ForbiddenException('Студент уже записан на этот курс');

    const course = await this.prisma.course.findUnique({ where: { id: courseId } });
    const enrollment = await this.prisma.enrollment.create({
      data: { userId: studentId, courseId },
      include: { user: { select: { id: true, firstName: true, lastName: true, email: true } } },
    });

    await this.notificationsService.notifyEnrollment(studentId, course!.title, courseId);
    return enrollment;
  }

  async enrollGroup(courseId: string, dto: EnrollGroupDto, user: RequestUser) {
    if (!await this.canManageCourse(courseId, user, 'canEnrollStudents')) {
      throw new ForbiddenException('У вас нет прав для записи студентов');
    }

    const group = await this.prisma.group.findUnique({
      where: { id: dto.groupId },
      include: { members: { select: { userId: true } } },
    });
    if (!group) throw new NotFoundException('Группа не найдена');

    const course = await this.prisma.course.findUnique({ where: { id: courseId } });
    if (!course) throw new NotFoundException('Курс не найден');

    let enrolled = 0;
    for (const member of group.members) {
      const existing = await this.prisma.enrollment.findUnique({
        where: { userId_courseId: { userId: member.userId, courseId } },
      });
      if (!existing) {
        await this.prisma.enrollment.create({ data: { userId: member.userId, courseId } });
        await this.notificationsService.notifyEnrollment(member.userId, course.title, courseId);
        enrolled++;
      }
    }

    return { enrolled, total: group.members.length };
  }

  // =================== ENROLLMENT REQUESTS ===================

  async getEnrollmentRequests(courseId: string, user: RequestUser) {
    if (!await this.canManageCourse(courseId, user, 'canEnrollStudents')) {
      throw new ForbiddenException('Нет доступа');
    }
    return this.prisma.enrollmentRequest.findMany({
      where: { courseId },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async approveEnrollmentRequest(requestId: string, user: RequestUser) {
    const request = await this.prisma.enrollmentRequest.findUnique({
      where: { id: requestId },
      include: { course: true },
    });
    if (!request) throw new NotFoundException('Запрос не найден');
    if (!await this.canManageCourse(request.courseId, user, 'canEnrollStudents')) {
      throw new ForbiddenException('Нет доступа');
    }

    await this.prisma.enrollmentRequest.update({
      where: { id: requestId },
      data: { status: EnrollmentRequestStatus.APPROVED, reviewedAt: new Date(), reviewedById: user.userId },
    });

    const enrollment = await this.prisma.enrollment.create({
      data: { userId: request.userId, courseId: request.courseId },
    });

    await this.notificationsService.notifyEnrollment(request.userId, request.course.title, request.courseId);
    return enrollment;
  }

  async rejectEnrollmentRequest(requestId: string, user: RequestUser) {
    const request = await this.prisma.enrollmentRequest.findUnique({ where: { id: requestId } });
    if (!request) throw new NotFoundException('Запрос не найден');
    if (!await this.canManageCourse(request.courseId, user, 'canEnrollStudents')) {
      throw new ForbiddenException('Нет доступа');
    }

    return this.prisma.enrollmentRequest.update({
      where: { id: requestId },
      data: { status: EnrollmentRequestStatus.REJECTED, reviewedAt: new Date(), reviewedById: user.userId },
    });
  }

  // =================== CO-AUTHORS ===================

  async addCoAuthor(courseId: string, dto: AddCoAuthorDto, user: RequestUser) {
    const course = await this.prisma.course.findUnique({ where: { id: courseId } });
    if (!course) throw new NotFoundException('Курс не найден');
    if (course.creatorId !== user.userId && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Только создатель курса может добавлять соавторов');
    }

    const targetUser = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (!targetUser) throw new NotFoundException('Пользователь с таким email не найден');
    if (targetUser.role !== UserRole.TEACHER && targetUser.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Соавтором может быть только преподаватель');
    }
    if (targetUser.id === course.creatorId) {
      throw new ForbiddenException('Создатель курса уже имеет полные права');
    }

    const existing = await this.prisma.courseCoAuthor.findUnique({
      where: { courseId_userId: { courseId, userId: targetUser.id } },
    });
    if (existing) throw new ForbiddenException('Этот пользователь уже является соавтором');

    return this.prisma.courseCoAuthor.create({
      data: {
        courseId,
        userId: targetUser.id,
        canManageModules: dto.canManageModules ?? false,
        canManageLessons: dto.canManageLessons ?? false,
        canManageTests: dto.canManageTests ?? false,
        canManageAssignments: dto.canManageAssignments ?? false,
        canEnrollStudents: dto.canEnrollStudents ?? false,
        canIntegrate: dto.canIntegrate ?? false,
        fullAccess: dto.fullAccess ?? false,
      },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });
  }

  async updateCoAuthor(coAuthorId: string, dto: UpdateCoAuthorDto, user: RequestUser) {
    const ca = await this.prisma.courseCoAuthor.findUnique({ where: { id: coAuthorId } });
    if (!ca) throw new NotFoundException('Соавтор не найден');

    const course = await this.prisma.course.findUnique({ where: { id: ca.courseId } });
    if (course!.creatorId !== user.userId && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Только создатель курса может менять права соавторов');
    }

    return this.prisma.courseCoAuthor.update({
      where: { id: coAuthorId },
      data: dto,
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });
  }

  async removeCoAuthor(coAuthorId: string, user: RequestUser) {
    const ca = await this.prisma.courseCoAuthor.findUnique({ where: { id: coAuthorId } });
    if (!ca) throw new NotFoundException('Соавтор не найден');

    const course = await this.prisma.course.findUnique({ where: { id: ca.courseId } });
    if (course!.creatorId !== user.userId && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Только создатель курса может удалять соавторов');
    }

    return this.prisma.courseCoAuthor.delete({ where: { id: coAuthorId } });
  }

  async getCoAuthors(courseId: string) {
    return this.prisma.courseCoAuthor.findMany({
      where: { courseId },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });
  }

  // =================== INVITATIONS ===================

  async createInvitation(courseId: string, user: RequestUser) {
    if (!await this.canManageCourse(courseId, user, 'canEnrollStudents')) {
      throw new ForbiddenException('Нет доступа');
    }
    return this.prisma.courseInvitation.create({
      data: { courseId },
      select: { id: true, token: true, createdAt: true, isUsed: true },
    });
  }

  async getInvitations(courseId: string, user: RequestUser) {
    if (!await this.canManageCourse(courseId, user, 'canEnrollStudents')) {
      throw new ForbiddenException('Нет доступа');
    }
    return this.prisma.courseInvitation.findMany({
      where: { courseId },
      include: {
        usedBy: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async deleteInvitation(invitationId: string, user: RequestUser) {
    const inv = await this.prisma.courseInvitation.findUnique({ where: { id: invitationId } });
    if (!inv) throw new NotFoundException('Приглашение не найдено');
    if (!await this.canManageCourse(inv.courseId, user, 'canEnrollStudents')) {
      throw new ForbiddenException('Нет доступа');
    }
    return this.prisma.courseInvitation.delete({ where: { id: invitationId } });
  }

  async getInvitationInfo(token: string) {
    const inv = await this.prisma.courseInvitation.findUnique({
      where: { token },
      include: {
        course: {
          select: { id: true, title: true, description: true, creator: { select: { firstName: true, lastName: true } } },
        },
      },
    });
    if (!inv) throw new NotFoundException('Приглашение не найдено');
    return { ...inv, isExpired: inv.isUsed };
  }

  async acceptInvitation(token: string, userId: string) {
    const inv = await this.prisma.courseInvitation.findUnique({
      where: { token },
      include: { course: true },
    });
    if (!inv) throw new NotFoundException('Приглашение не найдено');
    if (inv.isUsed) throw new ForbiddenException('Это приглашение уже было использовано');

    const existing = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId: inv.courseId } },
    });
    if (existing) throw new ForbiddenException('Вы уже записаны на этот курс');

    await this.prisma.courseInvitation.update({
      where: { id: inv.id },
      data: { isUsed: true, usedById: userId },
    });

    const enrollment = await this.prisma.enrollment.create({
      data: { userId, courseId: inv.courseId },
    });

    await this.notificationsService.notifyEnrollment(userId, inv.course.title, inv.courseId);
    return enrollment;
  }

  async declineInvitation(token: string) {
    const inv = await this.prisma.courseInvitation.findUnique({ where: { token } });
    if (!inv) throw new NotFoundException('Приглашение не найдено');
    if (inv.isUsed) throw new ForbiddenException('Это приглашение уже было использовано');

    return this.prisma.courseInvitation.update({
      where: { id: inv.id },
      data: { isUsed: true },
    });
  }

  // =================== SEARCH USERS ===================

  async searchUsers(query: string) {
    if (!query || query.length < 2) return [];
    return this.prisma.user.findMany({
      where: {
        OR: [
          { email: { contains: query, mode: 'insensitive' } },
          { firstName: { contains: query, mode: 'insensitive' } },
          { lastName: { contains: query, mode: 'insensitive' } },
        ],
      },
      select: { id: true, email: true, firstName: true, lastName: true, role: true },
      take: 10,
    });
  }

  // =================== MODULES ===================

  async createModule(dto: CreateModuleDto, courseId: string, user: RequestUser) {
    if (!await this.canManageCourse(courseId, user, 'canManageModules')) {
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
    if (!await this.canManageCourse(module.courseId, user, 'canManageModules')) {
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
    if (!await this.canManageCourse(module.courseId, user, 'canManageModules')) {
      throw new ForbiddenException('У вас нет прав для удаления этого модуля');
    }
    return this.prisma.module.delete({ where: { id: moduleId } });
  }

  // =================== LESSONS ===================

  async createLesson(dto: CreateLessonDto, moduleId: string, user: RequestUser) {
    const module = await this.prisma.module.findUnique({
      where: { id: moduleId },
      include: { course: true },
    });
    if (!module) throw new NotFoundException('Модуль не найден');
    if (!await this.canManageCourse(module.courseId, user, 'canManageLessons')) {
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
    if (!await this.canManageCourse(lesson.module.courseId, user, 'canManageLessons')) {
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
    if (!await this.canManageCourse(lesson.module.courseId, user, 'canManageLessons')) {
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
