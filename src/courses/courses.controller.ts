import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
  Request,
} from '@nestjs/common';
import { CoursesService } from './courses.service';
import { CreateCourseDto } from './dto/create-course.dto';
import { CreateModuleDto } from './dto/create-module.dto';
import { CreateLessonDto } from './dto/create-lesson.dto';
import { EnrollCourseDto } from './dto/enroll-course.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('courses')
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  create(@Body() createCourseDto: CreateCourseDto, @Request() req) {
    return this.coursesService.create(createCourseDto, req.user.userId);
  }

  @Get()
  findAll(
    @Query('search') search?: string,
    @Query('teacherId') teacherId?: string,
    @Query('sortBy') sortBy?: 'newest' | 'popular' | 'title',
  ) {
    return this.coursesService.findAll({ search, teacherId, sortBy });
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.coursesService.findOne(id);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  update(@Param('id') id: string, @Body() updateCourseDto: Partial<CreateCourseDto>, @Request() req) {
    return this.coursesService.update(id, updateCourseDto, req.user.userId);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  remove(@Param('id') id: string, @Request() req) {
    return this.coursesService.remove(id, req.user.userId);
  }

  @Post(':id/enroll')
  @UseGuards(JwtAuthGuard)
  enroll(@Param('id') courseId: string, @Request() req) {
    return this.coursesService.enroll({ courseId }, req.user.userId);
  }

  @Post(':courseId/modules')
  @UseGuards(JwtAuthGuard)
  createModule(
    @Param('courseId') courseId: string,
    @Body() createModuleDto: CreateModuleDto,
    @Request() req,
  ) {
    return this.coursesService.createModule(createModuleDto, courseId, req.user.userId);
  }

  @Post('modules/:moduleId/lessons')
  @UseGuards(JwtAuthGuard)
  createLesson(
    @Param('moduleId') moduleId: string,
    @Body() createLessonDto: CreateLessonDto,
    @Request() req,
  ) {
    return this.coursesService.createLesson(createLessonDto, moduleId, req.user.userId);
  }
}