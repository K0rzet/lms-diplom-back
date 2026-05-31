import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Patch,
  Param,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Request,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { TestsService } from './tests.service';
import { CreateTestDto } from './dto/create-test.dto';
import { UpdateTestDto } from './dto/update-test.dto';
import { CreateQuestionDto } from './dto/create-question.dto';
import { SubmitTestDto } from './dto/submit-test.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

const answerFileStorage = diskStorage({
  destination: './uploads/submissions',
  filename: (_req, file, cb) => {
    const suffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, `${suffix}${extname(file.originalname)}`);
  },
});

@Controller('tests')
export class TestsController {
  constructor(private readonly testsService: TestsService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  createStandalone(@Body() dto: CreateTestDto, @Request() req) {
    return this.testsService.createStandalone(dto, req.user.userId);
  }

  @Get('my')
  @UseGuards(JwtAuthGuard)
  getMyTests(@Request() req) {
    return this.testsService.getMyTests(req.user.userId);
  }

  @Post('lessons/:lessonId')
  @UseGuards(JwtAuthGuard)
  create(
    @Param('lessonId') lessonId: string,
    @Body() createTestDto: CreateTestDto,
    @Request() req,
  ) {
    return this.testsService.create(createTestDto, lessonId, req.user.userId);
  }

  @Get('attempts/:attemptId')
  @UseGuards(JwtAuthGuard)
  getAttemptById(@Param('attemptId') attemptId: string, @Request() req) {
    return this.testsService.getAttemptById(attemptId, req.user.userId);
  }

  @Get('attempts/:attemptId/recommendations')
  @UseGuards(JwtAuthGuard)
  getRecommendations(@Param('attemptId') attemptId: string, @Request() req) {
    return this.testsService.generateRecommendationsForAttempt(attemptId, req.user.userId);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.testsService.findOne(id);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  updateTest(@Param('id') id: string, @Body() dto: UpdateTestDto, @Request() req) {
    return this.testsService.updateTest(id, dto, req.user.userId);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  deleteTest(@Param('id') id: string, @Request() req) {
    return this.testsService.deleteTest(id, req.user.userId);
  }

  @Patch(':id/publish')
  @UseGuards(JwtAuthGuard)
  publishTest(@Param('id') id: string, @Request() req) {
    return this.testsService.publishTest(id, req.user.userId);
  }

  @Get(':id/my-attempts')
  @UseGuards(JwtAuthGuard)
  getMyAttempts(@Param('id') testId: string, @Request() req) {
    return this.testsService.getMyAttempts(testId, req.user.userId);
  }

  @Get(':id/statistics')
  @UseGuards(JwtAuthGuard)
  getStatistics(@Param('id') testId: string, @Request() req) {
    return this.testsService.getTestStatistics(testId, req.user.userId);
  }

  @Get(':id/question-stats')
  getQuestionStats(@Param('id') testId: string) {
    return this.testsService.getQuestionStats(testId);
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

  @Delete(':testId/questions')
  @UseGuards(JwtAuthGuard)
  deleteAllQuestions(@Param('testId') testId: string, @Request() req) {
    return this.testsService.deleteAllQuestions(testId, req.user);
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

  @Post('answers/:answerId/files')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FileInterceptor('file', { storage: answerFileStorage, limits: { fileSize: 50 * 1024 * 1024 } }))
  uploadAnswerFile(
    @Param('answerId') answerId: string,
    @UploadedFile() file: Express.Multer.File,
    @Request() req,
  ) {
    return this.testsService.uploadAnswerFile(answerId, file, req.user.userId);
  }
}
