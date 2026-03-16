import {
  Controller,
  Get,
  Param,
  UseGuards,
  Request,
  ForbiddenException,
} from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UserRole } from '@prisma/client';

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  // Публичная статистика платформы
  @Get('platform')
  getPlatformStats() {
    return this.analyticsService.getPlatformStats();
  }

  // Статистика для преподавателя
  @Get('teacher')
  @UseGuards(JwtAuthGuard)
  async getTeacherStats(@Request() req) {
    if (req.user.role !== UserRole.TEACHER && req.user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Доступно только для преподавателей');
    }
    return this.analyticsService.getTeacherStats(req.user.userId);
  }

  // Детальная аналитика по курсу (для преподавателя)
  @Get('courses/:courseId')
  @UseGuards(JwtAuthGuard)
  async getCourseAnalytics(@Param('courseId') courseId: string, @Request() req) {
    if (req.user.role !== UserRole.TEACHER && req.user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Доступно только для преподавателей');
    }
    const analytics = await this.analyticsService.getCourseAnalytics(
      courseId,
      req.user.userId,
    );
    if (!analytics) {
      throw new ForbiddenException('Курс не найден или у вас нет доступа');
    }
    return analytics;
  }

  // Статистика студента (для самого студента или преподавателя)
  @Get('student')
  @UseGuards(JwtAuthGuard)
  getStudentStats(@Request() req) {
    return this.analyticsService.getStudentStats(req.user.userId);
  }

  // Статистика конкретного студента (для преподавателя)
  @Get('student/:studentId')
  @UseGuards(JwtAuthGuard)
  async getStudentStatsById(
    @Param('studentId') studentId: string,
    @Request() req,
  ) {
    if (req.user.role !== UserRole.TEACHER && req.user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Доступно только для преподавателей');
    }
    return this.analyticsService.getStudentStats(studentId);
  }
}

