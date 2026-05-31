import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { CourseStatus, EnrollmentRequestStatus, EnrollmentType, UserRole } from '@prisma/client';
import { CoursesService } from './courses.service';
import { createMockPrisma, PrismaMock } from '../test-utils/mock-prisma';

describe('CoursesService', () => {
  let prisma: PrismaMock;
  let notifications: { notifyEnrollment: jest.Mock };
  let service: CoursesService;

  const teacher = { userId: 'teacher-1', role: UserRole.TEACHER };
  const student = { userId: 'student-1', role: UserRole.STUDENT };
  const admin = { userId: 'admin-1', role: UserRole.ADMIN };

  beforeEach(() => {
    prisma = createMockPrisma();
    notifications = { notifyEnrollment: jest.fn().mockResolvedValue({ id: 'n1' }) };
    service = new CoursesService(prisma as any, notifications as any);
  });

  it('creates draft courses with open enrollment by default', async () => {
    prisma.course.create.mockResolvedValue({ id: 'course-1' });

    await service.create({ title: 'React', description: 'Основы' }, teacher.userId);

    expect(prisma.course.create).toHaveBeenCalledWith({
      data: {
        title: 'React',
        description: 'Основы',
        enrollmentType: EnrollmentType.OPEN,
        isEmbeddable: false,
        status: CourseStatus.DRAFT,
        creatorId: teacher.userId,
      },
      include: {
        creator: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  });

  it('keeps public catalog queries limited to published courses', async () => {
    prisma.course.findMany.mockResolvedValue([]);

    await service.findAll({ search: 'react', sortBy: 'title' }, student);

    expect(prisma.course.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        OR: [
          { title: { contains: 'react', mode: 'insensitive' } },
          { description: { contains: 'react', mode: 'insensitive' } },
        ],
        status: CourseStatus.PUBLISHED,
      },
      orderBy: { title: 'asc' },
    }));
  });

  it('redacts lesson content for visitors who are not enrolled', async () => {
    prisma.course.findUnique.mockResolvedValue({
      id: 'course-1',
      creatorId: teacher.userId,
      status: CourseStatus.PUBLISHED,
      enrollmentType: EnrollmentType.OPEN,
      enrollments: [],
      coAuthors: [],
      modules: [
        {
          id: 'module-1',
          lessons: [{ id: 'lesson-1', title: 'Введение', content: '<p>secret</p>' }],
        },
      ],
    });

    const course = await service.findOne('course-1', student);

    expect(course.isOwner).toBe(false);
    expect(course.modules[0].lessons[0].content).toBeNull();
  });

  it('allows owners and admins to update course state', async () => {
    prisma.course.findUnique.mockResolvedValue({ id: 'course-1', creatorId: teacher.userId });
    prisma.course.update.mockResolvedValue({ id: 'course-1', status: CourseStatus.PUBLISHED });

    await service.updateStatus('course-1', CourseStatus.PUBLISHED, teacher);
    await service.update('course-1', { title: 'Updated' }, admin);

    expect(prisma.course.update).toHaveBeenCalledTimes(2);
  });

  it('handles open, requested, and invalid enrollment flows', async () => {
    prisma.course.findUnique.mockResolvedValueOnce({
      id: 'course-1',
      title: 'React',
      status: CourseStatus.PUBLISHED,
      creatorId: teacher.userId,
      enrollmentType: EnrollmentType.OPEN,
    });
    prisma.enrollment.findUnique.mockResolvedValueOnce(null);
    prisma.enrollment.create.mockResolvedValueOnce({
      id: 'enrollment-1',
      course: { title: 'React' },
    });

    await service.enroll('course-1', student.userId);

    expect(notifications.notifyEnrollment).toHaveBeenCalledWith(student.userId, 'React', 'course-1');

    prisma.course.findUnique.mockResolvedValueOnce({
      id: 'course-2',
      status: CourseStatus.PUBLISHED,
      creatorId: teacher.userId,
      enrollmentType: EnrollmentType.BY_REQUEST,
    });
    prisma.enrollment.findUnique.mockResolvedValueOnce(null);
    prisma.enrollmentRequest.findUnique.mockResolvedValueOnce(null);
    prisma.enrollmentRequest.create.mockResolvedValueOnce({ id: 'request-1' });

    await expect(service.enroll('course-2', student.userId)).resolves.toEqual({
      requestSent: true,
      message: 'Запрос на запись отправлен',
    });

    prisma.course.findUnique.mockResolvedValueOnce(null);
    await expect(service.enroll('missing', student.userId)).rejects.toThrow(NotFoundException);
  });

  it('allows teachers to enroll in published courses for learning', async () => {
    const learningTeacherId = 'teacher-2';
    prisma.course.findUnique.mockResolvedValueOnce({
      id: 'course-1',
      title: 'React',
      status: CourseStatus.PUBLISHED,
      creatorId: teacher.userId,
      enrollmentType: EnrollmentType.OPEN,
    });
    prisma.enrollment.findUnique.mockResolvedValueOnce(null);
    prisma.enrollment.create.mockResolvedValueOnce({
      id: 'enrollment-1',
      course: { title: 'React' },
    });

    await service.enroll('course-1', learningTeacherId);

    expect(prisma.enrollment.create).toHaveBeenCalledWith({
      data: { userId: learningTeacherId, courseId: 'course-1' },
      include: { course: { select: { title: true, description: true } } },
    });
    expect(notifications.notifyEnrollment).toHaveBeenCalledWith(learningTeacherId, 'React', 'course-1');
  });

  it('reopens rejected enrollment requests instead of creating duplicates', async () => {
    prisma.course.findUnique.mockResolvedValue({
      id: 'course-2',
      status: CourseStatus.PUBLISHED,
      creatorId: teacher.userId,
      enrollmentType: EnrollmentType.BY_REQUEST,
    });
    prisma.enrollment.findUnique.mockResolvedValue(null);
    prisma.enrollmentRequest.findUnique.mockResolvedValue({
      id: 'request-1',
      status: EnrollmentRequestStatus.REJECTED,
    });
    prisma.enrollmentRequest.update.mockResolvedValue({ id: 'request-1' });

    await service.enroll('course-2', student.userId);

    expect(prisma.enrollmentRequest.update).toHaveBeenCalledWith({
      where: { id: 'request-1' },
      data: { status: EnrollmentRequestStatus.PENDING, reviewedAt: null, reviewedById: null },
    });
  });

  it('enrolls a direct student only when course management rights are present', async () => {
    prisma.course.findUnique
      .mockResolvedValueOnce({ id: 'course-1', creatorId: teacher.userId })
      .mockResolvedValueOnce({ id: 'course-1', title: 'React' });
    prisma.user.findUnique.mockResolvedValue({ id: student.userId, email: 's@example.com' });
    prisma.enrollment.findUnique.mockResolvedValue(null);
    prisma.enrollment.create.mockResolvedValue({ id: 'enrollment-1' });

    await service.enrollStudentDirectly('course-1', { email: 's@example.com' }, teacher);

    expect(prisma.enrollment.create).toHaveBeenCalledWith(expect.objectContaining({
      data: { userId: student.userId, courseId: 'course-1' },
    }));

    prisma.course.findUnique.mockResolvedValueOnce({ id: 'course-1', creatorId: teacher.userId });
    await expect(service.enrollStudentDirectly('course-1', {}, teacher)).rejects.toThrow(BadRequestException);
  });

  it('checks co-author permissions for module management', async () => {
    prisma.course.findUnique.mockResolvedValue({ id: 'course-1', creatorId: 'owner-1' });
    prisma.courseCoAuthor.findUnique.mockResolvedValue({
      userId: teacher.userId,
      fullAccess: false,
      canManageModules: true,
    });
    prisma.module.create.mockResolvedValue({ id: 'module-1' });

    await service.createModule({ title: 'Модуль', order: 1 }, 'course-1', teacher);

    expect(prisma.module.create).toHaveBeenCalledWith({
      data: { title: 'Модуль', order: 1, courseId: 'course-1' },
    });
  });

  it('adds only teachers or admins as course co-authors', async () => {
    prisma.course.findUnique.mockResolvedValue({ id: 'course-1', creatorId: teacher.userId });
    prisma.user.findUnique.mockResolvedValueOnce({ id: student.userId, role: UserRole.STUDENT });

    await expect(service.addCoAuthor('course-1', { email: 's@example.com' }, teacher))
      .rejects.toThrow(ForbiddenException);

    prisma.user.findUnique.mockResolvedValueOnce({ id: 'teacher-2', role: UserRole.TEACHER });
    prisma.courseCoAuthor.findUnique.mockResolvedValue(null);
    prisma.courseCoAuthor.create.mockResolvedValue({ id: 'ca-1' });

    await service.addCoAuthor('course-1', { email: 't2@example.com', canManageLessons: true }, teacher);

    expect(prisma.courseCoAuthor.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        courseId: 'course-1',
        userId: 'teacher-2',
        canManageLessons: true,
        fullAccess: false,
      }),
    }));
  });

  it('builds lesson view DTO with progress, attempts, and neighbors', async () => {
    prisma.lesson.findUnique.mockResolvedValue({
      id: 'lesson-2',
      title: 'Hooks',
      content: '<p>Материал</p>',
      order: 2,
      module: {
        id: 'module-1',
        title: 'React',
        course: { id: 'course-1', title: 'Frontend', creatorId: teacher.userId, status: CourseStatus.PUBLISHED },
        lessons: [
          { id: 'lesson-1', title: 'JSX', order: 1 },
          { id: 'lesson-2', title: 'Hooks', order: 2 },
        ],
      },
      tests: [
        {
          id: 'test-1',
          title: 'Проверка',
          description: 'Контроль',
          status: 'PUBLISHED',
          questions: [{ id: 'q1' }],
          attempts: [{ id: 'a1', completed: true, score: 90 }],
        },
      ],
      progress: [{ completed: true }],
    });

    const lesson = await service.getLesson('lesson-2', student);

    expect(lesson).toMatchObject({
      id: 'lesson-2',
      moduleName: 'React',
      courseName: 'Frontend',
      isCompleted: true,
      prevLesson: { id: 'lesson-1', title: 'JSX' },
    });
    expect(lesson.tests[0]).toMatchObject({ questionsCount: 1, userAttempts: 1, bestScore: 90 });
  });
});
