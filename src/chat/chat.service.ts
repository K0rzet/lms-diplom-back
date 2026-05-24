import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AIService } from '../ai/ai.service';
import { SendMessageDto } from './dto/send-message.dto';

interface AIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

@Injectable()
export class ChatService {
  constructor(
    private prisma: PrismaService,
    private aiService: AIService,
  ) {}

  async sendMessage(
    sendMessageDto: SendMessageDto,
    userId: string,
    courseContext?: { courseTitle?: string; lessonTitle?: string; courseId?: string; lessonId?: string },
  ) {
    // Save user message
    const userMessage = await this.prisma.chatMessage.create({
      data: {
        message: sendMessageDto.message,
        isFromAI: false,
        userId,
      },
    });

    // Get previous messages for context
    const previousMessages = await this.prisma.chatMessage.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    // Convert to AI message format
    const aiMessages: AIMessage[] = previousMessages.reverse().map(msg => ({
      role: msg.isFromAI ? 'assistant' : 'user',
      content: msg.message,
    }));

    const authoringContext = (courseContext?.courseId || courseContext?.lessonId)
      ? await this.aiService.buildAuthoringContext(
        { courseId: courseContext.courseId, lessonId: courseContext.lessonId },
        userId,
        true,
      )
      : undefined;

    // Generate AI response with context
    const aiResponse = await this.aiService.generateChatResponse(
      sendMessageDto.message,
      {
        courseTitle: authoringContext?.courseTitle || courseContext?.courseTitle,
        lessonTitle: authoringContext?.lessonTitle || courseContext?.lessonTitle,
        authoringContext: authoringContext?.text,
        previousMessages: aiMessages,
      }
    );

    // Save AI response
    const aiMessage = await this.prisma.chatMessage.create({
      data: {
        message: aiResponse,
        isFromAI: true,
        userId,
      },
    });

    return {
      userMessage,
      aiMessage,
    };
  }

  async getChatHistory(userId: string, limit: number = 50) {
    return this.prisma.chatMessage.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async clearHistory(userId: string) {
    return this.prisma.chatMessage.deleteMany({
      where: { userId },
    });
  }
}
