import { Controller, Post, Get, Body, UseGuards, Request, Query } from '@nestjs/common';
import { ChatService } from './chat.service';
import { SendMessageDto } from './dto/send-message.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('chat')
@UseGuards(JwtAuthGuard)
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post('send')
  async sendMessage(@Body() sendMessageDto: SendMessageDto, @Request() req) {
    const context = (sendMessageDto.lessonTitle || sendMessageDto.courseTitle)
      ? { lessonTitle: sendMessageDto.lessonTitle, courseTitle: sendMessageDto.courseTitle, lessonId: sendMessageDto.lessonId, courseId: sendMessageDto.courseId }
      : undefined;
    return this.chatService.sendMessage(sendMessageDto, req.user.userId, context);
  }

  @Get('history')
  async getChatHistory(@Request() req, @Query('limit') limit?: string) {
    const limitNumber = limit ? parseInt(limit, 10) : 50;
    return this.chatService.getChatHistory(req.user.userId, limitNumber);
  }
}
