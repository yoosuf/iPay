import { Controller, Post, Get, Param, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { IsObject, IsNotEmpty } from 'class-validator';
import { DisputesService, IngestDisputeDto } from '../disputes.service';

export class EvidenceSubmissionDto {
  @IsObject()
  @IsNotEmpty()
  evidence!: Record<string, unknown>;
}

@ApiTags('Disputes & Fraud Prevention')
@Controller('api/v1/disputes')
export class DisputesController {
  constructor(private readonly disputesService: DisputesService) {}

  @Post('alerts')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Ingest Pre-Chargeback Alert (Ethoca / Verifi)',
    description: 'Ingests real-time pre-chargeback alerts from Ethoca/Verifi to deflect chargebacks before bank arbitration fees.',
  })
  async ingestAlert(@Body() dto: IngestDisputeDto) {
    const dispute = await this.disputesService.ingestDisputeAlert(dto);
    return {
      success: true,
      data: dispute,
    };
  }

  @Post(':id/evidence')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Submit Representment Evidence',
    description: 'Submits compelling evidence (receipts, IP logs, 3DS liability shift token) to dispute arbitration.',
  })
  async submitEvidence(
    @Param('id') id: string,
    @Body() dto: EvidenceSubmissionDto,
  ) {
    const dispute = await this.disputesService.submitEvidence(id, dto.evidence);
    return {
      success: true,
      data: dispute,
    };
  }

  @Get(':ref')
  @ApiOperation({ summary: 'Get Dispute by Reference' })
  async getDispute(@Param('ref') ref: string) {
    const dispute = await this.disputesService.getDisputeByRef(ref);
    return {
      success: true,
      data: dispute,
    };
  }
}
