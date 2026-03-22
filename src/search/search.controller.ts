import { Controller, Get, Query, UseGuards, Request } from '@nestjs/common';
import { SearchService } from './search.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  @UseGuards(JwtAuthGuard)
  async search(@Query('q') q: string, @Request() req: any) {
    if (!q || q.trim().length < 2) {
      return { results: [], total: 0 };
    }
    return this.searchService.search(q, req.user.userId, req.user.role);
  }
}
