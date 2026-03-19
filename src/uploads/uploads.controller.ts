import {
  Controller, Post, Get, Delete, Param,
  UseGuards, UseInterceptors, UploadedFile, Request,
  ParseFilePipeBuilder, HttpStatus,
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

@Controller('uploads')
@UseGuards(JwtAuthGuard)
export class UploadsController {
  constructor(private readonly uploadsService: UploadsService) {}

  @Post('image')
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  @UseInterceptors(FileInterceptor('file', { storage: imageStorage, limits: { fileSize: 10 * 1024 * 1024 } }))
  uploadImage(
    @UploadedFile(
      new ParseFilePipeBuilder()
        .addFileTypeValidator({ fileType: /(jpg|jpeg|png|gif|webp|svg)$/i })
        .addMaxSizeValidator({ maxSize: 10 * 1024 * 1024 })
        .build({ errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY }),
    )
    file: Express.Multer.File,
  ) {
    const originalName = fixOriginalName(file);
    return { url: this.uploadsService.getFileUrl(file), filename: file.filename, originalName, mimeType: file.mimetype, size: file.size };
  }

  @Post('video')
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  @UseInterceptors(FileInterceptor('file', { storage: videoStorage, limits: { fileSize: 100 * 1024 * 1024 } }))
  uploadVideo(
    @UploadedFile(
      new ParseFilePipeBuilder()
        .addFileTypeValidator({ fileType: /(mp4|webm|mov|avi)$/i })
        .addMaxSizeValidator({ maxSize: 100 * 1024 * 1024 })
        .build({ errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY }),
    )
    file: Express.Multer.File,
  ) {
    const originalName = fixOriginalName(file);
    return { url: this.uploadsService.getFileUrl(file), filename: file.filename, originalName, mimeType: file.mimetype, size: file.size };
  }

  @Post('document')
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  @UseInterceptors(FileInterceptor('file', { storage: documentStorage, limits: { fileSize: 50 * 1024 * 1024 } }))
  uploadDocument(
    @UploadedFile(
      new ParseFilePipeBuilder()
        .addMaxSizeValidator({ maxSize: 50 * 1024 * 1024 })
        .build({ errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY }),
    )
    file: Express.Multer.File,
  ) {
    const originalName = fixOriginalName(file);
    return { url: this.uploadsService.getFileUrl(file), filename: file.filename, originalName, mimeType: file.mimetype, size: file.size };
  }

  @Post('lessons/:lessonId/attach')
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({ destination: './uploads/documents', filename: generateFilename }),
    limits: { fileSize: 100 * 1024 * 1024 },
  }))
  attachToLesson(
    @Param('lessonId') lessonId: string,
    @UploadedFile() file: Express.Multer.File,
    @Request() req: any,
  ) {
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
