import { Controller, Get, Res, Header } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Response } from 'express';
import { MetricsService } from './metrics.service';

@ApiTags('Observability & Prometheus Metrics')
@Controller('metrics')
export class MetricsController {
  constructor(private readonly metricsService: MetricsService) {}

  @Get()
  @ApiOperation({
    summary: 'Prometheus Metrics Exposition Endpoint',
    description: 'Returns real-time payment engine telemetry in standard Prometheus text-based format for Grafana dashboards.',
  })
  @ApiResponse({ status: 200, description: 'Prometheus metrics exported successfully' })
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  getMetrics(@Res() res: Response) {
    const exposition = this.metricsService.getPrometheusMetrics();
    return res.send(exposition);
  }
}
