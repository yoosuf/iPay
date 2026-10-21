import { Module, Global } from '@nestjs/common';
import { RedisService } from './redis/redis.service';
import { IdempotencyInterceptor } from './interceptors/idempotency.interceptor';

@Global()
@Module({
  providers: [RedisService, IdempotencyInterceptor],
  exports: [RedisService, IdempotencyInterceptor],
})
export class CommonModule {}
