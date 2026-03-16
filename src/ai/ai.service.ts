import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface AIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface GeneratedQuestion {
  text: string;
  type: 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'TEXT';
  options: string[];
  correctAnswer: string;
  explanation: string;
}

interface TextAnswerEvaluation {
  isCorrect: boolean;
  score: number; // 0-100
  feedback: string;
  suggestions: string[];
}

@Injectable()
export class AIService {
  private readonly logger = new Logger(AIService.name);
  private readonly apiKey: string;
  private readonly apiUrl: string;
  private readonly model: string;

  constructor(private configService: ConfigService) {
    this.apiKey = this.configService.get<string>('OPENAI_API_KEY') || '';
    this.apiUrl = this.configService.get<string>('OPENAI_API_URL') || 'https://api.openai.com/v1/chat/completions';
    this.model = this.configService.get<string>('OPENAI_MODEL') || 'gpt-3.5-turbo';
  }

  private async callOpenAI(messages: AIMessage[], temperature: number = 0.7): Promise<string> {
    if (!this.apiKey) {
      this.logger.warn('OpenAI API ключ не настроен, используется заглушка');
      return this.getFallbackResponse(messages);
    }

    try {
      const response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          messages,
          temperature,
          max_tokens: 2000,
        }),
      });

      if (!response.ok) {
        throw new Error(`OpenAI API error: ${response.status}`);
      }

      const data = await response.json();
      return data.choices[0]?.message?.content || '';
    } catch (error) {
      this.logger.error('Ошибка вызова OpenAI API:', error);
      return this.getFallbackResponse(messages);
    }
  }

  private getFallbackResponse(messages: AIMessage[]): string {
    const lastUserMessage = messages.filter(m => m.role === 'user').pop()?.content || '';
    
    // Интеллектуальные ответы на основе контекста
    if (lastUserMessage.toLowerCase().includes('курс')) {
      return 'Я AI-помощник EduMind Assistant. Могу помочь вам с вопросами по курсам! Расскажите подробнее, что вас интересует: содержание материалов, структура обучения или тестирование?';
    }
    if (lastUserMessage.toLowerCase().includes('тест')) {
      return 'Тестирование — важная часть обучения! Я могу помочь вам подготовиться к тестам, объяснить сложные темы или разобрать ошибки. Какой именно тест вас интересует?';
    }
    if (lastUserMessage.toLowerCase().includes('помощь') || lastUserMessage.toLowerCase().includes('помоги')) {
      return 'Конечно, я готов помочь! Я могу: 🎓 Объяснить учебный материал, 📝 Помочь с подготовкой к тестам, 💡 Ответить на вопросы по курсам. Что именно вас интересует?';
    }
    
    return 'Спасибо за ваш вопрос! Я AI-помощник EduMind Assistant. Задайте мне вопрос по учебным материалам, и я постараюсь помочь вам разобраться в теме.';
  }

  /**
   * Генерирует ответ чат-бота на основе контекста
   */
  async generateChatResponse(
    userMessage: string,
    context?: { courseTitle?: string; lessonTitle?: string; previousMessages?: AIMessage[] }
  ): Promise<string> {
    const systemPrompt = `Ты — AI-ассистент образовательной платформы EduMind Assistant. 
Твоя задача — помогать студентам с учебными вопросами, объяснять сложные темы простым языком, мотивировать к обучению.

Правила:
1. Отвечай на русском языке
2. Будь дружелюбным и поддерживающим
3. Давай конкретные и полезные ответы
4. Если вопрос касается конкретного курса или урока, используй контекст
5. Используй эмодзи для улучшения читаемости
6. Если не знаешь ответа, честно скажи об этом

${context?.courseTitle ? `Текущий курс: ${context.courseTitle}` : ''}
${context?.lessonTitle ? `Текущий урок: ${context.lessonTitle}` : ''}`;

    const messages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      ...(context?.previousMessages || []),
      { role: 'user', content: userMessage },
    ];

    return this.callOpenAI(messages, 0.7);
  }

  /**
   * Генерирует тестовые вопросы на основе содержимого урока
   */
  async generateTestQuestions(
    lessonContent: string,
    lessonTitle: string,
    questionCount: number = 5,
    questionTypes: ('MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'TEXT')[] = ['MULTIPLE_CHOICE', 'TRUE_FALSE', 'TEXT']
  ): Promise<GeneratedQuestion[]> {
    const systemPrompt = `Ты — генератор тестовых вопросов для образовательной платформы.
Создай ${questionCount} вопросов на основе предоставленного учебного материала.

Требования:
1. Вопросы должны проверять понимание ключевых концепций
2. Сложность должна быть средней
3. Каждый вопрос должен иметь объяснение правильного ответа
4. Типы вопросов: ${questionTypes.join(', ')}

Формат ответа — JSON массив:
[
  {
    "text": "Текст вопроса",
    "type": "MULTIPLE_CHOICE" | "TRUE_FALSE" | "TEXT",
    "options": ["Вариант A", "Вариант B", "Вариант C", "Вариант D"], // для MULTIPLE_CHOICE
    "correctAnswer": "Правильный ответ",
    "explanation": "Объяснение почему этот ответ правильный"
  }
]

ВАЖНО: Верни ТОЛЬКО валидный JSON массив без дополнительного текста.`;

    const userPrompt = `Урок: "${lessonTitle}"

Содержимое урока:
${lessonContent}

Создай ${questionCount} тестовых вопросов.`;

    const messages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    const response = await this.callOpenAI(messages, 0.5);

    try {
      // Пытаемся извлечь JSON из ответа
      const jsonMatch = response.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]) as GeneratedQuestion[];
      }
      return this.generateFallbackQuestions(lessonTitle, questionCount);
    } catch (error) {
      this.logger.error('Ошибка парсинга вопросов от AI:', error);
      return this.generateFallbackQuestions(lessonTitle, questionCount);
    }
  }

  private generateFallbackQuestions(lessonTitle: string, count: number): GeneratedQuestion[] {
    const questions: GeneratedQuestion[] = [];
    
    for (let i = 0; i < count; i++) {
      if (i % 3 === 0) {
        questions.push({
          text: `Вопрос ${i + 1} по теме "${lessonTitle}": Какое из следующих утверждений верно?`,
          type: 'MULTIPLE_CHOICE',
          options: ['Вариант A', 'Вариант B', 'Вариант C', 'Вариант D'],
          correctAnswer: 'Вариант A',
          explanation: 'Вариант A является правильным ответом согласно материалу урока.',
        });
      } else if (i % 3 === 1) {
        questions.push({
          text: `Утверждение по теме "${lessonTitle}": Данная концепция верна.`,
          type: 'TRUE_FALSE',
          options: ['Верно', 'Неверно'],
          correctAnswer: 'true',
          explanation: 'Утверждение соответствует материалу урока.',
        });
      } else {
        questions.push({
          text: `Опишите основную концепцию урока "${lessonTitle}" своими словами.`,
          type: 'TEXT',
          options: [],
          correctAnswer: 'Развёрнутый ответ студента',
          explanation: 'Оценивается понимание материала и способность изложить его своими словами.',
        });
      }
    }
    
    return questions;
  }

  /**
   * Оценивает текстовый ответ студента с помощью AI
   */
  async evaluateTextAnswer(
    question: string,
    studentAnswer: string,
    correctAnswer: string,
    lessonContext?: string
  ): Promise<TextAnswerEvaluation> {
    const systemPrompt = `Ты — эксперт по оценке учебных ответов. Оцени ответ студента.

Критерии оценки:
1. Правильность — соответствие эталонному ответу по смыслу
2. Полнота — насколько полно раскрыта тема
3. Понимание — демонстрирует ли студент понимание материала

Формат ответа — JSON:
{
  "isCorrect": true/false,
  "score": 0-100,
  "feedback": "Подробный комментарий к ответу",
  "suggestions": ["Рекомендация 1", "Рекомендация 2"]
}

ВАЖНО: Верни ТОЛЬКО валидный JSON без дополнительного текста.`;

    const userPrompt = `Вопрос: ${question}

Эталонный ответ: ${correctAnswer}

Ответ студента: ${studentAnswer}

${lessonContext ? `Контекст урока: ${lessonContext}` : ''}

Оцени ответ студента.`;

    const messages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    const response = await this.callOpenAI(messages, 0.3);

    try {
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]) as TextAnswerEvaluation;
      }
      return this.getFallbackEvaluation(studentAnswer);
    } catch (error) {
      this.logger.error('Ошибка парсинга оценки от AI:', error);
      return this.getFallbackEvaluation(studentAnswer);
    }
  }

  private getFallbackEvaluation(studentAnswer: string): TextAnswerEvaluation {
    const hasContent = studentAnswer.trim().length > 20;
    return {
      isCorrect: hasContent,
      score: hasContent ? 70 : 30,
      feedback: hasContent 
        ? 'Ваш ответ получен и содержит релевантную информацию. Для более точной оценки рекомендуется проверка преподавателем.'
        : 'Ответ слишком краткий. Постарайтесь раскрыть тему более подробно.',
      suggestions: hasContent 
        ? ['Продолжайте в том же духе!', 'Старайтесь приводить больше примеров']
        : ['Изучите материал урока ещё раз', 'Попробуйте ответить более развёрнуто'],
    };
  }

  /**
   * Генерирует персонализированные рекомендации на основе результатов теста
   */
  async generateRecommendations(
    testResults: { question: string; studentAnswer: string; isCorrect: boolean }[],
    lessonTitle: string
  ): Promise<string> {
    const correctCount = testResults.filter(r => r.isCorrect).length;
    const totalCount = testResults.length;
    const percentage = Math.round((correctCount / totalCount) * 100);

    const systemPrompt = `Ты — образовательный консультант. Проанализируй результаты теста студента и дай персонализированные рекомендации.

Формат ответа:
1. Краткая оценка результата
2. Сильные стороны
3. Области для улучшения
4. Конкретные рекомендации по изучению материала

Будь позитивным и мотивирующим!`;

    const userPrompt = `Урок: "${lessonTitle}"
Результат: ${correctCount}/${totalCount} (${percentage}%)

Детали ответов:
${testResults.map((r, i) => `${i + 1}. ${r.isCorrect ? '✓' : '✗'} ${r.question.substring(0, 50)}...`).join('\n')}

Составь рекомендации для студента.`;

    const messages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    return this.callOpenAI(messages, 0.7);
  }
}

