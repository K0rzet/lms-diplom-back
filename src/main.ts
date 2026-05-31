import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { EmbedService } from './embed/embed.service';
import { join } from 'path';

const TRUSTED_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:3000',
  'http://localhost:4173',
  'tauri://localhost',
  'https://tauri.localhost',
];

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.use((_req, res, next) => {
    const setHeader = res.setHeader.bind(res);
    res.setHeader = ((name: string, value: number | string | readonly string[]) => {
      if (name.toLowerCase() === 'set-cookie') {
        return res;
      }
      return setHeader(name, value);
    }) as typeof res.setHeader;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    next();
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const embedService = app.get(EmbedService);

  app.enableCors({
    origin: async (origin: string | undefined, callback) => {
      if (!origin) {
        return callback(null, true);
      }

      if (TRUSTED_ORIGINS.includes(origin)) {
        return callback(null, true);
      }

      if (origin.includes('tauri') || origin.includes('10.0.2.2')) {
        return callback(null, true);
      }

      try {
        const allowed = await embedService.isOriginAllowed(origin);
        if (allowed) {
          return callback(null, true);
        }
      } catch {
        // DB error - deny by default
      }

      callback(null, false);
    },
    credentials: false,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    exposedHeaders: ['X-Total-Count'],
    maxAge: 600,
  });

  app.useStaticAssets(join(__dirname, '..', 'uploads'), {
    index: false,
    prefix: '/uploads',
  });

  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}
bootstrap();
