import { AnalyticsService } from './analytics.service';
import { createMockPrisma, PrismaMock } from '../test-utils/mock-prisma';

describe('AnalyticsService', () => {
  let prisma: PrismaMock;
  let service: AnalyticsService;

  beforeEach(() => {
    prisma = createMockPrisma();
    service = new AnalyticsService(prisma as any);
  });

  it('aggregates teacher course, test, and attempt stats', async () => {
    prisma.course.findMany.mockResolvedValue([
      {
        id: 'course-1',
        title: 'React',
        _count: { enrollments: 12, modules: 1 },
        modules: [
          {
            lessons: [
              {
                tests: [
                  { attempts: [{ score: 80 }, { score: 100 }], _count: { attempts: 2, questions: 4 } },
                ],
              },
            ],
          },
        ],
      },
    ]);
    prisma.enrollment.count.mockResolvedValue(12);
    prisma.test.count.mockResolvedValue(1);
    prisma.testAttempt.findMany.mockResolvedValue([{ score: 80 }, { score: 100 }]);

    const stats = await service.getTeacherStats('teacher-1');

    expect(stats.summary).toEqual({
      totalCourses: 1,
      totalStudents: 12,
      totalTests: 1,
      totalAttempts: 2,
      avgScore: 90,
    });
    expect(stats.courses[0]).toMatchObject({ title: 'React', avgScore: 90, lessonsCount: 1, testsCount: 1 });
  });

  it('returns detailed course analytics with student progress', async () => {
    prisma.course.findFirst.mockResolvedValue({
      id: 'course-1',
      title: 'React',
      enrollments: [
        { user: { id: 'student-1', firstName: 'Иван', lastName: 'Петров', email: 's@example.com' }, enrolledAt: '2026-01-01' },
      ],
      modules: [
        {
          lessons: [
            {
              tests: [
                {
                  id: 'test-1',
                  title: 'Контроль',
                  attempts: [{ score: 70, user: { firstName: 'Иван', lastName: 'Петров' } }],
                  questions: [{ id: 'q1' }],
                },
              ],
            },
            { tests: [] },
          ],
        },
      ],
    });
    prisma.testAttempt.findMany.mockResolvedValue([{ score: 70 }, { score: 90 }]);
    prisma.lessonProgress.count.mockResolvedValue(1);

    const analytics = await service.getCourseAnalytics('course-1', 'teacher-1');

    expect(analytics.course.studentsCount).toBe(1);
    expect(analytics.testStats[0]).toMatchObject({ avgScore: 70, minScore: 70, maxScore: 70 });
    expect(analytics.studentStats[0]).toMatchObject({ avgScore: 80, lessonsCompleted: 1, totalLessons: 2, progressPercent: 50 });
  });

  it('aggregates platform stats and popular courses', async () => {
    prisma.user.count
      .mockResolvedValueOnce(20)
      .mockResolvedValueOnce(14)
      .mockResolvedValueOnce(4);
    prisma.course.count.mockResolvedValue(8);
    prisma.enrollment.count.mockResolvedValue(40);
    prisma.testAttempt.count.mockResolvedValue(100);
    prisma.course.findMany.mockResolvedValue([
      { id: 'course-1', title: 'React', creator: { firstName: 'Анна', lastName: 'Иванова' }, _count: { enrollments: 25 } },
    ]);

    const stats = await service.getPlatformStats();

    expect(stats).toMatchObject({
      totalUsers: 20,
      totalStudents: 14,
      totalTeachers: 4,
      popularCourses: [{ title: 'React', creator: 'Анна Иванова', studentsCount: 25 }],
    });
  });
});
