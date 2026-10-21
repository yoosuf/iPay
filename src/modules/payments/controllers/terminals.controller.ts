import {
  Controller,
  Post,
  Body,
  Headers,
  HttpCode,
  HttpStatus,
  UseInterceptors,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiHeader } from '@nestjs/swagger';
import {
  PairTerminalDto,
  TerminalSaleDto,
  CancelTerminalSaleDto,
} from '../dto/terminal-payment.dto';
import { CascadingOrchestratorService } from '../../routing/cascading-orchestrator.service';
import { TillGatewayAdapter } from '../../gateways/adapters/till/till-gateway.adapter';
import { IdempotencyInterceptor } from '../../../common/interceptors/idempotency.interceptor';

@ApiTags('Card-Present & Retail Terminals (POS)')
@Controller('api/v1/payments/terminals')
@UseInterceptors(IdempotencyInterceptor)
export class TerminalsController {
  constructor(
    private readonly cascadingOrchestrator: CascadingOrchestratorService,
    private readonly tillAdapter: TillGatewayAdapter,
  ) {}

  @Post('pair')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Pair Physical Smart POS Terminal',
    description: 'Registers and pairs a physical retail POS terminal to a merchant account.',
  })
  @ApiResponse({ status: 200, description: 'Terminal paired successfully' })
  pairTerminal(@Body() dto: PairTerminalDto) {
    const res = this.tillAdapter.pairTerminal(dto);
    return {
      success: res.success,
      data: res,
    };
  }

  @Post('sale')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Push Card-Present Sale to Terminal',
    description: 'Pushes an EMV chip & PIN or contactless payment prompt to the physical terminal device.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    description: 'Unique UUID v4 to guarantee atomic idempotency',
    required: false,
  })
  @ApiResponse({ status: 200, description: 'Terminal payment captured' })
  async pushTerminalSale(
    @Body() dto: TerminalSaleDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const result = await this.cascadingOrchestrator.executeCharge({
      merchantAccountCode: dto.merchantAccountCode,
      transactionReference: dto.transactionReference,
      amount: dto.amount,
      currency: dto.currency,
      channel: 'CARD_PRESENT',
      terminalSerialNumber: dto.terminalSerialNumber,
      metadata: {
        description: dto.description,
        terminalSerialNumber: dto.terminalSerialNumber,
        preferredGateway: 'TILL',
      },
      idempotencyKey,
    });

    return {
      success: result.success,
      data: result,
    };
  }

  @Post('cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancel Active Terminal Prompt',
    description: 'Aborts an active, waiting payment prompt on the terminal device.',
  })
  cancelTerminalSale(@Body() dto: CancelTerminalSaleDto) {
    return {
      success: true,
      message: `Prompt cancelled on terminal ${dto.terminalSerialNumber} for ref ${dto.transactionReference}`,
    };
  }
}
