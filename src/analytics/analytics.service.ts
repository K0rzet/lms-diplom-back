import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AnalyticsService {
  constructor(private prisma: PrismaService) {}

  // Статистика для преподавателя по его курсам
  async getTeacherStats(teacherId: string) {
    const courses = await this.prisma.course.findMany({
      where: { creatorId: teacherId },
      include: {
        _count: {
          select: { enrollments: true, modules: true },
        },
        modules: {
          include: {
            lessons: {
              include: {
                tests: {
                  include: {
                    _count: { select: { attempts: true, questions: true } },
                    attempts: {
                      where: { completed: true },
                      select: { score: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    const totalStudents = await this.prisma.enrollment.count({
      where: {
        course: { creatorId: teacherId },
      },
    });

    const totalTests = await this.prisma.test.count({
      where: {
        lesson: {
          module: {
            course: { creatorId: teacherId },
          },
        },
      },
    });

    const completedAttempts = await this.prisma.testAttempt.findMany({
      where: {
        completed: true,
        test: {
          lesson: {
            module: {
              course: { creatorId: teacherId },
            },
          },
        },
      },
      select: { score: true },
    });

    const avgScore =
      completedAttempts.length > 0
        ? completedAttempts.reduce((acc, a) => acc + (a.score || 0), 0) /
          completedAttempts.length
        : 0;

    // Статистика по курсам
    const courseStats = courses.map((course) => {
      const allAttempts = course.modules.flatMap((m) =>
        m.lessons.flatMap((l) => l.tests.flatMap((t) => t.attempts)),
      );
      const courseAvgScore =
        allAttempts.length > 0
          ? allAttempts.reduce((acc, a) => acc + (a.score || 0), 0) /
            allAttempts.length
          : 0;

      return {
        id: course.id,
        title: course.title,
        studentsCount: course._count.enrollments,
        modulesCount: course._count.modules,
        lessonsCount: course.modules.reduce((acc, m) => acc + m.lessons.length, 0),
        testsCount: course.modules.reduce(
          (acc, m) => acc + m.lessons.reduce((acc2, l) => acc2 + l.tests.length, 0),
          0,
        ),
        avgScore: Math.round(courseAvgScore),
      };
    });

    return {
      summary: {
        totalCourses: courses.length,
        totalStudents,
        totalTests,
        totalAttempts: completedAttempts.length,
        avgScore: Math.round(avgScore),
      },
      courses: courseStats,
    };
  }

  // Детальная статистика по курсу
  async getCourseAnalytics(courseId: string, teacherId: string) {
    const course = await this.prisma.course.findFirst({
      where: { id: courseId, creatorId: teacherId },
      include: {
        enrollments: {
          include: {
            user: {
              select: { id: true, firstName: true, lastName: true, email: true },
            },
          },
          orderBy: { enrolledAt: 'desc' },
        },
        modules: {
          include: {
            lessons: {
              include: {
                tests: {
                  include: {
                    attempts: {
                      where: { completed: true },
                      include: {
                        user: {
                          select: { firstName: true, lastName: true },
                        },
                      },
                      orderBy: { createdAt: 'desc' },
                    },
                    questions: true,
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
      return null;
    }

    // Статистика по тестам
    const testStats = course.modules.flatMap((m) =>
      m.lessons.flatMap((l) =>
        l.tests.map((test) => {
          const scores = test.attempts.map((a) => a.score || 0);
          return {
            id: test.id,
            title: test.title,
            lessonTitle: l.title,
            questionsCount: test.questions.length,
            attemptsCount: test.attempts.length,
            avgScore:
              scores.length > 0
                ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
                : 0,
            minScore: scores.length > 0 ? Math.round(Math.min(...scores)) : 0,
            maxScore: scores.length > 0 ? Math.round(Math.max(...scores)) : 0,
          };
        }),
      ),
    );

    // Статистика по студентам
    const studentStats = await Promise.all(
      course.enrollments.map(async (enrollment) => {
        const attempts = await this.prisma.testAttempt.findMany({
          where: {
            userId: enrollment.user.id,
            test: {
              lesson: {
                module: { courseId },
              },
            },
            completed: true,
          },
          select: { score: true },
        });

        const avgScore =
          attempts.length > 0
            ? attempts.reduce((acc, a) => acc + (a.score || 0), 0) / attempts.length
            : 0;

        const progress = await this.prisma.lessonProgress.count({
          where: {
            userId: enrollment.user.id,
            completed: true,
            lesson: {
              module: { courseId },
            },
          },
        });

        const totalLessons = course.modules.reduce(
          (acc, m) => acc + m.lessons.length,
          0,
        );

        return {
          user: enrollment.user,
          enrolledAt: enrollment.enrolledAt,
          testsCompleted: attempts.length,
          avgScore: Math.round(avgScore),
          lessonsCompleted: progress,
          totalLessons,
          progressPercent:
            totalLessons > 0 ? Math.round((progress / totalLessons) * 100) : 0,
        };
      }),
    );

    return {
      course: {
        id: course.id,
        title: course.title,
        studentsCount: course.enrollments.length,
      },
      testStats,
      studentStats,
    };
  }

  // Статистика студента
  async getStudentStats(studentId: string) {
    const enrollments = await this.prisma.enrollment.findMany({
      where: { userId: studentId },
      include: {
        course: {
          include: {
            modules: {
              include: {
                lessons: {
                  include: {
                    tests: true,
                    progress: {
                      where: { userId: studentId },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    const testAttempts = await this.prisma.testAttempt.findMany({
      where: { userId: studentId },
      include: {
        test: {
          include: {
            lesson: {
              include: {
                module: {
                  include: { course: true },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const completedAttempts = testAttempts.filter((a) => a.completed);
    const avgScore =
      completedAttempts.length > 0
        ? completedAttempts.reduce((acc, a) => acc + (a.score || 0), 0) /
          completedAttempts.length
        : 0;

    // Прогресс по курсам
    const courseProgress = enrollments.map((enrollment) => {
      const course = enrollment.course;
      const totalLessons = course.modules.reduce(
        (acc, m) => acc + m.lessons.length,
        0,
      );
      const completedLessons = course.modules.reduce(
        (acc, m) =>
          acc + m.lessons.filter((l) => l.progress.some((p) => p.completed)).length,
        0,
      );
      const totalTests = course.modules.reduce(
        (acc, m) => acc + m.lessons.reduce((acc2, l) => acc2 + l.tests.length, 0),
        0,
      );

      const courseAttempts = testAttempts.filter(
        (a) => a.test.lesson.module.course.id === course.id && a.completed,
      );
      const courseAvgScore =
        courseAttempts.length > 0
          ? courseAttempts.reduce((acc, a) => acc + (a.score || 0), 0) /
            courseAttempts.length
          : 0;

      return {
        courseId: course.id,
        courseTitle: course.title,
        enrolledAt: enrollment.enrolledAt,
        lessonsCompleted: completedLessons,
        totalLessons,
        testsCompleted: courseAttempts.length,
        totalTests,
        avgScore: Math.round(courseAvgScore),
        progressPercent:
          totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0,
      };
    });

    // История тестов для графика прогресса
    const testHistory = completedAttempts.slice(0, 20).map((attempt) => ({
      id: attempt.id,
      testTitle: attempt.test.title,
      courseTitle: attempt.test.lesson.module.course.title,
      score: Math.round(attempt.score || 0),
      completedAt: attempt.updatedAt,
    }));

    return {
      summary: {
        totalCourses: enrollments.length,
        totalTestsCompleted: completedAttempts.length,
        avgScore: Math.round(avgScore),
        totalLessonsCompleted: enrollments.reduce(
          (acc, e) =>
            acc +
            e.course.modules.reduce(
              (acc2, m) =>
                acc2 + m.lessons.filter((l) => l.progress.some((p) => p.completed)).length,
              0,
            ),
          0,
        ),
      },
      courseProgress,
      testHistory,
    };
  }

  // Общая статистика платформы (для админов и публичного отображения)
  async getPlatformStats() {
    const [
      totalUsers,
      totalStudents,
      totalTeachers,
      totalCourses,
      totalEnrollments,
      totalTestAttempts,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { role: 'STUDENT' } }),
      this.prisma.user.count({ where: { role: 'TEACHER' } }),
      this.prisma.course.count(),
      this.prisma.enrollment.count(),
      this.prisma.testAttempt.count({ where: { completed: true } }),
    ]);

    // Популярные курсы
    const popularCourses = await this.prisma.course.findMany({
      take: 5,
      orderBy: {
        enrollments: { _count: 'desc' },
      },
      include: {
        creator: {
          select: { firstName: true, lastName: true },
        },
        _count: {
          select: { enrollments: true },
        },
      },
    });

    return {
      totalUsers,
      totalStudents,
      totalTeachers,
      totalCourses,
      totalEnrollments,
      totalTestAttempts,
      popularCourses: popularCourses.map((c) => ({
        id: c.id,
        title: c.title,
        creator: `${c.creator.firstName} ${c.creator.lastName}`,
        studentsCount: c._count.enrollments,
      })),
    };
  }
}

