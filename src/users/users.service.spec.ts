import { NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { UsersService } from './users.service';
import { createMockPrisma, PrismaMock } from '../test-utils/mock-prisma';

describe('UsersService', () => {
  let prisma: PrismaMock;
  let service: UsersService;

  beforeEach(() => {
    prisma = createMockPrisma();
    service = new UsersService(prisma as any);
  });

  it('returns public teacher profile with aggregate stats', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'teacher-1',
      firstName: 'Анна',
      lastName: 'Иванова',
      createdCourses: [{ id: 'c1' }, { id: 'c2' }],
    });
    prisma.enrollment.count.mockResolvedValue(17);

    const profile = await service.getTeacherProfile('teacher-1');

    expect(profile.stats).toEqual({ totalCourses: 2, totalStudents: 17 });
  });

  it('throws when teacher profile is absent', async () => {
    prisma.user.findFirst.mockResolvedValue(null);

    await expect(service.getTeacherProfile('missing')).rejects.toThrow(NotFoundException);
  });

  it('upserts lesson completion state', async () => {
    prisma.lessonProgress.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'progress-1' });
    prisma.lessonProgress.create.mockResolvedValue({ id: 'progress-1', completed: true });
    prisma.lessonProgress.update.mockResolvedValue({ id: 'progress-1', completed: true });

    await service.markLessonComplete('student-1', 'lesson-1');
    await service.markLessonComplete('student-1', 'lesson-1');

    expect(prisma.lessonProgress.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ userId: 'student-1', lessonId: 'lesson-1', completed: true }),
    }));
    expect(prisma.lessonProgress.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'progress-1' },
    }));
  });

  it('calculates course progress with lesson and test data', async () => {
    prisma.course.findUnique.mockResolvedValue({
      modules: [
        {
          id: 'm1',
          title: 'Модуль',
          lessons: [
            { id: 'l1', title: 'Урок 1', progress: [{ completed: true }], tests: [{ attempts: [{ score: 90 }] }] },
            { id: 'l2', title: 'Урок 2', progress: [], tests: [] },
          ],
        },
      ],
    });

    const progress = await service.getCourseProgress('student-1', 'course-1');

    expect(progress).toMatchObject({
      totalLessons: 2,
      completedLessons: 1,
      progressPercent: 50,
      modules: [{ lessons: [{ completed: true, testScore: 90 }, { completed: false, testScore: null }] }],
    });
  });

  it('queries teacher list by teacher role', async () => {
    prisma.user.findMany.mockResolvedValue([]);

    await service.getTeachers();

    expect(prisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { role: UserRole.TEACHER },
    }));
  });
});
