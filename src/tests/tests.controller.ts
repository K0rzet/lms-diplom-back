import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  UseGuards,
  Request,
} from '@nestjs/common';
import { TestsService } from './tests.service';
import { CreateTestDto } from './dto/create-test.dto';
import { CreateQuestionDto } from './dto/create-question.dto';
import { SubmitTestDto } from './dto/submit-test.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('tests')
export class TestsController {
  constructor(private readonly testsService: TestsService) {}

  @Post('lessons/:lessonId')
  @UseGuards(JwtAuthGuard)
  create(
    @Param('lessonId') lessonId: string,
    @Body() createTestDto: CreateTestDto,
    @Request() req,
  ) {
    return this.testsService.create(createTestDto, lessonId, req.user.userId);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.testsService.findOne(id);
  }

  @Patch(':id/publish')
  @UseGuards(JwtAuthGuard)
  publishTest(@Param('id') id: string, @Request() req) {
    return this.testsService.publishTest(id, req.user.userId);
  }

  @Post(':testId/questions')
  @UseGuards(JwtAuthGuard)
  createQuestion(
    @Param('testId') testId: string,
    @Body() createQuestionDto: CreateQuestionDto,
    @Request() req,
  ) {
    return this.testsService.createQuestion(createQuestionDto, testId, req.user.userId);
  }

  @Post(':id/start')
  @UseGuards(JwtAuthGuard)
  startTest(@Param('id') testId: string, @Request() req) {
    return this.testsService.startTest(testId, req.user.userId);
  }

  @Post(':id/submit')
  @UseGuards(JwtAuthGuard)
  submitTest(@Param('id') testId: string, @Body() submitTestDto: SubmitTestDto, @Request() req) {
    return this.testsService.submitTest(testId, submitTestDto, req.user.userId);
  }

  @Get(':id/results')
  @UseGuards(JwtAuthGuard)
  getTestResults(@Param('id') testId: string, @Request() req) {
    return this.testsService.getTestResults(testId, req.user.userId);
  }

  @Post('lessons/:lessonId/generate-questions')
  @UseGuards(JwtAuthGuard)
  generateQuestions(
    @Param('lessonId') lessonId: string,
    @Body() body: { count?: number },
    @Request() req,
  ) {
    return this.testsService.generateQuestions(lessonId, req.user.userId, body.count || 5);
  }
}