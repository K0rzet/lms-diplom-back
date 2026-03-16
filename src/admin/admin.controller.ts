import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  Request,
  ForbiddenException,
} from '@nestjs/common';
import { AdminService } from './admin.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UserRole } from '@prisma/client';

@Controller('admin')
@UseGuards(JwtAuthGuard)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  // Проверка прав админа
  private checkAdmin(req: any) {
    if (req.user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Доступ только для администраторов');
    }
  }

  // Управление пользователями
  @Get('users')
  async getUsers(
    @Request() req,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
  ) {
    this.checkAdmin(req);
    return this.adminService.getUsers(
      page ? parseInt(page) : 1,
      limit ? parseInt(limit) : 20,
      search,
    );
  }

  @Patch('users/:id/role')
  async changeUserRole(
    @Param('id') userId: string,
    @Body() body: { role: UserRole },
    @Request() req,
  ) {
    this.checkAdmin(req);
    return this.adminService.changeUserRole(userId, body.role, req.user.userId);
  }

  @Patch('users/:id/toggle-active')
  async toggleUserActive(@Param('id') userId: string, @Request() req) {
    this.checkAdmin(req);
    return this.adminService.toggleUserActive(userId, req.user.userId);
  }

  @Delete('users/:id')
  async deleteUser(@Param('id') userId: string, @Request() req) {
    this.checkAdmin(req);
    return this.adminService.deleteUser(userId, req.user.userId);
  }

  // Управление курсами
  @Get('courses')
  async getCourses(
    @Request() req,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    this.checkAdmin(req);
    return this.adminService.getCourses(
      page ? parseInt(page) : 1,
      limit ? parseInt(limit) : 20,
    );
  }

  @Delete('courses/:id')
  async deleteCourse(@Param('id') courseId: string, @Request() req) {
    this.checkAdmin(req);
    return this.adminService.deleteCourse(courseId);
  }

  // Системная статистика
  @Get('stats')
  async getSystemStats(@Request() req) {
    this.checkAdmin(req);
    return this.adminService.getSystemStats();
  }
}

