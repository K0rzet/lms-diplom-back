import { Controller, Get, Post, Patch, Body, UseGuards, Request, Param } from '@nestjs/common';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('users')
export class UsersController {
  constructor(private usersService: UsersService) {}

  // Публичные эндпоинты (без авторизации)
  @Get('teachers')
  async getTeachers() {
    return this.usersService.getTeachers();
  }

  @Get('teachers/:id')
  async getTeacherProfile(@Param('id') id: string) {
    return this.usersService.getTeacherProfile(id);
  }

  // Защищённые эндпоинты
  @Get()
  @UseGuards(JwtAuthGuard)
  async findAll() {
    return this.usersService.findAll();
  }

  @Get('profile')
  @UseGuards(JwtAuthGuard)
  async getProfile(@Request() req) {
    return this.usersService.findOne(req.user.userId);
  }

  @Patch('profile')
  @UseGuards(JwtAuthGuard)
  async updateProfile(
    @Request() req,
    @Body() data: { firstName?: string; lastName?: string; bio?: string },
  ) {
    return this.usersService.updateProfile(req.user.userId, data);
  }

  @Get('enrollments')
  @UseGuards(JwtAuthGuard)
  async getEnrollments(@Request() req) {
    return this.usersService.getEnrollments(req.user.userId);
  }

  @Get('test-attempts')
  @UseGuards(JwtAuthGuard)
  async getTestAttempts(@Request() req) {
    return this.usersService.getTestAttempts(req.user.userId);
  }

  @Get('courses/:courseId/progress')
  @UseGuards(JwtAuthGuard)
  async getCourseProgress(@Param('courseId') courseId: string, @Request() req) {
    return this.usersService.getCourseProgress(req.user.userId, courseId);
  }

  @Post('lessons/:lessonId/complete')
  @UseGuards(JwtAuthGuard)
  async markLessonComplete(@Param('lessonId') lessonId: string, @Request() req) {
    return this.usersService.markLessonComplete(req.user.userId, lessonId);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  async findOne(@Param('id') id: string) {
    return this.usersService.findOne(id);
  }
}