import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { Logger } from 'nestjs-pino';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { GlobalHttpExceptionFilter } from './common/filters/http-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    rawBody: true, // Enables raw buffer on req.rawBody for cryptographic HMAC webhook verification
    bufferLogs: true,
  });

  // Use Pino logger with PCI-DSS sensitive data redaction
  const logger = app.get(Logger);
  app.useLogger(logger);

  // Enable graceful shutdown for Kubernetes SIGTERM / SIGINT
  app.enableShutdownHooks();

  // Production CORS configuration
  app.enableCors({
    origin: process.env.CORS_ALLOWED_ORIGINS?.split(',') || '*',
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });

  // Global RFC 7807 Problem Details Exception Filter
  app.useGlobalFilters(new GlobalHttpExceptionFilter());

  // Global Validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false,
      transform: true,
    }),
  );

  // OpenAPI / Swagger Documentation
  const config = new DocumentBuilder()
    .setTitle('HS Payment Services API')
    .setDescription(
      'Universal, High-Conversion Payment Orchestration & Smart Routing Microservice (hs_payment_engine)',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .addApiKey({ type: 'apiKey', name: 'X-API-Key', in: 'header' }, 'X-API-Key')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  const port = process.env.PORT || 3000;
  const server = await app.listen(port);

  // High-concurrency socket optimization: keepAliveTimeout must exceed upstream ALB / Nginx 60s idle timeout
  if (server && 'keepAliveTimeout' in server) {
    (server as any).keepAliveTimeout = 65000;
    (server as any).headersTimeout = 66000;
  }

  logger.log(`🚀 HS Payment Services running on: http://localhost:${port}`);
  logger.log(`📚 Interactive Swagger API Docs available at: http://localhost:${port}/docs`);
}

bootstrap();
