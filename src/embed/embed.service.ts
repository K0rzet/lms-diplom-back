import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TestStatus, CourseStatus, UserRole } from '@prisma/client';
import { createHmac, randomBytes } from 'crypto';

@Injectable()
export class EmbedService {
  constructor(private prisma: PrismaService) {}

  // ─── Управление доменами ───

  async addDomain(userId: string, domain: string) {
    const normalized = domain.toLowerCase().trim();
    const existing = await this.prisma.allowedDomain.findUnique({
      where: { userId_domain: { userId, domain: normalized } },
    });
    if (existing) throw new ConflictException('Домен уже добавлен');
    return this.prisma.allowedDomain.create({ data: { userId, domain: normalized } });
  }

  async getDomains(userId: string) {
    return this.prisma.allowedDomain.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } });
  }

  async toggleDomain(userId: string, domainId: string) {
    const d = await this.prisma.allowedDomain.findFirst({ where: { id: domainId, userId } });
    if (!d) throw new NotFoundException('Домен не найден');
    return this.prisma.allowedDomain.update({ where: { id: domainId }, data: { isActive: !d.isActive } });
  }

  async removeDomain(userId: string, domainId: string) {
    const d = await this.prisma.allowedDomain.findFirst({ where: { id: domainId, userId } });
    if (!d) throw new NotFoundException('Домен не найден');
    return this.prisma.allowedDomain.delete({ where: { id: domainId } });
  }

  async getAllActiveDomains(): Promise<string[]> {
    const domains = await this.prisma.allowedDomain.findMany({
      where: { isActive: true },
      select: { domain: true },
    });
    return [...new Set(domains.map((d) => d.domain))];
  }

  async isOriginAllowed(origin: string): Promise<boolean> {
    if (!origin) return false;
    let hostname: string;
    try { hostname = new URL(origin).hostname; } catch { return false; }
    const active = await this.getAllActiveDomains();
    return active.some((d) => hostname === d || hostname.endsWith('.' + d));
  }

  // ─── Integration Keys ───

  async createIntegrationKey(userId: string, name: string, allowAnonymous: boolean) {
    const apiKey = 'ek_' + randomBytes(24).toString('hex');
    const secretKey = 'sk_' + randomBytes(32).toString('hex');
    const secretHash = createHmac('sha256', 'edumind-salt').update(secretKey).digest('hex');

    const key = await this.prisma.integrationKey.create({
      data: { userId, name, apiKey, secretHash, allowAnonymous },
      select: { id: true, name: true, apiKey: true, isActive: true, allowAnonymous: true, createdAt: true },
    });

    return { ...key, secretKey };
  }

  async getIntegrationKeys(userId: string) {
    return this.prisma.integrationKey.findMany({
      where: { userId },
      select: {
        id: true, name: true, apiKey: true, isActive: true,
        allowAnonymous: true, createdAt: true, updatedAt: true,
        _count: { select: { sessions: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async toggleIntegrationKey(userId: string, keyId: string) {
    const key = await this.prisma.integrationKey.findFirst({ where: { id: keyId, userId } });
    if (!key) throw new NotFoundException('Ключ не найден');
    return this.prisma.integrationKey.update({
      where: { id: keyId },
      data: { isActive: !key.isActive },
      select: { id: true, name: true, apiKey: true, isActive: true, allowAnonymous: true, createdAt: true },
    });
  }

  async deleteIntegrationKey(userId: string, keyId: string) {
    const key = await this.prisma.integrationKey.findFirst({ where: { id: keyId, userId } });
    if (!key) throw new NotFoundException('Ключ не найден');
    return this.prisma.integrationKey.delete({ where: { id: keyId } });
  }

  // ─── Embed Auth ───

  async validateEmbedAccess(
    apiKey: string,
    externalUserId?: string,
    timestamp?: string,
    signature?: string,
  ): Promise<{ session: any; integrationKey: any }> {
    const key = await this.prisma.integrationKey.findUnique({ where: { apiKey } });
    if (!key || !key.isActive) throw new UnauthorizedException('Недействительный API-ключ');

    if (externalUserId && timestamp && signature) {
      const ts = parseInt(timestamp, 10);
      const now = Math.floor(Date.now() / 1000);
      if (Math.abs(now - ts) > 300) throw new UnauthorizedException('Токен истёк');

      const payload = `${apiKey}:${externalUserId}:${timestamp}`;
      const validSig = createHmac('sha256', key.secretHash).update(payload).digest('hex');
      if (signature !== validSig) throw new UnauthorizedException('Невалидная подпись');

      let session = await this.prisma.embedSession.findUnique({
        where: { integrationKeyId_externalUserId: { integrationKeyId: key.id, externalUserId } },
      });
      if (!session) {
        session = await this.prisma.embedSession.create({
          data: { integrationKeyId: key.id, externalUserId, isAnonymous: false },
        });
      } else {
        await this.prisma.embedSession.update({
          where: { id: session.id },
          data: { lastAccessedAt: new Date() },
        });
      }
      return { session, integrationKey: key };
    }

    if (key.allowAnonymous) {
      const anonId = 'anon_' + randomBytes(8).toString('hex');
      const session = await this.prisma.embedSession.create({
        data: { integrationKeyId: key.id, externalUserId: anonId, isAnonymous: true },
      });
      return { session, integrationKey: key };
    }

    throw new UnauthorizedException('Требуется подпись для авторизованного доступа');
  }

  // ─── Embeddable Materials (picker) ───

  async getEmbeddableMaterials(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Пользователь не найден');

    const isAdmin = user.role === UserRole.ADMIN;

    const whereClause: any = {
      isEmbeddable: true,
      status: CourseStatus.PUBLISHED,
    };

    if (!isAdmin) {
      whereClause.OR = [
        { creatorId: userId },
        {
          coAuthors: {
            some: {
              userId,
              OR: [{ canIntegrate: true }, { fullAccess: true }],
            },
          },
        },
      ];
    }

    const courses = await this.prisma.course.findMany({
      where: whereClause,
      include: {
        creator: { select: { firstName: true, lastName: true } },
        modules: {
          orderBy: { order: 'asc' },
          include: {
            lessons: {
              orderBy: { order: 'asc' },
              include: {
                tests: {
                  where: { status: TestStatus.PUBLISHED },
                  select: { id: true, title: true },
                },
              },
            },
          },
        },
      },
      orderBy: { title: 'asc' },
    });

    const standaloneTests = await this.prisma.test.findMany({
      where: {
        creatorId: userId,
        lessonId: null,
        status: TestStatus.PUBLISHED,
        isEmbeddable: true,
      },
      select: { id: true, title: true, type: true, description: true },
      orderBy: { createdAt: 'desc' },
    });

    return {
      courses: courses.map((c) => ({
        id: c.id,
        title: c.title,
        description: c.description,
        creator: c.creator,
        modules: c.modules.map((m) => ({
          id: m.id,
          title: m.title,
          lessons: m.lessons.map((l) => ({
            id: l.id,
            title: l.title,
            tests: (l as any).tests || [],
          })),
        })),
      })),
      standaloneTests,
    };
  }

  // ─── Embed Content (public via apiKey or direct) ───

  async getEmbedTest(id: string) {
    const test = await this.prisma.test.findUnique({
      where: { id },
      include: {
        lesson: {
          include: {
            module: { include: { course: { select: { id: true, title: true, isEmbeddable: true } } } },
          },
        },
        questions: { orderBy: { order: 'asc' } },
      },
    });
    if (!test) throw new NotFoundException('Тест не найден');
    if (test.status !== TestStatus.PUBLISHED) throw new ForbiddenException('Тест не опубликован');

    if (test.lessonId && test.lesson) {
      if (!test.lesson.module.course.isEmbeddable) throw new ForbiddenException('Курс не доступен для интеграции');
    } else if (!test.lessonId && !test.isEmbeddable) {
      throw new ForbiddenException('Тест не доступен для интеграции');
    }

    return {
      id: test.id,
      title: test.title,
      description: test.description,
      type: test.type,
      questions: test.questions.map((q) => ({
        id: q.id, text: q.text, type: q.type, options: q.options, showStats: q.showStats,
      })),
      course: test.lesson ? { id: test.lesson.module.course.id, title: test.lesson.module.course.title } : null,
    };
  }

  async getPublicEmbedTest(id: string) {
    return this.getEmbedTest(id);
  }

  async startEmbedTest(testId: string, userId: string) {
    const test = await this.prisma.test.findUnique({ where: { id: testId } });
    if (!test) throw new NotFoundException('Тест не найден');
    if (test.status !== TestStatus.PUBLISHED) throw new ForbiddenException('Тест не опубликован');
    const existing = await this.prisma.testAttempt.findFirst({ where: { userId, testId } });
    if (existing) return existing;
    return this.prisma.testAttempt.create({ data: { userId, testId } });
  }

  async submitEmbedTest(testId: string, userId: string) {
    const attempt = await this.prisma.testAttempt.findFirst({
      where: { userId, testId },
    });
    if (!attempt) throw new NotFoundException('Попытка не найдена');
    if (attempt.completed) throw new ForbiddenException('Тест уже пройден');
    return { id: attempt.id, testId: attempt.testId, completed: attempt.completed, score: attempt.score };
  }

  async getEmbedCourse(id: string) {
    const course = await this.prisma.course.findUnique({
      where: { id },
      include: {
        creator: { select: { id: true, firstName: true, lastName: true } },
        modules: {
          orderBy: { order: 'asc' },
          include: { lessons: { orderBy: { order: 'asc' }, select: { id: true, title: true, order: true } } },
        },
        _count: { select: { enrollments: true } },
      },
    });
    if (!course) throw new NotFoundException('Курс не найден');
    if (course.status !== CourseStatus.PUBLISHED) throw new ForbiddenException('Курс не опубликован');
    if (!course.isEmbeddable) throw new ForbiddenException('Курс не доступен для интеграции');

    return {
      id: course.id, title: course.title, description: course.description,
      creator: course.creator, studentsCount: course._count.enrollments,
      modules: course.modules.map((m) => ({
        id: m.id, title: m.title, description: m.description, order: m.order, lessons: m.lessons,
      })),
    };
  }

  async getEmbedLesson(id: string) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id },
      include: {
        module: {
          include: { course: { select: { id: true, title: true, status: true, isEmbeddable: true } } },
        },
        attachments: true,
        tests: { where: { status: TestStatus.PUBLISHED }, select: { id: true, title: true, description: true } },
      },
    });
    if (!lesson) throw new NotFoundException('Урок не найден');
    if (lesson.module.course.status !== CourseStatus.PUBLISHED) throw new ForbiddenException('Курс не опубликован');
    if (!lesson.module.course.isEmbeddable) throw new ForbiddenException('Курс не доступен для интеграции');

    return {
      id: lesson.id, title: lesson.title, content: lesson.content,
      course: { id: lesson.module.course.id, title: lesson.module.course.title },
      module: { id: lesson.module.id, title: lesson.module.title },
      attachments: lesson.attachments.map((a) => ({ id: a.id, originalName: a.originalName, mimeType: a.mimeType, url: a.url })),
      tests: lesson.tests,
    };
  }

  async getEmbedCatalog() {
    const courses = await this.prisma.course.findMany({
      where: { status: CourseStatus.PUBLISHED, isEmbeddable: true },
      include: {
        creator: { select: { firstName: true, lastName: true } },
        _count: { select: { enrollments: true, modules: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return courses.map((c) => ({
      id: c.id, title: c.title, description: c.description,
      creator: c.creator, studentsCount: c._count.enrollments, modulesCount: c._count.modules,
    }));
  }
}
