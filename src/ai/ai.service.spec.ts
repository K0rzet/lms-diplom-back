import { ConfigService } from '@nestjs/config';
import { AIService } from './ai.service';
import { createMockPrisma } from '../test-utils/mock-prisma';

describe('AIService', () => {
  const config = (overrides: Record<string, string> = {}) => ({
    get: jest.fn((key: string) => ({
      AI_PROVIDER: 'openai',
      AI_API_URL: 'https://ai.example.test/v1/responses',
      AI_API_KEY: 'test-key',
      AI_MODEL: 'gpt-test',
      AI_ENDPOINT_MODE: 'responses',
      ...overrides,
    })[key]),
  }) as unknown as ConfigService;

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('parses AI title suggestions from JSON responses', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ output_text: '["React базовый","React практический","React PRO"]' }),
    }) as any;
    const service = new AIService(config(), createMockPrisma() as any);

    await expect(service.suggestCourseTitles('React')).resolves.toEqual([
      'React базовый',
      'React практический',
      'React PRO',
    ]);
  });

  it('falls back to deterministic titles when AI returns malformed JSON', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ output_text: 'not json' }),
    }) as any;
    const service = new AIService(config(), createMockPrisma() as any);

    const titles = await service.suggestCourseTitles('TypeScript');

    expect(titles).toContain('TypeScript: полное руководство');
    expect(titles).toHaveLength(5);
  });

  it('retries malformed JSON responses before using the parsed result', async () => {
    global.fetch = jest.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ output_text: 'not json' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ output_text: '["TypeScript основы","TypeScript практика"]' }),
      }) as any;
    const service = new AIService(config({ AI_RETRY_COUNT: '3' }), createMockPrisma() as any);

    await expect(service.suggestCourseTitles('TypeScript')).resolves.toEqual([
      'TypeScript основы',
      'TypeScript практика',
    ]);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('uses the configured retry count before falling back on provider errors', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('network down')) as any;
    const service = new AIService(config({ AI_RETRY_COUNT: '2' }), createMockPrisma() as any);

    const titles = await service.suggestCourseTitles('TypeScript');

    expect(global.fetch).toHaveBeenCalledTimes(3);
    expect(titles).toContain('TypeScript: полное руководство');
    expect(titles).toHaveLength(5);
  });
});
