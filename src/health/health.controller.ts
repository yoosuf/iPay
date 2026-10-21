import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';

@ApiTags('Health & Probes')
@Controller('health')
export class HealthController {
  @Get('live')
  @ApiOperation({ summary: 'Liveness Probe' })
  getLive() {
    return {
      status: 'ok',
      service: 'hs_payment_engine',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness Probe' })
  getReady() {
    return {
      status: 'ready',
      service: 'hs_payment_engine',
      system: {
        memory: process.memoryUsage(),
      },
      timestamp: new Date().toISOString(),
    };
  }
}
