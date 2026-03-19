import {
  Controller, Post, Get, Patch, Delete, Param, Body,
  UseGuards, UseInterceptors, UploadedFiles, Request,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { AssignmentsService } from './assignments.service';
import { CreateAssignmentDto } from './dto/create-assignment.dto';
import { UpdateAssignmentDto } from './dto/update-assignment.dto';
import { GradeAssignmentDto } from './dto/grade-assignment.dto';
import { SubmitAssignmentDto } from './dto/submit-assignment.dto';

const submissionStorage = diskStorage({
  destination: './uploads/submissions',
  filename: (_req, file, cb) => {
    const suffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, `${suffix}${extname(file.originalname)}`);
  },
});

@Controller('assignments')
@UseGuards(JwtAuthGuard)
export class AssignmentsController {
  constructor(private readonly service: AssignmentsService) {}

  @Post('modules/:moduleId')
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  create(
    @Param('moduleId') moduleId: string,
    @Body() dto: CreateAssignmentDto,
    @Request() req,
  ) {
    return this.service.create(dto, moduleId, req.user);
  }

  @Get(':id')
  getById(@Param('id') id: string, @Request() req) {
    return this.service.getById(id, req.user.userId);
  }

  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateAssignmentDto,
    @Request() req,
  ) {
    return this.service.update(id, dto, req.user);
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  remove(@Param('id') id: string, @Request() req) {
    return this.service.remove(id, req.user);
  }

  @Post(':id/submit')
  @UseInterceptors(FilesInterceptor('files', 10, { storage: submissionStorage, limits: { fileSize: 50 * 1024 * 1024 } }))
  submit(
    @Param('id') id: string,
    @Body() dto: SubmitAssignmentDto,
    @UploadedFiles() files: Express.Multer.File[],
    @Request() req,
  ) {
    return this.service.submit(id, req.user.userId, dto.text, files);
  }

  @Get(':id/submissions')
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  getSubmissions(@Param('id') id: string, @Request() req) {
    return this.service.getSubmissions(id, req.user);
  }

  @Post('submissions/:submissionId/ai-grade')
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  aiGrade(@Param('submissionId') submissionId: string, @Request() req) {
    return this.service.aiGrade(submissionId, req.user);
  }

  @Patch('submissions/:submissionId/grade')
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  grade(
    @Param('submissionId') submissionId: string,
    @Body() dto: GradeAssignmentDto,
    @Request() req,
  ) {
    return this.service.grade(submissionId, dto, req.user);
  }
}
