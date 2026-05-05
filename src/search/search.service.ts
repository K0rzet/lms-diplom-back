import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UserRole } from '@prisma/client';

const CYR_TO_LAT: Record<string, string> = {
  'а':'a','б':'b','в':'v','г':'g','д':'d','е':'e','ё':'yo','ж':'zh',
  'з':'z','и':'i','й':'y','к':'k','л':'l','м':'m','н':'n','о':'o',
  'п':'p','р':'r','с':'s','т':'t','у':'u','ф':'f','х':'kh','ц':'ts',
  'ч':'ch','ш':'sh','щ':'shch','ъ':'','ы':'y','ь':'','э':'e','ю':'yu','я':'ya',
};

const LAT_TO_CYR: Record<string, string> = {
  'shch':'щ','zh':'ж','ch':'ч','sh':'ш','ts':'ц','yu':'ю','ya':'я',
  'yo':'ё','kh':'х',
  'a':'а','b':'б','v':'в','g':'г','d':'д','e':'е','z':'з','i':'и',
  'y':'й','k':'к','l':'л','m':'м','n':'н','o':'о','p':'п','r':'р',
  's':'с','t':'т','u':'у','f':'ф','h':'х','c':'ц','w':'в','x':'кс',
  'j':'дж','q':'к',
};

// QWERTY → ЙЦУКЕН и обратно (неправильная раскладка)
const QWERTY = "qwertyuiop[]asdfghjkl;'zxcvbnm,.";
const JCUKEN = "йцукенгшщзхъфывапролджэячсмитьбю";

export interface SearchResult {
  id: string;
  type: 'course' | 'module' | 'lesson' | 'test';
  title: string;
  snippet: string;
  breadcrumb: string;
  url: string;
  rank: number;
}

@Injectable()
export class SearchService {
  constructor(private prisma: PrismaService) {}

  private cyrToLat(text: string): string {
    let result = '';
    for (const ch of text.toLowerCase()) {
      result += CYR_TO_LAT[ch] ?? ch;
    }
    return result;
  }

  private latToCyr(text: string): string {
    let result = '';
    const lower = text.toLowerCase();
    let i = 0;
    while (i < lower.length) {
      let matched = false;
      for (const len of [4, 3, 2]) {
        const chunk = lower.slice(i, i + len);
        if (LAT_TO_CYR[chunk]) {
          result += LAT_TO_CYR[chunk];
          i += len;
          matched = true;
          break;
        }
      }
      if (!matched) {
        result += LAT_TO_CYR[lower[i]] ?? lower[i];
        i++;
      }
    }
    return result;
  }

  private switchLayout(text: string): string {
    let result = '';
    for (const ch of text.toLowerCase()) {
      const qi = QWERTY.indexOf(ch);
      const ji = JCUKEN.indexOf(ch);
      if (qi >= 0) {
        result += JCUKEN[qi];
      } else if (ji >= 0) {
        result += QWERTY[ji];
      } else {
        result += ch;
      }
    }
    return result;
  }

  private generateVariants(query: string): string[] {
    const base = query.trim().toLowerCase();
    const variants = new Set<string>([base]);
    const isCyrillic = /[а-яё]/i.test(base);
    const isLatin = /[a-z]/i.test(base);

    if (isCyrillic) {
      variants.add(this.cyrToLat(base));
      variants.add(this.switchLayout(base));
    }
    if (isLatin) {
      variants.add(this.latToCyr(base));
      variants.add(this.switchLayout(base));
    }

    return [...variants].filter((v) => v.length >= 2);
  }

