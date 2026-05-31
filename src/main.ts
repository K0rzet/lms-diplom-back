import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import {
  BadRequestException,
  ValidationError,
  ValidationPipe,
} from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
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

function collectValidationMessages(errors: ValidationError[]): string[] {
  const messages: string[] = [];

  const collect = (error: ValidationError) => {
    if (error.constraints) {
      messages.push(...Object.values(error.constraints));
    }

    error.children?.forEach(collect);
  };

  errors.forEach(collect);

  return messages.length > 0
    ? Array.from(new Set(messages))
    : ['Проверьте корректность заполнения формы'];
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.disable('x-powered-by');

  app.use((req, _res, next) => {
    if (req.url.startsWith('/api/') && !req.url.startsWith('/api/docs')) {
      req.url = req.url.slice('/api'.length);
    }
    next();
  });

  const securityHeaders = helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'blob:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'", ...TRUSTED_ORIGINS],
        frameAncestors: ["'self'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
  });

  app.use((req, res, next) => {
    if (req.path.startsWith('/api/docs')) {
      return next();
    }
    return securityHeaders(req, res, next);
  });

  app.use((_req, res, next) => {
    const setHeader = res.setHeader.bind(res);
    res.setHeader = ((
      name: string,
      value: number | string | readonly string[],
    ) => {
      if (name.toLowerCase() === 'set-cookie') {
        return res;
      }
      return setHeader(name, value);
    }) as typeof res.setHeader;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'geolocation=(), microphone=(), camera=()',
    );
    next();
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) =>
        new BadRequestException(collectValidationMessages(errors)),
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

  const swaggerConfig = new DocumentBuilder()
    .setTitle('ФокусУма REST API')
    .setDescription(
      'Документация REST-интерфейса образовательной платформы ФокусУма',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, swaggerDocument, {
    swaggerOptions: {
      persistAuthorization: true,
      tagsSorter: 'alpha',
      operationsSorter: 'alpha',
    },
  });

  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}
bootstrap();
