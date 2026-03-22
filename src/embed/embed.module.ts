import { Module, MiddlewareConsumer, RequestMethod } from '@nestjs/common';
import { EmbedService } from './embed.service';
import { EmbedController } from './embed.controller';
import { EmbedSecurityMiddleware } from './embed-security.middleware';

@Module({
  providers: [EmbedService],
  controllers: [EmbedController],
  exports: [EmbedService],
})
export class EmbedModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(EmbedSecurityMiddleware)
      .forRoutes(
        { path: 'embed/catalog', method: RequestMethod.GET },
        { path: 'embed/course/:id', method: RequestMethod.GET },
        { path: 'embed/lesson/:id', method: RequestMethod.GET },
        { path: 'embed/test/:id', method: RequestMethod.GET },
        { path: 'embed/test/:id/start', method: RequestMethod.GET },
        { path: 'embed/test/:id/submit', method: RequestMethod.GET },
        { path: 'embed/public/*', method: RequestMethod.GET },
      );
  }
}
