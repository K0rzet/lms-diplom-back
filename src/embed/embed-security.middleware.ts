import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { EmbedService } from './embed.service';

@Injectable()
export class EmbedSecurityMiddleware implements NestMiddleware {
  constructor(private readonly embedService: EmbedService) {}

  async use(req: Request, res: Response, next: NextFunction) {
    const origin = req.headers.origin || req.headers.referer;

    const activeDomains = await this.embedService.getAllActiveDomains();
    const frameAncestors = activeDomains.length > 0
      ? `frame-ancestors 'self' ${activeDomains.map((d) => `*.${d} ${d}`).join(' ')}`
      : "frame-ancestors 'self'";

    res.setHeader('Content-Security-Policy', frameAncestors);

    if (origin && (await this.embedService.isOriginAllowed(origin))) {
      res.removeHeader('X-Frame-Options');
    } else {
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    next();
  }
}
