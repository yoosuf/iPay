import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  ConflictException,
  UnprocessableEntityException,
  Logger,
} from '@nestjs/common';
import { Observable, from } from 'rxjs';
import { switchMap, tap, finalize } from 'rxjs/operators';
import { Request, Response } from 'express';
import { RedisService } from '../redis/redis.service';
import * as crypto from 'crypto';

interface StoredIdempotencyRecord {
  bodyHash: string;
  response: unknown;
  cachedAt: string;
}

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
    const cacheKey = `idemp:${idempotencyKey}`;

    return from(this.redis.getCachedResult(cacheKey)).pipe(
      switchMap((cachedData) => {
        if (cachedData) {
          try {
            const parsed = JSON.parse(cachedData) as StoredIdempotencyRecord;
            // Detect idempotency key reuse with mismatched payload
            if (parsed.bodyHash && parsed.bodyHash !== bodyHash) {
              throw new UnprocessableEntityException(
                'Idempotency-Key was already used with a different request payload. Reusing an idempotency key with different parameters is forbidden.',
              );
            }

            this.logger.log(`🔁 [Idempotency HIT] Replaying cached response for key: ${idempotencyKey}`);
            res.setHeader('X-Idempotency-Replay', 'true');
            const responseData = parsed.response !== undefined ? parsed.response : parsed;
            return from(Promise.resolve(responseData));
          } catch (parseErr) {
            if (parseErr instanceof UnprocessableEntityException) {
              throw parseErr;
            }
            this.logger.warn(`Failed to parse cached idempotency record: ${(parseErr as Error).message}`);
          }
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
                    const record: StoredIdempotencyRecord = {
                      bodyHash,
                      response: responseBody,
                      cachedAt: new Date().toISOString(),
                    };
                    // Cache the result for 24 hours
                    await this.redis.setCachedResult(cacheKey, JSON.stringify(record), 86400);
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
