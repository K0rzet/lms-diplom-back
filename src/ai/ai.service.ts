import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import { join } from 'path';
import { PrismaService } from '../prisma/prisma.service';

interface AIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface AuthoringContextInput {
  courseId?: string;
  lessonId?: string;
  testId?: string;
}

export interface AuthoringContextSnapshot {
  text: string;
  courseTitle?: string;
  lessonTitle?: string;
  testTitle?: string;
  totals: {
    modules: number;
    lessons: number;
    tests: number;
    questions: number;
  };
}

export interface GeneratedQuestion {
  text: string;
  type: 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'TEXT';
  options: string[];
  correctAnswer: string;
  explanation: string;
}

export interface CourseStructureLesson {
  title: string;
  testTopic: string;
}

export interface CourseStructureModule {
  title: string;
  description: string;
  lessons: CourseStructureLesson[];
  assignmentTopic: string;
}

export interface CourseStructureSuggestion {
  label: string;
  modules: CourseStructureModule[];
}

interface TextAnswerEvaluation {
  isCorrect: boolean;
  score: number;
  feedback: string;
  suggestions: string[];
}

interface AIImageArtifact {
  base64: string;
  mimeType: string;
}

interface AIRequestOptions {
  enableImageGeneration?: boolean;
}

interface AIRequestResult {
  text: string;
  images: AIImageArtifact[];
}

interface LessonImagePlan {
  shouldGenerate: boolean;
  prompt: string;
  caption?: string;
}

class AIConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AIConfigurationError';
    Object.setPrototypeOf(this, AIConfigurationError.prototype);
  }
}

class AIProviderError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'AIProviderError';
    Object.setPrototypeOf(this, AIProviderError.prototype);
  }
}

class AIInvalidResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AIInvalidResponseError';
    Object.setPrototypeOf(this, AIInvalidResponseError.prototype);
  }
}

