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
import { AddCoAuthorDto, UpdateCoAuthorDto } from './dto/add-co-author.dto';
import { EnrollStudentDto, EnrollGroupDto } from './dto/enroll-student.dto';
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

  @Get('search-users')
  @UseGuards(JwtAuthGuard)
  searchUsers(@Query('q') query: string) {
    return this.coursesService.searchUsers(query);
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

  // --- Enrollment ---

  @Post(':id/enroll')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('STUDENT', 'TEACHER')
  enroll(@Param('id') courseId: string, @Request() req) {
    return this.coursesService.enroll(courseId, req.user.userId);
  }

  @Post(':id/enroll-student')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  enrollStudent(@Param('id') courseId: string, @Body() dto: EnrollStudentDto, @Request() req) {
    return this.coursesService.enrollStudentDirectly(courseId, dto, req.user);
  }

  @Post(':id/enroll-group')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  enrollGroup(@Param('id') courseId: string, @Body() dto: EnrollGroupDto, @Request() req) {
    return this.coursesService.enrollGroup(courseId, dto, req.user);
  }

  // --- Enrollment Requests ---

  @Get(':id/enrollment-requests')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  getEnrollmentRequests(@Param('id') courseId: string, @Request() req) {
    return this.coursesService.getEnrollmentRequests(courseId, req.user);
  }

  @Patch('enrollment-requests/:requestId/approve')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  approveRequest(@Param('requestId') requestId: string, @Request() req) {
    return this.coursesService.approveEnrollmentRequest(requestId, req.user);
  }

  @Patch('enrollment-requests/:requestId/reject')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  rejectRequest(@Param('requestId') requestId: string, @Request() req) {
    return this.coursesService.rejectEnrollmentRequest(requestId, req.user);
  }

  // --- Co-Authors ---

  @Post(':id/co-authors')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  addCoAuthor(@Param('id') courseId: string, @Body() dto: AddCoAuthorDto, @Request() req) {
    return this.coursesService.addCoAuthor(courseId, dto, req.user);
  }

  @Get(':id/co-authors')
  @UseGuards(JwtAuthGuard)
  getCoAuthors(@Param('id') courseId: string) {
    return this.coursesService.getCoAuthors(courseId);
  }

  @Patch('co-authors/:coAuthorId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  updateCoAuthor(@Param('coAuthorId') coAuthorId: string, @Body() dto: UpdateCoAuthorDto, @Request() req) {
    return this.coursesService.updateCoAuthor(coAuthorId, dto, req.user);
  }

  @Delete('co-authors/:coAuthorId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  removeCoAuthor(@Param('coAuthorId') coAuthorId: string, @Request() req) {
    return this.coursesService.removeCoAuthor(coAuthorId, req.user);
  }

  // --- Invitations ---

  @Post(':id/invitations')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  createInvitation(@Param('id') courseId: string, @Request() req) {
    return this.coursesService.createInvitation(courseId, req.user);
  }

  @Get(':id/invitations')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  getInvitations(@Param('id') courseId: string, @Request() req) {
    return this.coursesService.getInvitations(courseId, req.user);
  }

  @Delete('invitations/:invitationId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  deleteInvitation(@Param('invitationId') invitationId: string, @Request() req) {
    return this.coursesService.deleteInvitation(invitationId, req.user);
  }

  @Get('invitations/by-token/:token')
  @UseGuards(JwtAuthGuard)
  getInvitationInfo(@Param('token') token: string) {
    return this.coursesService.getInvitationInfo(token);
  }

  @Post('invitations/by-token/:token/accept')
  @UseGuards(JwtAuthGuard)
  acceptInvitation(@Param('token') token: string, @Request() req) {
    return this.coursesService.acceptInvitation(token, req.user.userId);
  }

  @Post('invitations/by-token/:token/decline')
  @UseGuards(JwtAuthGuard)
  declineInvitation(@Param('token') token: string) {
    return this.coursesService.declineInvitation(token);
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
  async generateLessonContent(
    @Body() body: { topic: string; description?: string; courseId?: string; lessonId?: string; prompt?: string },
    @Request() req,
  ) {
    const content = await this.aiService.generateLessonContentForUser(
      body.topic,
      body.description,
      req.user.userId,
      { courseId: body.courseId, lessonId: body.lessonId },
      body.prompt,
    );
    return { content };
  }

  @Get('lessons/:lessonId')
  @UseGuards(JwtAuthGuard)
  getLesson(@Param('lessonId') lessonId: string, @Request() req) {
    return this.coursesService.getLesson(lessonId, req.user);
  }
}
