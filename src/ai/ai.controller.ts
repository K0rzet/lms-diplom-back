import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { AIService, CourseStructureSuggestion } from './ai.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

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
  @UseGuards(JwtAuthGuard)
  async suggestStructure(
    @Body() body: { title: string; description?: string },
  ): Promise<{ structures: CourseStructureSuggestion[] }> {
    const structures = await this.aiService.suggestCourseStructure(
      body.title || 'Новый курс',
      body.description,
    );
    return { structures };
  }

  @Post('generate-questions')
  @UseGuards(JwtAuthGuard)
  async generateQuestionsByPrompt(
    @Body() body: { topic: string; count?: number; isSurvey?: boolean },
  ) {
    const questions = await this.aiService.generateQuestionsByPrompt(
      body.topic,
      body.count || 5,
      body.isSurvey ?? false,
    );
    return { questions };
  }
}
