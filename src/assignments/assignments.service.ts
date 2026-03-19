import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AIService } from '../ai/ai.service';
import { UserRole, AssignmentResponseType } from '@prisma/client';
import { CreateAssignmentDto } from './dto/create-assignment.dto';
import { UpdateAssignmentDto } from './dto/update-assignment.dto';
import { GradeAssignmentDto } from './dto/grade-assignment.dto';
interface RequestUser {
  userId: string;
  role: UserRole;
}

@Injectable()
export class AssignmentsService {
  constructor(
    private prisma: PrismaService,
    private aiService: AIService,
  ) {}

  private async getCourseForModule(moduleId: string) {
    const mod = await this.prisma.module.findUnique({
      where: { id: moduleId },
      include: { course: true },
    });
    if (!mod) throw new NotFoundException('Модуль не найден');
    return mod;
  }

  private canManage(courseCreatorId: string, user: RequestUser): boolean {
    return user.role === UserRole.ADMIN || courseCreatorId === user.userId;
  }

  async create(dto: CreateAssignmentDto, moduleId: string, user: RequestUser) {
    const mod = await this.getCourseForModule(moduleId);
    if (!this.canManage(mod.course.creatorId, user)) {
      throw new ForbiddenException('Нет прав');
    }
    return this.prisma.assignment.create({
      data: { ...dto, moduleId },
    });
  }

  async getById(id: string, userId?: string) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id },
      include: {
        module: { include: { course: { select: { id: true, title: true, creatorId: true } } } },
        _count: { select: { submissions: true } },
      },
    });
    if (!assignment) throw new NotFoundException('Задание не найдено');

    let submission = null;
    if (userId) {
      submission = await this.prisma.assignmentSubmission.findUnique({
        where: { userId_assignmentId: { userId, assignmentId: id } },
        include: { files: true },
      });
    }

    return { ...assignment, submission };
  }

  async update(id: string, dto: UpdateAssignmentDto, user: RequestUser) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id },
      include: { module: { include: { course: true } } },
    });
    if (!assignment) throw new NotFoundException('Задание не найдено');
    if (!this.canManage(assignment.module.course.creatorId, user)) {
      throw new ForbiddenException('Нет прав');
    }
    return this.prisma.assignment.update({ where: { id }, data: dto });
  }

  async remove(id: string, user: RequestUser) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id },
      include: { module: { include: { course: true } } },
    });
    if (!assignment) throw new NotFoundException('Задание не найдено');
    if (!this.canManage(assignment.module.course.creatorId, user)) {
      throw new ForbiddenException('Нет прав');
    }
    return this.prisma.assignment.delete({ where: { id } });
  }

  async submit(
    id: string,
    userId: string,
    text?: string,
    files?: Express.Multer.File[],
  ) {
    const assignment = await this.prisma.assignment.findUnique({ where: { id } });
    if (!assignment) throw new NotFoundException('Задание не найдено');

    if (assignment.responseType === AssignmentResponseType.FILE_ONLY && (!files || files.length === 0)) {
      throw new BadRequestException('Необходимо прикрепить файл');
    }
    if (assignment.responseType === AssignmentResponseType.TEXT_WITH_FILE && !text?.trim() && (!files || files.length === 0)) {
      throw new BadRequestException('Необходимо ввести текст или прикрепить файл');
    }

    const existing = await this.prisma.assignmentSubmission.findUnique({
      where: { userId_assignmentId: { userId, assignmentId: id } },
    });
    if (existing) {
      throw new BadRequestException('Вы уже сдали это задание');
    }

    const submission = await this.prisma.assignmentSubmission.create({
      data: {
        text: text || null,
        userId,
        assignmentId: id,
      },
    });

    if (files && files.length > 0) {
      await this.prisma.submissionFile.createMany({
        data: files.map(f => ({
          filename: f.filename,
          originalName: this.fixName(f),
          mimeType: f.mimetype,
          size: f.size,
          url: this.getFileUrl(f),
          submissionId: submission.id,
        })),
      });
    }

    return this.prisma.assignmentSubmission.findUnique({
      where: { id: submission.id },
      include: { files: true },
    });
  }

  async getSubmissions(assignmentId: string, user: RequestUser) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: { module: { include: { course: true } } },
    });
    if (!assignment) throw new NotFoundException('Задание не найдено');
    if (!this.canManage(assignment.module.course.creatorId, user)) {
      throw new ForbiddenException('Нет прав');
    }
    return this.prisma.assignmentSubmission.findMany({
      where: { assignmentId },
      include: {
        files: true,
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async grade(submissionId: string, dto: GradeAssignmentDto, user: RequestUser) {
    const submission = await this.prisma.assignmentSubmission.findUnique({
      where: { id: submissionId },
      include: { assignment: { include: { module: { include: { course: true } } } } },
    });
    if (!submission) throw new NotFoundException('Ответ не найден');
    if (!this.canManage(submission.assignment.module.course.creatorId, user)) {
      throw new ForbiddenException('Нет прав');
    }
    return this.prisma.assignmentSubmission.update({
      where: { id: submissionId },
      data: { grade: dto.grade, feedback: dto.feedback || null, status: 'GRADED' },
      include: { files: true, user: { select: { id: true, firstName: true, lastName: true } } },
    });
  }

  async aiGrade(submissionId: string, user: RequestUser) {
    const submission = await this.prisma.assignmentSubmission.findUnique({
      where: { id: submissionId },
      include: { assignment: true },
    });
    if (!submission) throw new NotFoundException('Ответ не найден');

    const assignment = await this.prisma.assignment.findUnique({
      where: { id: submission.assignmentId },
      include: { module: { include: { course: true } } },
    });
    if (!this.canManage(assignment!.module.course.creatorId, user)) {
      throw new ForbiddenException('Нет прав');
    }

    const evaluation = await this.aiService.evaluateTextAnswer(
      submission.assignment.title + (submission.assignment.description ? '\n' + submission.assignment.description : ''),
      submission.text || '(файл без текста)',
      'Развёрнутый корректный ответ на задание',
    );

    return this.prisma.assignmentSubmission.update({
      where: { id: submissionId },
      data: { grade: evaluation.score, feedback: evaluation.feedback, status: 'AI_GRADED' },
      include: { files: true, user: { select: { id: true, firstName: true, lastName: true } } },
    });
  }

  private getFileUrl(file: Express.Multer.File): string {
    const rel = file.path.replace(/\\/g, '/');
    const idx = rel.indexOf('uploads/');
    return `/${rel.substring(idx)}`;
  }

  private fixName(file: Express.Multer.File): string {
    try {
      return Buffer.from(file.originalname, 'latin1').toString('utf8');
    } catch {
      return file.originalname;
    }
  }
}
