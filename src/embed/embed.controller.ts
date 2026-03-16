import { Controller, Get, Param, UseGuards, Request } from '@nestjs/common';
import { EmbedService } from './embed.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('embed')
export class EmbedController {
  constructor(private readonly embedService: EmbedService) {}

  @Get('test/:id')
  async getEmbedTest(@Param('id') id: string) {
    return this.embedService.getEmbedTest(id);
  }

  @Get('test/:id/start')
  @UseGuards(JwtAuthGuard)
  async startEmbedTest(@Param('id') id: string, @Request() req) {
    return this.embedService.startEmbedTest(id, req.user.userId);
  }

  @Get('test/:id/submit')
  @UseGuards(JwtAuthGuard)
  async submitEmbedTest(@Param('id') id: string, @Request() req) {
    return this.embedService.submitEmbedTest(id, req.user.userId);
  }

  @Get('public/test/:id')
  async getPublicEmbedTest(@Param('id') id: string) {
    return this.embedService.getPublicEmbedTest(id);
  }
}