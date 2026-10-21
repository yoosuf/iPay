import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Response } from 'express';
import { DataSource } from 'typeorm';
import { RedisService } from '../common/redis/redis.service';

@ApiTags('Health & Probes')
@Controller('health')
export class HealthController {
  constructor(
    private readonly dataSource: DataSource,
    private readonly redis: RedisService,
  ) {}

  @Get('live')
  @ApiOperation({ summary: 'Liveness Probe (Kubernetes / Process Up)' })
  getLive() {
    return {
      status: 'ok',
      service: 'hs_payment_engine',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness Probe (DB + Redis Connection Check)' })
  @ApiResponse({ status: 200, description: 'Service ready to accept payment traffic' })
  @ApiResponse({ status: 503, description: 'Postgres or Redis is down' })
  async getReady(@Res() res: Response) {
    const isDbConnected = this.dataSource.isInitialized;
    const isRedisConnected = await this.redis.ping();

    const isReady = isDbConnected && isRedisConnected;
    const status = isReady ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE;

    return res.status(status).json({
      status: isReady ? 'ready' : 'degraded',
      service: 'hs_payment_engine',
      checks: {
        database: isDbConnected,
        redis: isRedisConnected,
      },
      system: {
        memory: process.memoryUsage(),
      },
      timestamp: new Date().toISOString(),
    });
  }
}
