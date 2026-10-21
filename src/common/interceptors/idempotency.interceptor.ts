import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { Observable, from } from 'rxjs';
import { switchMap, tap, finalize } from 'rxjs/operators';
import { Request, Response } from 'express';
import { RedisService } from '../redis/redis.service';
import * as crypto from 'crypto';

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly logger = new Logger(IdempotencyInterceptor.name);

  constructor(private readonly redis: RedisService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const idempotencyKey = req.headers['idempotency-key'] as string | undefined;

    // Only apply to state-changing methods (POST, PUT, PATCH) when header is provided
    if (!idempotencyKey || req.method !== 'POST') {
      return next.handle();
    }

    const bodyHash = crypto.createHash('sha256').update(JSON.stringify(req.body || {})).digest('hex');
    const cacheKey = `idemp:${idempotencyKey}:${bodyHash}`;

    return from(this.redis.getCachedResult(cacheKey)).pipe(
      switchMap((cachedData) => {
        if (cachedData) {
          this.logger.log(`🔁 [Idempotency HIT] Replaying cached response for key: ${idempotencyKey}`);
          res.setHeader('X-Idempotency-Replay', 'true');
          const parsed = JSON.parse(cachedData);
          return from(Promise.resolve(parsed));
        }

        // Acquire distributed lock to prevent concurrent double-charge
        return from(this.redis.acquireLock(idempotencyKey, 10)).pipe(
          switchMap((lockToken) => {
            if (!lockToken) {
              throw new ConflictException(
                'A concurrent transaction with this Idempotency-Key is already in progress. Please retry in a few seconds.',
              );
            }

            return next.handle().pipe(
              tap({
                next: async (responseBody) => {
                  try {
                    // Cache the result for 24 hours
                    await this.redis.setCachedResult(cacheKey, JSON.stringify(responseBody), 86400);
                  } catch (e) {
                    this.logger.error(`Failed to cache idempotency result: ${(e as Error).message}`);
                  }
                },
              }),
              finalize(async () => {
                // Mutex lock guaranteed release on success, failure, or error
                await this.redis.releaseLock(idempotencyKey, lockToken);
              }),
            );
          }),
        );
      }),
    );
  }
}