  private buildSnippet(text: string | null, query: string, maxLen = 160): string {
    if (!text) return '';
    const clean = text
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&[a-z]+;/gi, '')
      .replace(/[#*_`~>\[\]()!|]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const lower = clean.toLowerCase();
    const qLower = query.toLowerCase();
    const idx = lower.indexOf(qLower);
    if (idx === -1) return clean.slice(0, maxLen) + (clean.length > maxLen ? '...' : '');
    const start = Math.max(0, idx - 60);
    const end = Math.min(clean.length, idx + qLower.length + 100);
    let snippet = (start > 0 ? '...' : '') + clean.slice(start, end) + (end < clean.length ? '...' : '');
    return snippet;
  }

  async search(query: string, userId: string, role: UserRole): Promise<{ results: SearchResult[]; total: number }> {
    const trimmed = query.trim();
    if (trimmed.length < 2) return { results: [], total: 0 };

    const variants = this.generateVariants(trimmed);
    const allResults: SearchResult[] = [];

    const ilike = variants.map((v) => `%${v}%`);

    // Используем raw SQL для PostgreSQL Full-Text Search с русским словарём
    // Строим tsquery из всех вариантов через OR
    const tsQueries = variants.map((v) =>
      v.split(/\s+/).filter(Boolean).map((w) => `${w}:*`).join(' & '),
    );

    // ─── Courses ───
    try {
      const courses: any[] = await this.prisma.$queryRawUnsafe(`
        SELECT c.id, c.title, c.description, c.status,
          GREATEST(
            ${tsQueries.map((_, i) => `coalesce(ts_rank(
              to_tsvector('russian', coalesce(c.title,'') || ' ' || coalesce(c.description,'')),
              to_tsquery('russian', $${i + 1})
            ), 0)`).join(', ')}
          ) as rank
        FROM courses c
        WHERE c.status = 'PUBLISHED'
          AND (
            ${tsQueries.map((_, i) => `to_tsvector('russian', coalesce(c.title,'') || ' ' || coalesce(c.description,'')) @@ to_tsquery('russian', $${i + 1})`).join(' OR ')}
            ${ilike.map((_, i) => `OR c.title ILIKE $${tsQueries.length + i + 1} OR c.description ILIKE $${tsQueries.length + i + 1}`).join(' ')}
          )
        ORDER BY rank DESC
        LIMIT 8
      `, ...tsQueries, ...ilike);

      for (const c of courses) {
        allResults.push({
          id: c.id,
          type: 'course',
          title: c.title,
          snippet: this.buildSnippet(c.description, trimmed),
          breadcrumb: 'Курс',
          url: `/courses/${c.id}`,
          rank: parseFloat(c.rank) || 0.01,
        });
      }
    } catch { /* FTS не сработал – fallback ниже */ }

    // ─── Lessons (по содержимому и названию) ───
    try {
      const lessons: any[] = await this.prisma.$queryRawUnsafe(`
        SELECT l.id, l.title, l.content,
          m.title as module_title, c.title as course_title, c.id as course_id,
          GREATEST(
            ${tsQueries.map((_, i) => `coalesce(ts_rank(
              to_tsvector('russian', coalesce(l.title,'') || ' ' || coalesce(l.content,'')),
              to_tsquery('russian', $${i + 1})
            ), 0)`).join(', ')}
          ) as rank
        FROM lessons l
        JOIN modules m ON l."moduleId" = m.id
        JOIN courses c ON m."courseId" = c.id
        WHERE c.status = 'PUBLISHED'
          AND (
            ${tsQueries.map((_, i) => `to_tsvector('russian', coalesce(l.title,'') || ' ' || coalesce(l.content,'')) @@ to_tsquery('russian', $${i + 1})`).join(' OR ')}
            ${ilike.map((_, i) => `OR l.title ILIKE $${tsQueries.length + i + 1} OR l.content ILIKE $${tsQueries.length + i + 1}`).join(' ')}
          )
        ORDER BY rank DESC
        LIMIT 10
      `, ...tsQueries, ...ilike);

      for (const l of lessons) {
        allResults.push({
          id: l.id,
          type: 'lesson',
          title: l.title,
          snippet: this.buildSnippet(l.content, trimmed),
          breadcrumb: `${l.course_title} → ${l.module_title}`,
          url: `/lessons/${l.id}`,
          rank: parseFloat(l.rank) || 0.01,
        });
      }
    } catch {}

    // ─── Tests ───
    try {
      const tests: any[] = await this.prisma.$queryRawUnsafe(`
        SELECT t.id, t.title, t.description,
          l.title as lesson_title, c.title as course_title, c.id as course_id
        FROM tests t
        JOIN lessons l ON t."lessonId" = l.id
        JOIN modules m ON l."moduleId" = m.id
        JOIN courses c ON m."courseId" = c.id
        WHERE c.status = 'PUBLISHED' AND t.status = 'PUBLISHED'
          AND (
            ${ilike.map((_, i) => `${i > 0 ? 'OR ' : ''}t.title ILIKE $${i + 1} OR t.description ILIKE $${i + 1}`).join(' ')}
          )
        LIMIT 6
      `, ...ilike);

      for (const t of tests) {
        allResults.push({
          id: t.id,
          type: 'test',
          title: t.title,
          snippet: this.buildSnippet(t.description, trimmed),
          breadcrumb: `${t.course_title} → ${t.lesson_title}`,
          url: `/tests/${t.id}/take`,
          rank: 0.005,
        });
      }
    } catch {}

    // ─── Modules ───
    try {
      const modules: any[] = await this.prisma.$queryRawUnsafe(`
        SELECT m.id, m.title, m.description,
          c.title as course_title, c.id as course_id
        FROM modules m
        JOIN courses c ON m."courseId" = c.id
        WHERE c.status = 'PUBLISHED'
          AND (
            ${ilike.map((_, i) => `${i > 0 ? 'OR ' : ''}m.title ILIKE $${i + 1} OR m.description ILIKE $${i + 1}`).join(' ')}
          )
        LIMIT 5
      `, ...ilike);

      for (const m of modules) {
        allResults.push({
          id: m.id,
          type: 'module',
          title: m.title,
          snippet: this.buildSnippet(m.description, trimmed),
          breadcrumb: m.course_title,
          url: `/courses/${m.course_id}`,
          rank: 0.003,
        });
      }
    } catch {}

    // Сортировка по релевантности
    allResults.sort((a, b) => b.rank - a.rank);

    // Дедупликация по id+type
    const seen = new Set<string>();
    const unique = allResults.filter((r) => {
      const key = `${r.type}:${r.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    return { results: unique.slice(0, 20), total: unique.length };
  }
}
