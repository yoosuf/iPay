import { Test, TestingModule } from '@nestjs/testing';
import { MetricsController } from './metrics.controller';
import { MetricsService } from './metrics.service';
import { Response } from 'express';

describe('MetricsController', () => {
  let controller: MetricsController;
  let metricsService: MetricsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [MetricsController],
      providers: [MetricsService],
    }).compile();

    controller = module.get<MetricsController>(MetricsController);
    metricsService = module.get<MetricsService>(MetricsService);
  });

  it('should export Prometheus metrics text format', () => {
    const mockRes = {
      send: jest.fn().mockImplementation((val) => val),
    } as unknown as Response;

    controller.getMetrics(mockRes);
    expect(mockRes.send).toHaveBeenCalledWith(expect.stringContaining('# HELP hs_payment_transactions_total'));
  });
});
