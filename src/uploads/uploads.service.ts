import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UserRole } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class UploadsService {
  constructor(private prisma: PrismaService) {}

  getFileUrl(file: Express.Multer.File): string {
    const relativePath = file.path.replace(/\\/g, '/');
    const idx = relativePath.indexOf('uploads/');
    return `/${relativePath.substring(idx)}`;
  }

  async attachToLesson(
    lessonId: string,
    file: Express.Multer.File,
    userId: string,
    userRole: UserRole,
  ) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      include: { module: { include: { course: true } } },
    });
    if (!lesson) throw new NotFoundException('Урок не найден');

    const course = lesson.module.course;
    if (course.creatorId !== userId && userRole !== UserRole.ADMIN) {
      throw new ForbiddenException('Нет прав для добавления файлов к этому уроку');
    }

    return this.prisma.lessonAttachment.create({
      data: {
        filename: file.filename,
        originalName: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        url: this.getFileUrl(file),
        lessonId,
      },
    });
  }

  async getAttachments(lessonId: string) {
    return this.prisma.lessonAttachment.findMany({
      where: { lessonId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async removeAttachment(
    attachmentId: string,
    userId: string,
    userRole: UserRole,
  ) {
    const attachment = await this.prisma.lessonAttachment.findUnique({
      where: { id: attachmentId },
      include: { lesson: { include: { module: { include: { course: true } } } } },
    });
    if (!attachment) throw new NotFoundException('Вложение не найдено');

    const course = attachment.lesson.module.course;
    if (course.creatorId !== userId && userRole !== UserRole.ADMIN) {
      throw new ForbiddenException('Нет прав для удаления этого файла');
    }

    const filePath = path.join(process.cwd(), attachment.url.substring(1));
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    return this.prisma.lessonAttachment.delete({ where: { id: attachmentId } });
  }
}
