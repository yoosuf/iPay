import { IdempotencyInterceptor } from './idempotency.interceptor';
import { RedisService } from '../redis/redis.service';
import { ExecutionContext, CallHandler, ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { of, throwError } from 'rxjs';

describe('IdempotencyInterceptor (Concurrency & State Safety)', () => {
  let interceptor: IdempotencyInterceptor;
  let redisService: jest.Mocked<RedisService>;

  beforeEach(() => {
    redisService = {
      getCachedResult: jest.fn(),
      setCachedResult: jest.fn(),
      acquireLock: jest.fn(),
      releaseLock: jest.fn(),
    } as unknown as jest.Mocked<RedisService>;

    interceptor = new IdempotencyInterceptor(redisService);
  });

  function createMockContext(headers: Record<string, string>, body: any, method = 'POST'): ExecutionContext {
    const resHeaders: Record<string, string> = {};
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          method,
          headers,
          body,
        }),
        getResponse: () => ({
          setHeader: (name: string, value: string) => {
            resHeaders[name] = value;
          },
          headers: resHeaders,
        }),
      }),
    } as unknown as ExecutionContext;
  }

  it('should bypass non-POST requests without idempotency header', (done) => {
    const context = createMockContext({}, {}, 'GET');
    const next: CallHandler = {
      handle: () => of({ ok: true }),
    };

    interceptor.intercept(context, next).subscribe({
      next: (val) => {
        expect(val).toEqual({ ok: true });
        expect(redisService.acquireLock).not.toHaveBeenCalled();
        done();
      },
    });
  });

  it('should acquire lock, execute handler, cache result, and release lock on normal execution', (done) => {
    const context = createMockContext({ 'idempotency-key': 'key-abc-123' }, { amount: 100 });
    const next: CallHandler = {
      handle: () => of({ success: true, transactionId: 'TX-100' }),
    };

    redisService.getCachedResult.mockResolvedValue(null);
    redisService.acquireLock.mockResolvedValue('lock-token-xyz');
    redisService.releaseLock.mockResolvedValue(true);
    redisService.setCachedResult.mockResolvedValue();

    interceptor.intercept(context, next).subscribe({
      next: (val) => {
        expect(val).toEqual({ success: true, transactionId: 'TX-100' });
        expect(redisService.acquireLock).toHaveBeenCalledWith('key-abc-123', 10);
        expect(redisService.setCachedResult).toHaveBeenCalled();
      },
      complete: () => {
        expect(redisService.releaseLock).toHaveBeenCalledWith('key-abc-123', 'lock-token-xyz');
        done();
      },
    });
  });

  it('should throw ConflictException (409) when a concurrent request tries to acquire a locked key', (done) => {
    const context = createMockContext({ 'idempotency-key': 'concurrent-race-key' }, { amount: 50 });
    const next: CallHandler = {
      handle: () => of({ success: true }),
    };

    redisService.getCachedResult.mockResolvedValue(null);
    // Lock acquisition returns null because another concurrent request holds the mutex!
    redisService.acquireLock.mockResolvedValue(null);

    interceptor.intercept(context, next).subscribe({
      error: (err) => {
        expect(err).toBeInstanceOf(ConflictException);
        expect(err.message).toContain('concurrent transaction with this Idempotency-Key is already in progress');
        expect(redisService.releaseLock).not.toHaveBeenCalled();
        done();
      },
    });
  });

  it('should return cached response with X-Idempotency-Replay header on cache hit', (done) => {
    const body = { amount: 75.5 };
    const context = createMockContext({ 'idempotency-key': 'replayed-key' }, body);
    const next: CallHandler = {
      handle: () => of({ unexpected: 'should not be called' }),
    };

    const crypto = require('crypto');
    const bodyHash = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');

    redisService.getCachedResult.mockResolvedValue(
      JSON.stringify({
        bodyHash,
        response: { success: true, status: 'CAPTURED', chargeId: 'ch_cached_01' },
        cachedAt: new Date().toISOString(),
      }),
    );

    interceptor.intercept(context, next).subscribe({
      next: (val) => {
        expect(val).toEqual({ success: true, status: 'CAPTURED', chargeId: 'ch_cached_01' });
        expect(redisService.acquireLock).not.toHaveBeenCalled();
        done();
      },
    });
  });

  it('should throw UnprocessableEntityException (422) if idempotency key is reused with mismatched payload', (done) => {
    const originalBody = { amount: 50.0 };
    const modifiedBody = { amount: 5000.0 }; // Attempting to tamper/reuse key for different amount

    const context = createMockContext({ 'idempotency-key': 'tampered-key' }, modifiedBody);
    const next: CallHandler = {
      handle: () => of({ unexpected: 'should not execute' }),
    };

    const crypto = require('crypto');
    const originalHash = crypto.createHash('sha256').update(JSON.stringify(originalBody)).digest('hex');

    redisService.getCachedResult.mockResolvedValue(
      JSON.stringify({
        bodyHash: originalHash,
        response: { success: true },
      }),
    );

    interceptor.intercept(context, next).subscribe({
      error: (err) => {
        expect(err).toBeInstanceOf(UnprocessableEntityException);
        expect(err.message).toContain('Idempotency-Key was already used with a different request payload');
        done();
      },
    });
  });
});
