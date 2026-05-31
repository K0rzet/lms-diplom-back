import { UserRole } from '@prisma/client';
import { SearchService } from './search.service';
import { createMockPrisma, PrismaMock } from '../test-utils/mock-prisma';

describe('SearchService', () => {
  let prisma: PrismaMock;
  let service: SearchService;

  beforeEach(() => {
    prisma = createMockPrisma();
    service = new SearchService(prisma as any);
  });

  it('returns an empty result for too-short queries', async () => {
    await expect(service.search('a', 'user-1', UserRole.STUDENT)).resolves.toEqual({ results: [], total: 0 });
  });

  it('combines raw SQL search results and removes duplicate records', async () => {
    prisma.$queryRawUnsafe
      .mockResolvedValueOnce([
        { id: 'course-1', title: 'React', description: '<p>React hooks</p>', rank: '0.8' },
        { id: 'course-1', title: 'React', description: '<p>Duplicate</p>', rank: '0.7' },
      ])
      .mockResolvedValueOnce([
        { id: 'lesson-1', title: 'Hooks', content: '<p>useState basics</p>', module_title: 'React', course_title: 'Frontend', rank: '0.6' },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);

    const result = await service.search('React', 'user-1', UserRole.STUDENT);

    expect(result.total).toBe(2);
    expect(result.results.map((r) => `${r.type}:${r.id}`)).toEqual(['course:course-1', 'lesson:lesson-1']);
    expect(result.results[0].snippet).not.toContain('<p>');
  });
});
