import {
  Controller, Post, Get, Delete, Param,
  UseGuards, UseInterceptors, UploadedFile, Request,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { UploadsService } from './uploads.service';

function fixOriginalName(file: Express.Multer.File): string {
  try {
    return Buffer.from(file.originalname, 'latin1').toString('utf8');
  } catch {
    return file.originalname;
  }
}

function generateFilename(_req: unknown, file: Express.Multer.File, cb: (err: Error | null, filename: string) => void) {
  const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
  const ext = extname(file.originalname);
  cb(null, `${uniqueSuffix}${ext}`);
}

const ALLOWED_IMAGE_TYPES = /^image\/(jpeg|png|gif|webp)$/;
const ALLOWED_VIDEO_TYPES = /^video\/(mp4|webm|quicktime|x-msvideo)$/;
const ALLOWED_DOCUMENT_TYPES = /^(application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|application\/vnd\.ms-powerpoint|application\/vnd\.openxmlformats-officedocument\.presentationml\.presentation|application\/vnd\.ms-excel|application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet|text\/plain|text\/csv)$/;

const imageStorage = diskStorage({
  destination: './uploads/images',
  filename: generateFilename,
});

const videoStorage = diskStorage({
  destination: './uploads/videos',
  filename: generateFilename,
});

const documentStorage = diskStorage({
  destination: './uploads/documents',
  filename: generateFilename,
});

function imageFileFilter(_req: any, file: Express.Multer.File, cb: (err: Error | null, accept: boolean) => void) {
  if (ALLOWED_IMAGE_TYPES.test(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new BadRequestException(`Недопустимый тип файла: ${file.mimetype}. Разрешены: jpg, png, gif, webp`), false);
  }
}

function videoFileFilter(_req: any, file: Express.Multer.File, cb: (err: Error | null, accept: boolean) => void) {
  if (ALLOWED_VIDEO_TYPES.test(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new BadRequestException(`Недопустимый тип файла: ${file.mimetype}. Разрешены: mp4, webm, mov, avi`), false);
  }
}

function documentFileFilter(_req: any, file: Express.Multer.File, cb: (err: Error | null, accept: boolean) => void) {
  if (ALLOWED_DOCUMENT_TYPES.test(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new BadRequestException(`Недопустимый тип файла: ${file.mimetype}. Разрешены: pdf, doc, docx, ppt, pptx, xls, xlsx, txt, csv`), false);
  }
}

@Controller('uploads')
@UseGuards(JwtAuthGuard)
export class UploadsController {
  constructor(private readonly uploadsService: UploadsService) {}

  @Post('image')
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  @UseInterceptors(FileInterceptor('file', {
    storage: imageStorage,
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: imageFileFilter,
  }))
  uploadImage(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('Файл обязателен');
    const originalName = fixOriginalName(file);
    return { url: this.uploadsService.getFileUrl(file), filename: file.filename, originalName, mimeType: file.mimetype, size: file.size };
  }

  @Post('video')
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  @UseInterceptors(FileInterceptor('file', {
    storage: videoStorage,
    limits: { fileSize: 100 * 1024 * 1024 },
    fileFilter: videoFileFilter,
  }))
  uploadVideo(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('Файл обязателен');
    const originalName = fixOriginalName(file);
    return { url: this.uploadsService.getFileUrl(file), filename: file.filename, originalName, mimeType: file.mimetype, size: file.size };
  }

  @Post('document')
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  @UseInterceptors(FileInterceptor('file', {
    storage: documentStorage,
    limits: { fileSize: 50 * 1024 * 1024 },
    fileFilter: documentFileFilter,
  }))
  uploadDocument(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('Файл обязателен');
    const originalName = fixOriginalName(file);
    return { url: this.uploadsService.getFileUrl(file), filename: file.filename, originalName, mimeType: file.mimetype, size: file.size };
  }

  @Post('lessons/:lessonId/attach')
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({ destination: './uploads/documents', filename: generateFilename }),
    limits: { fileSize: 100 * 1024 * 1024 },
    fileFilter: documentFileFilter,
  }))
  attachToLesson(
    @Param('lessonId') lessonId: string,
    @UploadedFile() file: Express.Multer.File,
    @Request() req: any,
  ) {
    if (!file) throw new BadRequestException('Файл обязателен');
    file.originalname = fixOriginalName(file);
    return this.uploadsService.attachToLesson(lessonId, file, req.user.userId, req.user.role);
  }

  @Get('lessons/:lessonId/attachments')
  getAttachments(@Param('lessonId') lessonId: string) {
    return this.uploadsService.getAttachments(lessonId);
  }

  @Delete('attachments/:id')
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  removeAttachment(@Param('id') id: string, @Request() req: any) {
    return this.uploadsService.removeAttachment(id, req.user.userId, req.user.role);
  }
}