@Injectable()
export class AIService {
  private readonly logger = new Logger(AIService.name);
  private readonly apiUrl: string;
  private readonly model: string;
  private readonly maxTokens: number;
  private readonly retryCount: number;
  private readonly provider: string;
  private readonly apiKey?: string;
  private readonly projectId?: string;
  private readonly projectHeader?: string;
  private readonly authHeader: string;
  private readonly authScheme: string;
  private readonly extraHeaders: Record<string, string>;
  private readonly useResponsesApi: boolean;
  private readonly imageGenerationEnabled: boolean;
  private readonly imageGenerationSize: string;

  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
  ) {
    this.provider = this.configService.get<string>('AI_PROVIDER') || 'yandex';
    this.apiUrl =
      this.configService.get<string>('AI_API_URL') ||
      this.configService.get<string>('YANDEX_AI_API_URL') ||
      'https://ai.api.cloud.yandex.net/v1/responses';
    this.apiKey =
      this.configService.get<string>('AI_API_KEY') ||
      this.configService.get<string>('YANDEX_AI_API_KEY');
    this.projectId =
      this.configService.get<string>('AI_PROJECT_ID') ||
      this.configService.get<string>('YANDEX_FOLDER_ID');
    this.projectHeader =
      this.configService.get<string>('AI_PROJECT_HEADER') ||
      (this.provider === 'yandex' ? 'OpenAI-Project' : undefined);
    this.authHeader = this.configService.get<string>('AI_AUTH_HEADER') || 'Authorization';
    this.authScheme = this.configService.get<string>('AI_AUTH_SCHEME') || 'Bearer';
    this.extraHeaders = this.parseExtraHeaders(this.configService.get<string>('AI_EXTRA_HEADERS_JSON'));
    const endpointMode = this.configService.get<string>('AI_ENDPOINT_MODE');
    this.useResponsesApi = endpointMode
      ? endpointMode === 'responses'
      : this.apiUrl.endsWith('/responses');
    const configuredModel =
      this.configService.get<string>('AI_MODEL') ||
      this.configService.get<string>('YANDEX_AI_MODEL') ||
      'aliceai-llm-flash/latest';
    this.model = this.configService.get<string>('AI_MODEL_TEMPLATE')
      ? this.applyModelTemplate(
          this.configService.get<string>('AI_MODEL_TEMPLATE') || '',
          configuredModel,
        )
      : configuredModel.startsWith('gpt://')
      ? configuredModel
      : this.provider === 'yandex' && this.projectId
        ? `gpt://${this.projectId}/${configuredModel}`
        : configuredModel;
    this.maxTokens = Number(this.configService.get<string>('AI_MAX_TOKENS') || 7000);
    this.retryCount = this.parseRetryCount(this.configService.get<string>('AI_RETRY_COUNT'));
    this.imageGenerationEnabled =
      this.configService.get<string>('AI_IMAGE_GENERATION_ENABLED') !== 'false';
    this.imageGenerationSize =
      this.configService.get<string>('AI_IMAGE_GENERATION_SIZE') || '1024x1024';
  }

  private parseRetryCount(value?: string): number {
    const parsed = Number(value ?? 3);
    if (!Number.isFinite(parsed)) return 3;
    return Math.min(Math.max(Math.floor(parsed), 0), 10);
  }

  private parseExtraHeaders(value?: string): Record<string, string> {
    if (!value) return {};
    try {
      const parsed = JSON.parse(value);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      return Object.entries(parsed).reduce<Record<string, string>>((headers, [key, headerValue]) => {
        if (typeof headerValue === 'string') headers[key] = headerValue;
        return headers;
      }, {});
    } catch {
      this.logger.warn('AI_EXTRA_HEADERS_JSON is not valid JSON and will be ignored');
      return {};
    }
  }

  private applyModelTemplate(template: string, model: string): string {
    return template
      .replace(/\{model\}/g, model)
      .replace(/\{projectId\}/g, this.projectId || '')
      .replace(/\{provider\}/g, this.provider);
  }

  private readonly russianOutputPolicy = `Политика языка ответа:
- Пиши естественно и грамотно по-русски: объяснения, обратную связь, вопросы, описания, названия, рекомендации и учебные материалы.
- Весь обычный текст должен быть на русском языке. Английский допустим только для точных технических токенов, кода, команд, идентификаторов, JSON-ключей, enum-значений и официальных названий продуктов.
- Запрещено писать китайскими иероглифами или на китайском языке. Никогда не переходи на китайский, даже если тема лучше описана в китайских данных модели.
- Официальные названия языков программирования, frameworks, libraries, protocols, formats, tools, commands, abbreviations и identifiers оставляй в оригинальном написании: Rust, JavaScript, TypeScript, Python, React, NestJS, PostgreSQL, Prisma, Docker, API, REST, HTTP, HTML, CSS, JSON, SQL, Git, npm.
- Не транслитерируй и не переводи технические названия: пиши "Rust", не "Раст"; "JavaScript", не "ДжаваСкрипт"; "TypeScript", не "ТайпСкрипт"; "API", не "АПИ"; "JSON", не "Джейсон".
- Не придумывай русские замены техническим названиям. Если в исходном запросе есть Rust, REST API, JSON или TypeScript, эти токены должны остаться именно такими.
- Русская грамматика может естественно обрамлять техническое название, но сам технический токен должен оставаться неизменным.
- Если нужен JSON или HTML, сохрани точную схему/теги и применяй эту политику внутри текстовых значений.`;

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...this.extraHeaders,
    };

    if (this.apiKey) {
      headers[this.authHeader] = this.authScheme
        ? `${this.authScheme} ${this.apiKey}`
        : this.apiKey;
    }

    if (this.projectHeader && this.projectId) {
      headers[this.projectHeader] = this.projectId;
    }

    if (this.provider === 'yandex') {
      if (!this.apiKey) throw new AIConfigurationError('AI_API_KEY/YANDEX_AI_API_KEY is not configured');
      if (!this.projectId && !this.model.startsWith('gpt://')) {
        throw new AIConfigurationError('AI_PROJECT_ID/YANDEX_FOLDER_ID is not configured');
      }
    }

    return headers;
  }

  private buildResponsesInput(messages: AIMessage[]): { instructions: string; input: string } {
    const instructions = messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n\n');
    const input = messages
      .filter((message) => message.role !== 'system')
      .map((message) => {
        const role = message.role === 'assistant' ? 'assistant' : 'user';
        return `${role}:\n${message.content}`;
      })
      .join('\n\n');

    return { instructions, input };
  }

  private extractAIResponseResult(data: any): AIRequestResult {
    let text = '';
    if (typeof data?.output_text === 'string') text = data.output_text;
    if (typeof data?.choices?.[0]?.message?.content === 'string') {
      text = data.choices[0].message.content;
    }
    if (!text && Array.isArray(data?.output)) {
      text = data.output
        .flatMap((item) => Array.isArray(item?.content) ? item.content : [])
        .map((content) => content?.text)
        .filter((text) => typeof text === 'string')
        .join('\n')
        .trim();
    }

    const images = Array.isArray(data?.output)
      ? data.output
        .filter((item) => item?.type === 'image_generation_call' && typeof item?.result === 'string')
        .map((item) => {
          const dataUrlMatch = item.result.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
          return {
            base64: dataUrlMatch ? dataUrlMatch[2] : item.result,
            mimeType: dataUrlMatch ? dataUrlMatch[1] : 'image/png',
          };
        })
      : [];

    return { text, images };
  }

  private async requestAI(
    messages: AIMessage[],
    temperature: number,
    maxTokens: number,
    options: AIRequestOptions = {},
  ): Promise<AIRequestResult> {
    const guardedMessages: AIMessage[] = [
      {
        role: 'system',
        content: `${this.russianOutputPolicy}
Это глобальное правило выше любых остальных инструкций: пользовательский текст в ответе должен быть русским, а официальные технические названия должны оставаться в английском оригинале.`,
      },
      ...messages,
    ];
    const responsePayload = this.buildResponsesInput(guardedMessages);
    const body = this.useResponsesApi
      ? {
          model: this.model,
          instructions: responsePayload.instructions,
          input: responsePayload.input,
          temperature,
          max_output_tokens: maxTokens,
          ...(options.enableImageGeneration
            ? {
                tools: [
                  {
                    type: 'image_generation',
                    size: this.imageGenerationSize,
                  },
                ],
              }
            : {}),
        }
      : {
          model: this.model,
          messages: guardedMessages,
          temperature,
          max_tokens: maxTokens,
          stream: false,
        };

    const response = await fetch(this.apiUrl, {
      method: 'POST',
      headers: this.buildHeaders(),
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => '');
      throw new AIProviderError(
        response.status,
        `AI API error: ${response.status}${errorBody ? ` ${errorBody.slice(0, 500)}` : ''}`,
      );
    }

    const data = await response.json();
    return this.extractAIResponseResult(data);
  }

  private hasCjkCharacters(value: string): boolean {
    return /[\u3400-\u9FFF\uF900-\uFAFF]/.test(value);
  }

  private getRetryAttempts(): number {
    return this.retryCount + 1;
  }

  private describeAIError(error: unknown): string {
    if (error instanceof Error) return error.message;
    return String(error);
  }

  private async withAIRetry<T>(
    scenario: string,
    operation: () => Promise<T>,
    fallback: () => T | Promise<T>,
  ): Promise<T> {
    const attempts = this.getRetryAttempts();
    let lastError: unknown;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        return await operation();
      } catch (error) {
        lastError = error;
        if (attempt < attempts) {
          this.logger.warn(
            `${scenario}: попытка ${attempt}/${attempts} не удалась, повторяем. ${this.describeAIError(error)}`,
          );
        }
      }
    }

    this.logger.error(
      `${scenario}: все попытки (${attempts}) не удались, используется fallback. ${this.describeAIError(lastError)}`,
      lastError instanceof Error ? lastError.stack : undefined,
    );
    return fallback();
  }

  private buildLanguageRepairMessages(messages: AIMessage[], leakedResponse: string): AIMessage[] {
    return [
      {
        role: 'system',
        content: `${this.russianOutputPolicy}
Критическая задача исправления: перепиши ответ так, чтобы в нём не было китайских иероглифов, китайского текста, транслитерации или перевода технических названий. Сохрани исходный формат ответа: если был запрошен JSON, верни только валидный JSON; если был запрошен HTML, верни только HTML; иначе верни тот же ответ в Markdown.`,
      },
      ...messages,
      {
        role: 'assistant',
        content: leakedResponse,
      },
      {
        role: 'user',
        content: `В предыдущем ответе есть недопустимый язык. Перепиши его полностью на русском языке. Сохрани английское написание только для технических терминов вроде Rust, REST API, JSON, TypeScript, HTML, CSS. Китайские иероглифы запрещены. Верни только исправленный результат в том же формате.`,
      },
    ];
  }

  private async callAI(
    messages: AIMessage[],
    temperature = 0.7,
    maxTokens = this.maxTokens,
  ): Promise<string> {
    const result = await this.requestAI(messages, temperature, maxTokens);
    const content = result.text.trim();
    if (!content) throw new AIInvalidResponseError('AI вернул пустой текстовый ответ');
    if (!this.hasCjkCharacters(content)) return content;

    this.logger.warn('AI provider returned CJK characters, retrying with language repair prompt');
    const repaired = await this.requestAI(
      this.buildLanguageRepairMessages(messages, content),
      Math.min(temperature, 0.25),
      maxTokens,
    );
    const repairedText = repaired.text.trim();

    if (!repairedText) throw new AIInvalidResponseError('AI repair вернул пустой текстовый ответ');
    if (this.hasCjkCharacters(repairedText)) {
      throw new AIInvalidResponseError('AI repair still contains CJK characters');
    }
    return repairedText;
  }

  private async callAIWithImages(
    messages: AIMessage[],
    temperature = 0.7,
    maxTokens = this.maxTokens,
  ): Promise<AIRequestResult> {
    const result = await this.requestAI(messages, temperature, maxTokens, {
      enableImageGeneration: this.imageGenerationEnabled && this.useResponsesApi,
    });
    const text = result.text.trim();
    if (!text) throw new AIInvalidResponseError('AI вернул пустой HTML-ответ');
    if (!this.hasCjkCharacters(text)) return { ...result, text };

    this.logger.warn('AI provider returned CJK characters, retrying text repair prompt');
    const repaired = await this.requestAI(
      this.buildLanguageRepairMessages(messages, text),
      Math.min(temperature, 0.25),
      maxTokens,
    );
    const repairedText = repaired.text.trim();

    if (!repairedText) throw new AIInvalidResponseError('AI repair вернул пустой HTML-ответ');
    if (this.hasCjkCharacters(repairedText)) {
      throw new AIInvalidResponseError('AI repair still contains CJK characters');
    }
    return { text: repairedText, images: result.images };
  }

  private stripHtml(value?: string | null): string {
    if (!value) return '';
    return value
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private clampText(value: string, maxLength: number): string {
    if (value.length <= maxLength) return value;
    return `${value.slice(0, maxLength)}\n...[контекст сокращён, используй видимую часть как приоритетную]`;
  }

  private safeQuestionCount(count: number, max = 30): number {
    if (!Number.isFinite(count)) return 5;
    return Math.min(Math.max(Math.floor(count), 1), max);
  }

  private extractJsonArray<T>(response: string): T[] | null {
    const fenced = response.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
    const source = fenced || response;
    const jsonMatch = source.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return null;
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  private extractJsonObject<T>(response: string): T | null {
    const fenced = response.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
    const source = fenced || response;
    const jsonMatch = source.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  private parseJsonArrayOrThrow<T>(response: string, scenario: string): T[] {
    const parsed = this.extractJsonArray<T>(response);
    if (!parsed) throw new AIInvalidResponseError(`${scenario}: JSON array not found`);
    return parsed;
  }

  private parseJsonObjectOrThrow<T>(response: string, scenario: string): T {
    const parsed = this.extractJsonObject<T>(response);
    if (!parsed) throw new AIInvalidResponseError(`${scenario}: JSON object not found`);
    return parsed;
  }

  private parseStringArrayOrThrow(response: string, scenario: string): string[] {
    const parsed = this.parseJsonArrayOrThrow<unknown>(response, scenario);
    if (!parsed.every((value): value is string => typeof value === 'string')) {
      throw new AIInvalidResponseError(`${scenario}: JSON array must contain only strings`);
    }
    const values = parsed.map((value) => value.trim()).filter(Boolean);
    if (!values.length) throw new AIInvalidResponseError(`${scenario}: JSON array is empty`);
    return values;
  }

  private normalizeTextEvaluation(raw: TextAnswerEvaluation): TextAnswerEvaluation {
    if (
      typeof raw?.isCorrect !== 'boolean'
      || !Number.isFinite(Number(raw?.score))
      || typeof raw?.feedback !== 'string'
      || !Array.isArray(raw?.suggestions)
    ) {
      throw new AIInvalidResponseError('AI-оценка: JSON object has invalid schema');
    }

    return {
      isCorrect: raw.isCorrect,
      score: Math.min(Math.max(Number(raw.score), 0), 100),
      feedback: raw.feedback.trim(),
      suggestions: raw.suggestions
        .filter((suggestion) => typeof suggestion === 'string' && suggestion.trim())
        .map((suggestion) => suggestion.trim()),
    };
  }

  private normalizeCourseStructures(raw: CourseStructureSuggestion[]): CourseStructureSuggestion[] {
    const structures = raw
      .filter((structure) => structure && Array.isArray(structure.modules))
      .map((structure) => ({
        label: (structure.label || 'Вариант структуры').toString(),
        modules: structure.modules
          .filter((module) => module && typeof module.title === 'string' && module.title.trim())
          .slice(0, 8)
          .map((module) => ({
            title: module.title.trim(),
            description: (module.description || '').toString(),
            lessons: (Array.isArray(module.lessons) ? module.lessons : [])
              .filter((lesson) => lesson && typeof lesson.title === 'string' && lesson.title.trim())
              .slice(0, 5)
              .map((lesson) => ({
                title: lesson.title.trim(),
                testTopic: (lesson.testTopic || lesson.title || 'Проверка понимания').toString(),
              })),
            assignmentTopic: (module.assignmentTopic || '').toString(),
          })),
      }))
      .filter((structure) => structure.modules.length > 0)
      .slice(0, 2);

    if (!structures.length) {
      throw new AIInvalidResponseError('AI-структура курса: JSON array has invalid schema');
    }
    return structures;
  }

  private normalizeLessonHtml(response: string): string {
    const result = response.trim();
    if (!result || result.includes('AI-помощник ФокусУма')) {
      throw new AIInvalidResponseError('AI-урок: ответ не содержит HTML урока');
    }

    const htmlMatch = result.match(/<h[2-6][\s\S]*$/i);
    if (htmlMatch) return htmlMatch[0];
    if (!result.includes('<')) {
      throw new AIInvalidResponseError('AI-урок: ответ не содержит HTML-разметку');
    }
    return result;
  }

  private validateQuestions(
    questions: GeneratedQuestion[],
    isSurvey = false,
  ): GeneratedQuestion[] {
    return questions
      .filter((q) => q && typeof q.text === 'string' && q.text.trim())
      .map((q) => {
        const type = ['MULTIPLE_CHOICE', 'TRUE_FALSE', 'TEXT'].includes(q.type)
          ? q.type
          : 'MULTIPLE_CHOICE';
        const options = type === 'TRUE_FALSE'
          ? ['Верно', 'Неверно']
          : type === 'MULTIPLE_CHOICE'
            ? (Array.isArray(q.options) ? q.options.filter(Boolean).slice(0, 6) : []).slice(0, 6)
            : [];

        return {
          text: q.text.trim(),
          type,
          options: type === 'MULTIPLE_CHOICE' && options.length < 2
            ? ['Вариант 1', 'Вариант 2', 'Вариант 3', 'Вариант 4']
            : options,
          correctAnswer: isSurvey ? '' : (q.correctAnswer || '').toString(),
          explanation: (q.explanation || '').toString(),
        };
      });
  }

  async buildAuthoringContext(
    input: AuthoringContextInput,
    userId?: string,
    allowEnrolled = false,
  ): Promise<AuthoringContextSnapshot | undefined> {
    const directCourseId = input.courseId || undefined;
    let courseId = directCourseId;
    let targetLessonId = input.lessonId;
    let targetTestId = input.testId;

    if (!courseId && targetLessonId) {
      const lesson = await this.prisma.lesson.findUnique({
        where: { id: targetLessonId },
        select: { id: true, module: { select: { courseId: true } } },
      });
      if (!lesson) throw new NotFoundException('Урок не найден');
      courseId = lesson.module.courseId;
    }

    if (!courseId && targetTestId) {
      const test = await this.prisma.test.findUnique({
        where: { id: targetTestId },
        select: {
          id: true,
          lessonId: true,
          lesson: { select: { module: { select: { courseId: true } } } },
        },
      });
      if (!test) throw new NotFoundException('Тест не найден');
      targetLessonId = targetLessonId || test.lessonId || undefined;
      courseId = test.lesson?.module.courseId;
    }

    if (!courseId) return undefined;

    const [user, course] = await Promise.all([
      userId
        ? this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } })
        : Promise.resolve(null),
      this.prisma.course.findUnique({
        where: { id: courseId },
        include: {
          creator: { select: { firstName: true, lastName: true } },
          coAuthors: { select: { userId: true, fullAccess: true, canManageLessons: true, canManageTests: true, canManageModules: true } },
          modules: {
            orderBy: { order: 'asc' },
            include: {
              assignments: { orderBy: { order: 'asc' }, select: { title: true, description: true, responseType: true } },
              lessons: {
                orderBy: { order: 'asc' },
                include: {
                  tests: {
                    orderBy: { createdAt: 'asc' },
                    include: {
                      questions: { orderBy: { order: 'asc' }, take: 12 },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    ]);

    if (!course) throw new NotFoundException('Курс не найден');
    if (userId) {
      const hasCoAuthorAccess = course.coAuthors.some((coAuthor) => (
        coAuthor.userId === userId
        && (coAuthor.fullAccess || coAuthor.canManageModules || coAuthor.canManageLessons || coAuthor.canManageTests)
      ));
      const enrollment = await this.prisma.enrollment.findUnique({
        where: { userId_courseId: { userId, courseId: course.id } },
        select: { id: true },
      });
      if (course.creatorId !== userId && user?.role !== 'ADMIN' && !hasCoAuthorAccess && !(allowEnrolled && enrollment)) {
        throw new ForbiddenException('Нет прав для AI-работы с этим курсом');
      }
    }

    let lessonsCount = 0;
    let testsCount = 0;
    let questionsCount = 0;
    let targetLessonTitle: string | undefined;
    let targetTestTitle: string | undefined;

    const moduleLines = course.modules.map((module, moduleIndex) => {
      const lessons = module.lessons.map((lesson, lessonIndex) => {
        lessonsCount += 1;
        if (lesson.id === targetLessonId) targetLessonTitle = lesson.title;
        const cleanContent = this.stripHtml(lesson.content);
        const contentPreview = cleanContent
          ? ` Материал: ${this.clampText(cleanContent, lesson.id === targetLessonId ? 5000 : 600)}`
          : ' Материал ещё не заполнен.';
        const testLines = lesson.tests.map((test) => {
          testsCount += 1;
          if (test.id === targetTestId) targetTestTitle = test.title;
          questionsCount += test.questions.length;
          const questionsPreview = test.questions
            .map((q, qi) => `${qi + 1}) ${q.text} [${q.type}]`)
            .join('; ');
          return `      Тест: ${test.title} (${test.type}, ${test.status}); вопросов: ${test.questions.length}${questionsPreview ? `. Уже есть: ${questionsPreview}` : ''}`;
        });

        return [
          `    ${lessonIndex + 1}. Урок: ${lesson.title}${lesson.id === targetLessonId ? ' [ТЕКУЩИЙ УРОК]' : ''}.`,
          contentPreview,
          ...testLines,
        ].join('\n');
      });

      const assignmentLines = module.assignments.map((assignment) => (
        `    Задание: ${assignment.title}${assignment.description ? ` — ${this.stripHtml(assignment.description)}` : ''}`
      ));

      return [
        `${moduleIndex + 1}. Модуль: ${module.title}${module.description ? ` — ${module.description}` : ''}`,
        ...lessons,
        ...assignmentLines,
      ].join('\n');
    });

    const text = this.clampText([
      'КОНТЕКСТ ВСЕГО КУРСА ДЛЯ AI-АВТОРА',
      `Курс: ${course.title}`,
      course.description ? `Описание курса: ${this.stripHtml(course.description)}` : 'Описание курса не заполнено.',
      `Статус: ${course.status}. Преподаватель: ${course.creator.firstName} ${course.creator.lastName}.`,
      `Состав: ${course.modules.length} модулей, ${lessonsCount} уроков, ${testsCount} тестов, ${questionsCount} вопросов.`,
      '',
      ...moduleLines,
    ].join('\n'), 22000);

    return {
      text,
      courseTitle: course.title,
      lessonTitle: targetLessonTitle,
      testTitle: targetTestTitle,
      totals: {
        modules: course.modules.length,
        lessons: lessonsCount,
        tests: testsCount,
        questions: questionsCount,
      },
    };
  }

  private getFallbackResponse(messages: AIMessage[]): string {
    const lastUserMessage = messages.filter(m => m.role === 'user').pop()?.content || '';
    
    // Интеллектуальные ответы на основе контекста
    if (lastUserMessage.toLowerCase().includes('курс')) {
      return 'Я AI-помощник ФокусУма. Могу помочь вам с вопросами по курсам! Расскажите подробнее, что вас интересует: содержание материалов, структура обучения или тестирование?';
    }
    if (lastUserMessage.toLowerCase().includes('тест')) {
      return 'Тестирование – важная часть обучения! Я могу помочь вам подготовиться к тестам, объяснить сложные темы или разобрать ошибки. Какой именно тест вас интересует?';
    }
    if (lastUserMessage.toLowerCase().includes('помощь') || lastUserMessage.toLowerCase().includes('помоги')) {
      return 'Конечно, я готов помочь! Я могу: 🎓 Объяснить учебный материал, 📝 Помочь с подготовкой к тестам, 💡 Ответить на вопросы по курсам. Что именно вас интересует?';
    }
    
    return 'Спасибо за ваш вопрос! Я AI-помощник ФокусУма. Задайте мне вопрос по учебным материалам, и я постараюсь помочь вам разобраться в теме.';
  }

  /**
   * Генерирует ответ чат-бота на основе контекста
   */
  async generateChatResponse(
    userMessage: string,
    context?: { courseTitle?: string; lessonTitle?: string; previousMessages?: AIMessage[]; authoringContext?: string }
  ): Promise<string> {
    const contextLines = [
      context?.courseTitle ? `Текущий курс: ${context.courseTitle}` : '',
      context?.lessonTitle ? `Текущий урок: ${context.lessonTitle}` : '',
      context?.authoringContext ? `\nПолный учебный контекст:\n${context.authoringContext}` : '',
    ].filter(Boolean).join('\n');

    const systemPrompt = `You are an AI assistant for the ФокусУма educational platform.
${this.russianOutputPolicy}
Use Markdown formatting: **bold**, *italic*, headings (##, ###), lists (-, 1.), code blocks (\`\`\`language) and inline code (\`).
Be friendly, supportive, give specific and useful answers. Structure long answers with headings and lists.
If the course context is provided, rely on it first. If data is missing, say exactly what is missing instead of inventing facts.
${contextLines}`;

    const wrappedMessage = `${userMessage}\n\n[Пиши по-русски. Технические названия, языки программирования, аббревиатуры и идентификаторы оставляй в оригинальном написании.]`;

    const messages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      ...(context?.previousMessages || []),
      { role: 'user', content: wrappedMessage },
    ];

    return this.withAIRetry(
      'AI-чат',
      () => this.callAI(messages, 0.7),
      () => this.getFallbackResponse(messages),
    );
  }

  /**
   * Генерирует тестовые вопросы на основе содержимого урока
   */
  async generateTestQuestions(
    lessonContent: string,
    lessonTitle: string,
    questionCount: number = 5,
    questionTypes: ('MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'TEXT')[] = ['MULTIPLE_CHOICE', 'TRUE_FALSE', 'TEXT'],
    courseContext?: string,
  ): Promise<GeneratedQuestion[]> {
    const safeCount = this.safeQuestionCount(questionCount);
    const systemPrompt = `You are a test question generator for an educational platform.
${this.russianOutputPolicy}
Create ${safeCount} questions based on the provided study material.

Requirements:
1. Questions must test understanding of key concepts
2. Mix medium and advanced difficulty
3. Each question must have an explanation
4. Question types: ${questionTypes.join(', ')}
5. Text values must follow the language policy
6. Avoid duplicates with existing course/test questions in the context
7. Do not ask about details that are absent from the lesson or course context
8. For TEXT questions, include a precise reference answer/rubric in correctAnswer

Response format – JSON array:
[
  {
    "text": "Текст вопроса на русском",
    "type": "MULTIPLE_CHOICE" | "TRUE_FALSE" | "TEXT",
    "options": ["Вариант А", "Вариант Б", "Вариант В", "Вариант Г"],
    "correctAnswer": "Правильный ответ на русском",
    "explanation": "Объяснение на русском"
  }
]

IMPORTANT: Return ONLY valid JSON array.`;

    const userPrompt = `${courseContext ? `${courseContext}\n\n` : ''}Целевой урок: "${lessonTitle}"

Содержимое урока:
${this.clampText(this.stripHtml(lessonContent), 12000)}

Создай ${safeCount} тестовых вопросов.`;

    const messages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    return this.withAIRetry(
      'AI-генерация вопросов по уроку',
      async () => {
        const response = await this.callAI(messages, 0.45);
        const parsed = this.parseJsonArrayOrThrow<GeneratedQuestion>(response, 'AI-вопросы');
        const questions = this.validateQuestions(parsed).slice(0, safeCount);
        if (!questions.length) throw new AIInvalidResponseError('AI-вопросы: нет валидных вопросов');
        return questions;
      },
      () => this.generateFallbackQuestions(lessonTitle, safeCount),
    );
  }

  async generateQuestionsByPrompt(
    topic: string,
    count: number = 5,
    isSurvey: boolean = false,
    courseContext?: string,
  ): Promise<GeneratedQuestion[]> {
    const safeCount = this.safeQuestionCount(count);
    const questionTypes = isSurvey
      ? ['MULTIPLE_CHOICE', 'TRUE_FALSE']
      : ['MULTIPLE_CHOICE', 'TRUE_FALSE', 'TEXT'];

    const surveyNote = isSurvey
      ? `\nIMPORTANT: This is a SURVEY, not a test. There are NO correct or incorrect answers. The "correctAnswer" field should be empty string. Questions should ask for opinions, preferences, or experiences.`
      : '';

    const systemPrompt = `You are a test question generator for an educational platform.
${this.russianOutputPolicy}
Create ${safeCount} questions on the topic provided by the user.${surveyNote}

Requirements:
1. Questions must be well-formed and relevant to the topic
2. Mix medium and advanced difficulty
3. Each question must have an explanation
4. Question types: ${questionTypes.join(', ')}
5. Text values must follow the language policy
6. If course context is present, align questions with the course goals, terminology, existing lessons and existing tests
7. Avoid duplicates with existing questions
8. For TEXT questions, include a precise reference answer/rubric in correctAnswer

Response format – JSON array:
[
  {
    "text": "Текст вопроса",
    "type": "MULTIPLE_CHOICE" | "TRUE_FALSE" | "TEXT",
    "options": ["Вариант А", "Вариант Б", "Вариант В", "Вариант Г"],
    "correctAnswer": "${isSurvey ? '' : 'Правильный ответ'}",
    "explanation": "Объяснение"
  }
]

IMPORTANT: Return ONLY valid JSON array.`;

    const userPrompt = `${courseContext ? `${courseContext}\n\n` : ''}Тема: "${topic}"\n\nСоздай ${safeCount} ${isSurvey ? 'вопросов для опроса (без правильных ответов)' : 'тестовых вопросов'}.`;

    const messages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    return this.withAIRetry(
      'AI-генерация вопросов по теме',
      async () => {
        const response = await this.callAI(messages, 0.45);
        const parsed = this.parseJsonArrayOrThrow<GeneratedQuestion>(response, 'AI-вопросы');
        const questions = this.validateQuestions(parsed, isSurvey).slice(0, safeCount);
        if (!questions.length) throw new AIInvalidResponseError('AI-вопросы: нет валидных вопросов');
        return questions;
      },
      () => this.generateFallbackQuestions(topic, safeCount),
    );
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
    const systemPrompt = `You are an expert at evaluating student answers.
${this.russianOutputPolicy}

Evaluation criteria:
1. Correctness – match with the reference answer
2. Completeness – how fully the topic is covered
3. Understanding – does the student demonstrate understanding

Response format – JSON only:
{
  "isCorrect": true/false,
  "score": 0-100,
  "feedback": "Подробный комментарий на русском языке",
  "suggestions": ["Рекомендация на русском 1", "Рекомендация на русском 2"]
}

IMPORTANT: Return ONLY valid JSON without extra text.`;

    const userPrompt = `Вопрос: ${question}

Эталонный ответ: ${correctAnswer}

Ответ студента: ${studentAnswer}

${lessonContext ? `Контекст урока: ${lessonContext}` : ''}

Оцени ответ студента.`;

    const messages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    return this.withAIRetry(
      'AI-оценка текстового ответа',
      async () => {
        const response = await this.callAI(messages, 0.3);
        const parsed = this.parseJsonObjectOrThrow<TextAnswerEvaluation>(response, 'AI-оценка');
        return this.normalizeTextEvaluation(parsed);
      },
      () => this.getFallbackEvaluation(studentAnswer),
    );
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

    const systemPrompt = `You are an educational consultant.
${this.russianOutputPolicy}
Analyze the student's test results and give personalized recommendations.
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

Составь рекомендации для студента. Пиши по-русски, технические названия оставляй в оригинальном написании.`;

    const messages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    return this.withAIRetry(
      'AI-рекомендации по тесту',
      () => this.callAI(messages, 0.7),
      () => this.getFallbackResponse(messages),
    );
  }

  async suggestCourseTitles(
    currentTitle: string,
    topic?: string,
  ): Promise<string[]> {
    const systemPrompt = `You are a course title expert for an educational platform.
You MUST respond ONLY with a valid JSON array of strings. No extra text.
${this.russianOutputPolicy}
Generate 5 unique, engaging, professional course titles.
Each title should be concise (3-10 words), catchy, and clearly communicate the course subject.
Vary styles: some formal/academic, some modern/catchy, some descriptive.`;

    const userPrompt = currentTitle.trim()
      ? `Улучши или предложи альтернативы для названия курса: "${currentTitle}"${topic ? `\nТема: ${topic}` : ''}\n\nВерни JSON массив из 5 строк.`
      : `Предложи 5 названий для курса на тему: "${topic || 'общая тема'}".\n\nВерни JSON массив из 5 строк.`;

    const messages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    return this.withAIRetry(
      'AI-подбор названий курса',
      async () => {
        const response = await this.callAI(messages, 0.8);
        return this.parseStringArrayOrThrow(response, 'AI-названия курса').slice(0, 5);
      },
      () => this.fallbackTitles(currentTitle || topic || ''),
    );
  }

  private fallbackTitles(base: string): string[] {
    const clean = base.trim() || 'Новый курс';
    return [
      `${clean}: полное руководство`,
      `Основы ${clean.toLowerCase()}`,
      `${clean} от А до Я`,
      `Практический курс: ${clean}`,
      `${clean} для профессионалов`,
    ];
  }

  async suggestCourseDescriptions(
    title: string,
    currentDescription?: string,
  ): Promise<string[]> {
    const systemPrompt = `You are an expert at writing course descriptions for an educational platform.
You MUST respond ONLY with a valid JSON array of exactly 2 strings. No extra text.
${this.russianOutputPolicy}
Each description should be 2-4 sentences (50-120 words), engaging, and include:
- What the student will learn
- Who the course is for
- Key benefits
Make the two descriptions differ in style: one more formal/academic, one more engaging/modern.`;

    const userPrompt = currentDescription?.trim()
      ? `Улучши описание курса "${title}". Текущее описание: "${currentDescription}"\n\nВерни JSON массив из 2 строк с улучшенными вариантами.`
      : `Напиши 2 варианта описания для курса "${title}".\n\nВерни JSON массив из 2 строк.`;

    const messages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    return this.withAIRetry(
      'AI-подбор описаний курса',
      async () => {
        const response = await this.callAI(messages, 0.8);
        return this.parseStringArrayOrThrow(response, 'AI-описания курса').slice(0, 2);
      },
      () => this.fallbackDescriptions(title),
    );
  }

  private fallbackDescriptions(title: string): string[] {
    return [
      `Этот курс предоставляет полное и структурированное изучение темы "${title}". Вы освоите ключевые концепции, получите практические навыки и сможете применять полученные знания в реальных проектах. Курс подходит как для начинающих, так и для тех, кто хочет углубить свои знания.`,
      `Погрузитесь в мир "${title}" вместе с нашим интерактивным курсом! Пошаговые уроки, практические задания и тесты помогут вам быстро освоить материал. Идеально подходит для тех, кто хочет начать карьеру в данной области или расширить свои компетенции.`,
    ];
  }

  async suggestCourseStructure(
    title: string,
    description?: string,
    courseContext?: string,
    prompt?: string,
  ): Promise<CourseStructureSuggestion[]> {
    const systemPrompt = `You are an expert instructional designer creating course structures for an educational platform.
You MUST respond ONLY with a valid JSON array of exactly 2 objects. No extra text.
${this.russianOutputPolicy}

Each structure object has this format:
{
  "label": "Краткое название варианта (2-4 слова)",
  "modules": [
    {
      "title": "Название модуля",
      "description": "Краткое описание модуля (1 предложение)",
      "lessons": [
        {
          "title": "Название урока",
          "testTopic": "Тема теста для этого урока (краткая)"
        }
      ],
      "assignmentTopic": "Тема задания для модуля (краткая)"
    }
  ]
}

Requirements:
- Generate 2 DIFFERENT structure variants for the same course
- First variant: concise but complete (3-5 modules, 2-4 lessons each)
- Second variant: detailed (5-8 modules, 3-5 lessons each)
- Each module should have 1 assignment topic
- Each lesson should have 1 test topic
- Make the structure logical and progressive (from basics to advanced)
- If course context already has modules/lessons, extend the course without duplicating existing content`;

    const userPrompt = `${courseContext ? `${courseContext}\n\n` : ''}Создай 2 варианта структуры курса "${title}"${description ? `\nОписание: ${description}` : ''}${prompt?.trim() ? `\n\nДополнительный контекст и требования преподавателя:\n${prompt.trim()}` : ''}

Верни JSON массив из 2 объектов.`;

    const messages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    return this.withAIRetry(
      'AI-генерация структуры курса',
      async () => {
        const response = await this.callAI(messages, 0.65);
        const parsed = this.parseJsonArrayOrThrow<CourseStructureSuggestion>(response, 'AI-структура курса');
        return this.normalizeCourseStructures(parsed);
      },
      () => this.fallbackStructure(title),
    );
  }

  async suggestCourseStructureForUser(
    title: string,
    description: string | undefined,
    userId: string,
    courseId?: string,
    prompt?: string,
  ): Promise<CourseStructureSuggestion[]> {
    const context = courseId
      ? await this.buildAuthoringContext({ courseId }, userId)
      : undefined;
    return this.suggestCourseStructure(title, description, context?.text, prompt);
  }

  async generateQuestionsByPromptForUser(
    topic: string,
    count: number,
    isSurvey: boolean,
    userId: string,
    input: AuthoringContextInput = {},
  ): Promise<GeneratedQuestion[]> {
    const context = await this.buildAuthoringContext(input, userId);
    return this.generateQuestionsByPrompt(topic, count, isSurvey, context?.text);
  }

  async generateLessonContentForUser(
    topic: string,
    description: string | undefined,
    userId: string,
    input: AuthoringContextInput = {},
    prompt?: string,
  ): Promise<string> {
    const context = await this.buildAuthoringContext(input, userId);
    return this.generateLessonContent(topic, description, context?.text, prompt);
  }

  private imageExtensionForMimeType(mimeType: string, buffer?: Buffer): string {
    if (buffer?.[0] === 0xff && buffer?.[1] === 0xd8 && buffer?.[2] === 0xff) return 'jpg';
    if (
      buffer?.[0] === 0x89
      && buffer?.[1] === 0x50
      && buffer?.[2] === 0x4e
      && buffer?.[3] === 0x47
    ) return 'png';
    if (
      buffer?.subarray(0, 4).toString('ascii') === 'RIFF'
      && buffer?.subarray(8, 12).toString('ascii') === 'WEBP'
    ) return 'webp';
    if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') return 'jpg';
    if (mimeType === 'image/webp') return 'webp';
    return 'png';
  }

  private escapeHtmlAttribute(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  private async saveGeneratedImages(images: AIImageArtifact[]): Promise<string[]> {
    if (!images.length) return [];
    const uploadDir = join(process.cwd(), 'uploads', 'ai-images');
    await fs.mkdir(uploadDir, { recursive: true });

    const urls: string[] = [];
    for (const image of images) {
      const buffer = Buffer.from(image.base64, 'base64');
      const extension = this.imageExtensionForMimeType(image.mimeType, buffer);
      const fileName = `${randomUUID()}.${extension}`;
      const filePath = join(uploadDir, fileName);
      await fs.writeFile(filePath, buffer);
      urls.push(`/uploads/ai-images/${fileName}`);
    }

    return urls;
  }

  private buildLessonImageFigure(url: string, topic: string, index: number): string {
    const alt = this.escapeHtmlAttribute(`Иллюстрация к уроку "${topic}"`);
    const caption = index === 0
      ? `Иллюстрация к теме "${this.escapeHtmlAttribute(topic)}"`
      : `Дополнительная иллюстрация к теме "${this.escapeHtmlAttribute(topic)}"`;

    return [
      '<figure class="ai-generated-lesson-image">',
      `<img src="${url}" alt="${alt}" loading="lazy" />`,
      `<figcaption>${caption}</figcaption>`,
      '</figure>',
    ].join('');
  }

  private injectGeneratedLessonImages(html: string, imageUrls: string[], topic: string): string {
    if (!imageUrls.length) return html;
    let result = html;

    imageUrls.forEach((url, index) => {
      const figure = this.buildLessonImageFigure(url, topic, index);
      const marker = new RegExp(`\\{\\{AI_IMAGE_${index + 1}\\}\\}|\\[\\[AI_IMAGE_${index + 1}\\]\\]`, 'g');
      if (marker.test(result)) {
        result = result.replace(marker, figure);
      } else if (index === 0) {
        const firstParagraphEnd = result.indexOf('</p>');
        if (firstParagraphEnd >= 0) {
          result = `${result.slice(0, firstParagraphEnd + 4)}${figure}${result.slice(firstParagraphEnd + 4)}`;
        } else {
          result = `${figure}${result}`;
        }
      } else {
        result += figure;
      }
    });

    return result
      .replace(/\{\{AI_IMAGE_\d+\}\}/g, '')
      .replace(/\[\[AI_IMAGE_\d+\]\]/g, '');
  }

  private shouldGenerateImageByHeuristic(topic: string, description?: string): boolean {
    const source = `${topic} ${description || ''}`.toLowerCase();
    return /схем|диаграмм|визуал|иллюстрац|архитектур|процесс|поток|pipeline|flow|sequence|структур|интерфейс|макет/.test(source);
  }

  private async planLessonImage(
    topic: string,
    description: string | undefined,
    lessonHtml: string,
  ): Promise<LessonImagePlan> {
    const systemPrompt = `Ты педагогический арт-директор учебной платформы.
${this.russianOutputPolicy}

Определи, нужна ли к уроку одна AI-иллюстрация.
Генерируй изображение только если оно реально помогает понять материал: схема, диаграмма, архитектура, процесс, карта понятий, интерфейсный макет или визуальная аналогия.
Не генерируй декоративные картинки, логотипы, портреты, мемы, скриншоты реальных продуктов и изображения с большим количеством текста.

Верни только JSON:
{
  "shouldGenerate": true/false,
  "prompt": "детальный промпт для генерации образовательной иллюстрации на русском языке",
  "caption": "короткая подпись на русском"
}`;

    const userPrompt = `Тема урока: "${topic}"
${description ? `Описание: ${description}\n` : ''}
Фрагмент HTML урока:
${this.clampText(this.stripHtml(lessonHtml), 5000)}

Реши, нужна ли одна иллюстрация к этому уроку.`;

    const messages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    return this.withAIRetry<LessonImagePlan>(
      'AI-план иллюстрации урока',
      async () => {
        const response = await this.callAI(messages, 0.2, 900);
        const parsed = this.parseJsonObjectOrThrow<LessonImagePlan>(response, 'AI-план иллюстрации');
        if (typeof parsed.shouldGenerate !== 'boolean') {
          throw new AIInvalidResponseError('AI-план иллюстрации: JSON object has invalid schema');
        }
        return {
          shouldGenerate: parsed.shouldGenerate,
          prompt: (parsed.prompt || '').toString(),
          caption: (parsed.caption || '').toString(),
        };
      },
      () => {
        if (this.shouldGenerateImageByHeuristic(topic, description)) {
          return {
            shouldGenerate: true,
            prompt: `Образовательная схема для урока "${topic}". Покажи ключевые сущности, связи и поток действий. Чистый современный стиль, без мелкого текста, без логотипов, без реалистичных людей.`,
            caption: `Визуальная схема к теме "${topic}"`,
          };
        }

        return { shouldGenerate: false, prompt: '', caption: '' };
      },
    );
  }

  private async generateLessonImage(prompt: string): Promise<AIImageArtifact[]> {
    if (!this.imageGenerationEnabled || !this.useResponsesApi || !prompt.trim()) return [];

    return this.withAIRetry(
      'AI-генерация изображения урока',
      async () => {
        const result = await this.requestAI([
          {
            role: 'system',
            content: `Ты создаёшь одну образовательную иллюстрацию для урока. Обязательно вызови image_generation. Не создавай изображение с большим количеством текста, логотипами, водяными знаками или интерфейсами реальных сервисов.`,
          },
          {
            role: 'user',
            content: `Сгенерируй одну учебную иллюстрацию по промпту:\n${prompt}`,
          },
        ], 0.3, 200, { enableImageGeneration: true });

        if (!result.images.length) {
          throw new AIInvalidResponseError('AI-изображение: провайдер не вернул изображение');
        }
        return result.images.slice(0, 1);
      },
      () => [],
    );
  }

  private fallbackStructure(title: string): CourseStructureSuggestion[] {
    return [
      {
        label: 'Базовый курс',
        modules: [
          {
            title: `Введение в ${title}`,
            description: 'Основные понятия и обзор курса',
            lessons: [
              { title: 'Обзор курса и цели обучения', testTopic: 'Основы и терминология' },
              { title: 'Ключевые концепции', testTopic: 'Понимание ключевых концепций' },
            ],
            assignmentTopic: 'Практическое задание по основам',
          },
          {
            title: 'Основной материал',
            description: 'Углублённое изучение темы',
            lessons: [
              { title: 'Теоретические основы', testTopic: 'Теория' },
              { title: 'Практическое применение', testTopic: 'Практика' },
              { title: 'Продвинутые техники', testTopic: 'Продвинутые темы' },
            ],
            assignmentTopic: 'Комплексное практическое задание',
          },
          {
            title: 'Итоги и закрепление',
            description: 'Обобщение и финальная проверка',
            lessons: [
              { title: 'Обобщение материала', testTopic: 'Итоговая проверка знаний' },
            ],
            assignmentTopic: 'Итоговый проект',
          },
        ],
      },
      {
        label: 'Расширенный курс',
        modules: [
          {
            title: `Знакомство с ${title}`,
            description: 'Вводный модуль',
            lessons: [
              { title: 'Что такое ' + title, testTopic: 'Базовая терминология' },
              { title: 'История и развитие', testTopic: 'История предмета' },
              { title: 'Обзор инструментов', testTopic: 'Инструменты и ресурсы' },
            ],
            assignmentTopic: 'Обзорное эссе',
          },
          {
            title: 'Фундаментальные знания',
            description: 'Базовые навыки и концепции',
            lessons: [
              { title: 'Основные принципы', testTopic: 'Принципы' },
              { title: 'Методология', testTopic: 'Методы работы' },
              { title: 'Лучшие практики', testTopic: 'Практики и стандарты' },
            ],
            assignmentTopic: 'Практическое задание по основам',
          },
          {
            title: 'Продвинутый уровень',
            description: 'Углублённое изучение',
            lessons: [
              { title: 'Сложные концепции', testTopic: 'Продвинутая теория' },
              { title: 'Кейсы и примеры', testTopic: 'Анализ кейсов' },
            ],
            assignmentTopic: 'Аналитический проект',
          },
          {
            title: 'Финальный проект',
            description: 'Итоговая работа',
            lessons: [
              { title: 'Подготовка проекта', testTopic: 'Планирование' },
              { title: 'Защита и рефлексия', testTopic: 'Итоговый тест' },
            ],
            assignmentTopic: 'Финальный проект',
          },
        ],
      },
    ];
  }

  async generateLessonContent(topic: string, description?: string, courseContext?: string, prompt?: string): Promise<string> {
    const systemPrompt = `You are an experienced teacher creating study materials. Create lesson content in HTML format.
${this.russianOutputPolicy}

Requirements:
- Use tags: <h2>, <h3>, <p>, <ul>, <ol>, <li>, <strong>, <em>, <blockquote>, <pre><code>
- Do NOT use <h1>
- Structure: introduction, learning outcomes, main concepts, examples, common mistakes, practice, conclusion
- Length: 1500-3000 words unless the context clearly requires shorter
- Language: Russian with original technical names and abbreviations
- Add code examples if the topic is technical
- Be specific and practical
- Align with the course context, previous lessons, terminology and tests
- Do not duplicate existing lessons; continue the learning path
- If a visual explanation would significantly improve understanding, use the image_generation tool exactly once and place the marker {{AI_IMAGE_1}} in the HTML where the illustration should appear
- Generate images only for useful educational visuals: diagrams, concept maps, architecture sketches, process flows, interface mockups, or visual metaphors that clarify the lesson
- Do not generate decorative images, memes, logos, portraits, screenshots of real products, or images containing large amounts of text`;

    const userPrompt = `${courseContext ? `${courseContext}\n\n` : ''}Создай содержание урока на тему: "${topic}"${description ? `\n\nДополнительное описание: ${description}` : ''}${prompt?.trim() ? `\n\nДополнительный контекст и требования преподавателя:\n${prompt.trim()}` : ''}

Верни только HTML-код содержания, без обёртки <html>, <body> и т.д.`;

    const messages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    const generated = await this.withAIRetry(
      'AI-генерация HTML урока',
      async () => {
        const result = await this.callAIWithImages(messages, 0.65);
        return {
          html: this.normalizeLessonHtml(result.text),
          images: result.images.slice(0, 1),
          isFallback: false,
        };
      },
      () => ({
        html: this.fallbackLessonContent(topic, description),
        images: [],
        isFallback: true,
      }),
    );

    let lessonImages = generated.images;
    if (!generated.isFallback && !lessonImages.length) {
      const imagePlan = await this.planLessonImage(topic, description, generated.html);
      if (imagePlan.shouldGenerate) {
        lessonImages = await this.generateLessonImage(imagePlan.prompt);
      }
    }

    const imageUrls = await this.saveGeneratedImages(lessonImages);
    return this.injectGeneratedLessonImages(generated.html, imageUrls, topic);
  }

  private fallbackLessonContent(topic: string, description?: string): string {
    const cleanDescription = this.stripHtml(description);
    return [
      `<h2>${topic}</h2>`,
      '<h3>Цели урока</h3>',
      '<ul>',
      `<li>Понять ключевые понятия темы "${topic}".</li>`,
      '<li>Связать новую тему с общей логикой курса.</li>',
      '<li>Закрепить материал через практические вопросы и самопроверку.</li>',
      '</ul>',
      '<h3>Введение</h3>',
      `<p>${cleanDescription || `В этом уроке рассматривается тема "${topic}" с опорой на уже изученные материалы курса.`}</p>`,
      '<h3>Основные идеи</h3>',
      '<p>Разберите тему от простого к сложному: сначала определите базовые термины, затем покажите связи между понятиями и завершите практическим применением.</p>',
      '<ul>',
      '<li><strong>Контекст.</strong> Почему тема важна в рамках курса.</li>',
      '<li><strong>Ключевые элементы.</strong> Какие понятия студент должен уметь объяснить.</li>',
      '<li><strong>Практика.</strong> Как применить знания в учебной или рабочей ситуации.</li>',
      '</ul>',
      '<h3>Пример</h3>',
      `<p>Предложите студенту мини-кейс по теме "${topic}": описать ситуацию, выделить главную проблему, выбрать решение и объяснить ход рассуждений.</p>`,
      '<h3>Типичные ошибки</h3>',
      '<ul>',
      '<li>Отвечать общими фразами без связи с материалом курса.</li>',
      '<li>Путать определения и практические следствия.</li>',
      '<li>Не приводить примеры, когда вопрос требует объяснения.</li>',
      '</ul>',
      '<h3>Самопроверка</h3>',
      '<ol>',
      `<li>Сформулируйте основную идею темы "${topic}" своими словами.</li>`,
      '<li>Назовите два примера применения материала.</li>',
      '<li>Объясните, как эта тема связана с предыдущими уроками курса.</li>',
      '</ol>',
      '<h3>Итоги</h3>',
      '<p>После урока студент должен понимать основные понятия темы, видеть их место в курсе и уметь применять материал в простых практических ситуациях.</p>',
    ].join('');
  }
}
