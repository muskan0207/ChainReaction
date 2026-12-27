import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { assertValidBackendEnv } from './common/env-validation';
import { StructuredLoggerService } from './common/structured-logger.service';

async function bootstrap() {
  assertValidBackendEnv();
  const logger = new StructuredLoggerService();
  const app = await NestFactory.create(AppModule, { logger });

  const isProd = process.env.NODE_ENV === 'production';
  const apiPrefix = process.env.API_PREFIX || 'api/v1';
  app.setGlobalPrefix(apiPrefix);

  // Security middleware & safe payload size limits (protects against oversized imports)
  app.use(
    helmet({
      crossOriginEmbedderPolicy: false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  const allowedOrigins = (
    process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:5173'
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => Boolean(origin) && origin !== '*');

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void
    ) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    })
  );

  // Swagger / OpenAPI documentation (disabled in production unless explicitly enabled)
  const swaggerEnabled = !isProd || process.env.SWAGGER_ENABLED === 'true';
  if (swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('ChainReaction API')
      .setDescription(
        'Visual Dependency Intelligence & Cascading Failure Simulation Platform REST API (NestJS + PostgreSQL + Prisma + BullMQ + Socket.IO).'
      )
      .setVersion('1.0.0')
      .addBearerAuth()
      .addCookieAuth('cr_refresh_token')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = Number(process.env.PORT || 4000);
  await app.listen(port, '0.0.0.0');
  logger.log(
    `ChainReaction NestJS API running on http://0.0.0.0:${port}/${apiPrefix} (Swagger: /api/docs)`,
    'Bootstrap'
  );
}

bootstrap().catch((err) => {
  process.stderr.write(`Fatal backend bootstrap failure: ${String(err)}\n`);
  process.exit(1);
});
