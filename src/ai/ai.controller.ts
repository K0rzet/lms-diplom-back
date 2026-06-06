import { Controller, Post, Body, Request, UseGuards } from '@nestjs/common';
import { AIService, CourseStructureSuggestion } from './ai.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

@Controller('ai')
export class AIController {
  constructor(private readonly aiService: AIService) {}

  @Post('suggest-titles')
  @UseGuards(JwtAuthGuard)
  async suggestTitles(
    @Body() body: { currentTitle?: string; topic?: string },
  ) {
    const titles = await this.aiService.suggestCourseTitles(
      body.currentTitle || '',
      body.topic,
    );
    return { titles };
  }

  @Post('suggest-descriptions')
  @UseGuards(JwtAuthGuard)
  async suggestDescriptions(
    @Body() body: { title: string; currentDescription?: string },
  ) {
    const descriptions = await this.aiService.suggestCourseDescriptions(
      body.title || 'Новый курс',
      body.currentDescription,
    );
    return { descriptions };
  }

  @Post('suggest-structure')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  async suggestStructure(
    @Body() body: { title: string; description?: string; courseId?: string; prompt?: string },
    @Request() req,
  ): Promise<{ structures: CourseStructureSuggestion[] }> {
    const structures = await this.aiService.suggestCourseStructureForUser(
      body.title || 'Новый курс',
      body.description,
      req.user.userId,
      body.courseId,
      body.prompt,
    );
    return { structures };
  }

  @Post('generate-questions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  async generateQuestionsByPrompt(
    @Body() body: { topic: string; count?: number; isSurvey?: boolean; courseId?: string; lessonId?: string; testId?: string },
    @Request() req,
  ) {
    const questions = await this.aiService.generateQuestionsByPromptForUser(
      body.topic,
      body.count || 5,
      body.isSurvey ?? false,
      req.user.userId,
      { courseId: body.courseId, lessonId: body.lessonId, testId: body.testId },
    );
    return { questions };
  }
}
