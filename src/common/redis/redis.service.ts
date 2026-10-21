import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client!: Redis;

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    const host = this.config.get<string>('REDIS_HOST', 'localhost');
    const port = this.config.get<number>('REDIS_PORT', 6379);
    const password = this.config.get<string>('REDIS_PASSWORD', 'redis_secret_password');

    this.client = new Redis({
      host,
      port,
      password: password || undefined,
      maxRetriesPerRequest: 3,
      retryStrategy: (times) => Math.min(times * 100, 3000),
    });

    this.client.on('connect', () => {
      this.logger.log(`⚡ Connected to Redis at ${host}:${port}`);
    });

    this.client.on('error', (err) => {
      this.logger.error(`Redis connection error: ${err.message}`);
    });
  }

  onModuleDestroy() {
    if (this.client) {
      this.client.disconnect();
    }
  }

  getClient(): Redis {
    return this.client;
  }

  async ping(): Promise<boolean> {
    try {
      const res = await this.client.ping();
      return res === 'PONG';
    } catch {
      return false;
    }
  }

  /**
   * Distributed Lock (Redlock mutex)
   * Acquires an atomic lock using SET key val NX EX ttlSeconds
   */
  async acquireLock(lockKey: string, ttlSeconds: number = 10): Promise<string | null> {
    const token = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    const result = await this.client.set(`lock:${lockKey}`, token, 'EX', ttlSeconds, 'NX');
    return result === 'OK' ? token : null;
  }

  /**
   * Safely releases a distributed lock using Lua script to guarantee only the lock owner deletes it
   */
  async releaseLock(lockKey: string, token: string): Promise<boolean> {
    const luaScript = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("del", KEYS[1])
      else
        return 0
      end
    `;
    const res = await this.client.eval(luaScript, 1, `lock:${lockKey}`, token);
    return res === 1;
  }

  async getCachedResult(key: string): Promise<string | null> {
    const redisKey = key.startsWith('idemp:') ? key : `idemp:${key}`;
    return this.client.get(redisKey);
  }

  async setCachedResult(key: string, data: string, ttlSeconds: number = 86400): Promise<void> {
    const redisKey = key.startsWith('idemp:') ? key : `idemp:${key}`;
    await this.client.set(redisKey, data, 'EX', ttlSeconds);
  }
}
