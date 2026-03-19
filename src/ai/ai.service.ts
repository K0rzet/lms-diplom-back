import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface AIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface GeneratedQuestion {
  text: string;
  type: 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'TEXT';
  options: string[];
  correctAnswer: string;
  explanation: string;
}

interface TextAnswerEvaluation {
  isCorrect: boolean;
  score: number;
  feedback: string;
  suggestions: string[];
}

@Injectable()
export class AIService {
  private readonly logger = new Logger(AIService.name);
  private readonly apiUrl: string;
  private readonly model: string;

  constructor(private configService: ConfigService) {
    this.apiUrl =
      this.configService.get<string>('OLLAMA_API_URL') ||
      'http://localhost:11434/v1/chat/completions';
    this.model =
      this.configService.get<string>('OLLAMA_MODEL') || 'llama3';
  }

  private async callAI(
    messages: AIMessage[],
    temperature = 0.7,
  ): Promise<string> {
    try {
      const response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          messages,
          temperature,
          max_tokens: 2000,
        }),
      });

      if (!response.ok) {
        throw new Error(`Ollama API error: ${response.status}`);
      }

      const data = await response.json();
      return data.choices?.[0]?.message?.content || '';
    } catch (error) {
      this.logger.error('Ошибка вызова Ollama API:', error);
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
    const contextLines = [
      context?.courseTitle ? `Текущий курс: ${context.courseTitle}` : '',
      context?.lessonTitle ? `Текущий урок: ${context.lessonTitle}` : '',
    ].filter(Boolean).join('\n');

    const systemPrompt = `You are an AI assistant for the EduMind Assistant educational platform.
You MUST ALWAYS respond ONLY in Russian language (Русский). This is a hard requirement — never use English or any other language in your responses.
Use Markdown formatting: **bold**, *italic*, headings (##, ###), lists (-, 1.), code blocks (\`\`\`language) and inline code (\`).
Be friendly, supportive, give specific and useful answers. Structure long answers with headings and lists.
${contextLines}`;

    const wrappedMessage = `${userMessage}\n\n[Отвечай на русском языке. Respond in Russian.]`;

    const messages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      ...(context?.previousMessages || []),
      { role: 'user', content: wrappedMessage },
    ];

    return this.callAI(messages, 0.7);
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
    const systemPrompt = `You are a test question generator for an educational platform. ALL text content (questions, options, explanations) MUST be in Russian language.
Create ${questionCount} questions based on the provided study material.

Requirements:
1. Questions must test understanding of key concepts
2. Medium difficulty
3. Each question must have an explanation
4. Question types: ${questionTypes.join(', ')}
5. ALL text values MUST be written in Russian

Response format — JSON array:
[
  {
    "text": "Текст вопроса на русском",
    "type": "MULTIPLE_CHOICE" | "TRUE_FALSE" | "TEXT",
    "options": ["Вариант А", "Вариант Б", "Вариант В", "Вариант Г"],
    "correctAnswer": "Правильный ответ на русском",
    "explanation": "Объяснение на русском"
  }
]

IMPORTANT: Return ONLY valid JSON array. All string values in Russian.`;

    const userPrompt = `Урок: "${lessonTitle}"

Содержимое урока:
${lessonContent}

Создай ${questionCount} тестовых вопросов.`;

    const messages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    const response = await this.callAI(messages, 0.5);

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
    const systemPrompt = `You are an expert at evaluating student answers. You MUST write all text values (feedback, suggestions) in Russian language ONLY.

Evaluation criteria:
1. Correctness — match with the reference answer
2. Completeness — how fully the topic is covered
3. Understanding — does the student demonstrate understanding

Response format — JSON only:
{
  "isCorrect": true/false,
  "score": 0-100,
  "feedback": "Подробный комментарий на русском языке",
  "suggestions": ["Рекомендация на русском 1", "Рекомендация на русском 2"]
}

IMPORTANT: Return ONLY valid JSON without extra text. All string values MUST be in Russian.`;

    const userPrompt = `Вопрос: ${question}

Эталонный ответ: ${correctAnswer}

Ответ студента: ${studentAnswer}

${lessonContext ? `Контекст урока: ${lessonContext}` : ''}

Оцени ответ студента.`;

    const messages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    const response = await this.callAI(messages, 0.3);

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

    const systemPrompt = `You are an educational consultant. You MUST ALWAYS respond ONLY in Russian language (Русский). Never use English.
Analyze the student's test results and give personalized recommendations in Russian.
Use Markdown formatting. Be positive and motivating.

Format:
1. Brief assessment
2. Strengths
3. Areas for improvement
4. Specific study recommendations`;

    const userPrompt = `Урок: "${lessonTitle}"
Результат: ${correctCount}/${totalCount} (${percentage}%)

Детали ответов:
${testResults.map((r, i) => `${i + 1}. ${r.isCorrect ? '✓' : '✗'} ${r.question.substring(0, 50)}...`).join('\n')}

Составь рекомендации для студента. [Отвечай на русском языке.]`;

    const messages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    return this.callAI(messages, 0.7);
  }

  async generateLessonContent(topic: string, description?: string): Promise<string> {
    const systemPrompt = `You are an experienced teacher creating study materials. Create lesson content in HTML format.
ALL content MUST be written in Russian language (Русский). Never use English in the output.

Requirements:
- Use tags: <h2>, <h3>, <p>, <ul>, <ol>, <li>, <strong>, <em>, <blockquote>, <pre><code>
- Do NOT use <h1>
- Structure: introduction, main concepts, examples, conclusion
- Length: 800-1500 words
- Language: Russian ONLY
- Add code examples if the topic is technical
- Be specific and practical`;

    const userPrompt = `Создай содержание урока на тему: "${topic}"${description ? `\n\nДополнительное описание: ${description}` : ''}

Верни только HTML-код содержания, без обёртки <html>, <body> и т.д.`;

    const messages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    const result = await this.callAI(messages, 0.7);

    const htmlMatch = result.match(/<h[2-6][\s\S]*$/i);
    if (htmlMatch) return htmlMatch[0];

    return result.includes('<') ? result : `<h2>${topic}</h2><p>${result}</p>`;
  }
}

