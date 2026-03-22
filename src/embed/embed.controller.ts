import {
  Controller, Get, Post, Delete, Patch, Param, Body, Query,
  UseGuards, Request, Headers,
} from '@nestjs/common';
import { EmbedService } from './embed.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { AddDomainDto, CreateIntegrationKeyDto } from './dto/add-domain.dto';

@Controller('embed')
export class EmbedController {
  constructor(private readonly embedService: EmbedService) {}

  // ─── Домены ───

  @Post('domains')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  addDomain(@Request() req, @Body() dto: AddDomainDto) {
    return this.embedService.addDomain(req.user.userId, dto.domain);
  }

  @Get('domains')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  getDomains(@Request() req) {
    return this.embedService.getDomains(req.user.userId);
  }

  @Patch('domains/:id/toggle')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  toggleDomain(@Request() req, @Param('id') id: string) {
    return this.embedService.toggleDomain(req.user.userId, id);
  }

  @Delete('domains/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  removeDomain(@Request() req, @Param('id') id: string) {
    return this.embedService.removeDomain(req.user.userId, id);
  }

  // ─── Ключи интеграции ───

  @Post('keys')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  createKey(@Request() req, @Body() dto: CreateIntegrationKeyDto) {
    return this.embedService.createIntegrationKey(req.user.userId, dto.name, dto.allowAnonymous ?? false);
  }

  @Get('keys')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  getKeys(@Request() req) {
    return this.embedService.getIntegrationKeys(req.user.userId);
  }

  @Patch('keys/:id/toggle')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  toggleKey(@Request() req, @Param('id') id: string) {
    return this.embedService.toggleIntegrationKey(req.user.userId, id);
  }

  @Delete('keys/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  deleteKey(@Request() req, @Param('id') id: string) {
    return this.embedService.deleteIntegrationKey(req.user.userId, id);
  }

  // ─── Материал-пикер (доступные для встраивания) ───

  @Get('materials')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  getMaterials(@Request() req) {
    return this.embedService.getEmbeddableMaterials(req.user.userId);
  }

  // ─── Валидация embed-доступа ───

  @Post('validate')
  async validateAccess(
    @Body() body: { apiKey: string; externalUserId?: string; timestamp?: string; signature?: string },
  ) {
    return this.embedService.validateEmbedAccess(
      body.apiKey, body.externalUserId, body.timestamp, body.signature,
    );
  }

  // ─── Публичные embed-эндпоинты ───

  @Get('catalog')
  getEmbedCatalog() {
    return this.embedService.getEmbedCatalog();
  }

  @Get('course/:id')
  getEmbedCourse(@Param('id') id: string) {
    return this.embedService.getEmbedCourse(id);
  }

  @Get('lesson/:id')
  getEmbedLesson(@Param('id') id: string) {
    return this.embedService.getEmbedLesson(id);
  }

  @Get('test/:id')
  getEmbedTest(@Param('id') id: string) {
    return this.embedService.getEmbedTest(id);
  }

  @Get('test/:id/start')
  @UseGuards(JwtAuthGuard)
  startEmbedTest(@Param('id') id: string, @Request() req) {
    return this.embedService.startEmbedTest(id, req.user.userId);
  }

  @Get('test/:id/submit')
  @UseGuards(JwtAuthGuard)
  submitEmbedTest(@Param('id') id: string, @Request() req) {
    return this.embedService.submitEmbedTest(id, req.user.userId);
  }

  @Get('public/test/:id')
  getPublicEmbedTest(@Param('id') id: string) {
    return this.embedService.getPublicEmbedTest(id);
  }
}
