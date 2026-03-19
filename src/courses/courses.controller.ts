import {
  Controller, Get, Post, Body, Patch, Param, Delete,
  Query, UseGuards, Request,
} from '@nestjs/common';
import { CoursesService } from './courses.service';
import { AIService } from '../ai/ai.service';
import { CreateCourseDto } from './dto/create-course.dto';
import { CreateModuleDto } from './dto/create-module.dto';
import { CreateLessonDto } from './dto/create-lesson.dto';
import { UpdateModuleDto } from './dto/update-module.dto';
import { UpdateLessonDto } from './dto/update-lesson.dto';
import { UpdateCourseStatusDto } from './dto/update-course-status.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

@Controller('courses')
export class CoursesController {
  constructor(
    private readonly coursesService: CoursesService,
    private readonly aiService: AIService,
  ) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  create(@Body() dto: CreateCourseDto, @Request() req) {
    return this.coursesService.create(dto, req.user.userId);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  findAll(
    @Query('search') search?: string,
    @Query('teacherId') teacherId?: string,
    @Query('sortBy') sortBy?: 'newest' | 'popular' | 'title',
    @Query('status') status?: string,
    @Request() req?,
  ) {
    return this.coursesService.findAll(
      { search, teacherId, sortBy, status },
      req?.user,
    );
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  findOne(@Param('id') id: string, @Request() req) {
    return this.coursesService.findOne(id, req.user);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  update(@Param('id') id: string, @Body() dto: Partial<CreateCourseDto>, @Request() req) {
    return this.coursesService.update(id, dto, req.user);
  }

  @Patch(':id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  updateStatus(@Param('id') id: string, @Body() dto: UpdateCourseStatusDto, @Request() req) {
    return this.coursesService.updateStatus(id, dto.status, req.user);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  remove(@Param('id') id: string, @Request() req) {
    return this.coursesService.remove(id, req.user);
  }

  @Post(':id/enroll')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('STUDENT')
  enroll(@Param('id') courseId: string, @Request() req) {
    return this.coursesService.enroll(courseId, req.user.userId);
  }

  // --- Modules ---

  @Post(':courseId/modules')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  createModule(@Param('courseId') courseId: string, @Body() dto: CreateModuleDto, @Request() req) {
    return this.coursesService.createModule(dto, courseId, req.user);
  }

  @Patch('modules/:moduleId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  updateModule(@Param('moduleId') moduleId: string, @Body() dto: UpdateModuleDto, @Request() req) {
    return this.coursesService.updateModule(moduleId, dto, req.user);
  }

  @Delete('modules/:moduleId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  removeModule(@Param('moduleId') moduleId: string, @Request() req) {
    return this.coursesService.removeModule(moduleId, req.user);
  }

  // --- Lessons ---

  @Post('modules/:moduleId/lessons')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  createLesson(@Param('moduleId') moduleId: string, @Body() dto: CreateLessonDto, @Request() req) {
    return this.coursesService.createLesson(dto, moduleId, req.user);
  }

  @Patch('lessons/:lessonId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  updateLesson(@Param('lessonId') lessonId: string, @Body() dto: UpdateLessonDto, @Request() req) {
    return this.coursesService.updateLesson(lessonId, dto, req.user);
  }

  @Delete('lessons/:lessonId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  removeLesson(@Param('lessonId') lessonId: string, @Request() req) {
    return this.coursesService.removeLesson(lessonId, req.user);
  }

  @Post('lessons/generate-content')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  async generateLessonContent(@Body() body: { topic: string; description?: string }) {
    const content = await this.aiService.generateLessonContent(body.topic, body.description);
    return { content };
  }

  @Get('lessons/:lessonId')
  @UseGuards(JwtAuthGuard)
  getLesson(@Param('lessonId') lessonId: string, @Request() req) {
    return this.coursesService.getLesson(lessonId, req.user);
  }
}
