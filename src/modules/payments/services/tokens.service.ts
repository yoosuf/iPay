import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { StoredPaymentMethodEntity } from '../../../database/entities/stored-payment-method.entity';
import { PaymentGatewayFactory } from '../../gateways/factory/payment-gateway.factory';
import { CascadingOrchestratorService } from '../../routing/cascading-orchestrator.service';
import {
  RegisterTokenDto,
  ChargeTokenDto,
  StoredPaymentMethodResponseDto,
} from '../dto/tokenization.dto';
import { PaymentMethodTokenizedDomainEvent } from '../domain/events/payment-domain-events';

@Injectable()
export class TokensService {
  private readonly logger = new Logger(TokensService.name);

  constructor(
    @InjectRepository(StoredPaymentMethodEntity)
    private readonly tokenRepo: Repository<StoredPaymentMethodEntity>,
    private readonly gatewayFactory: PaymentGatewayFactory,
    private readonly cascadingOrchestrator: CascadingOrchestratorService,
    @Optional() private readonly eventEmitter?: EventEmitter2,
  ) {}

  async registerPaymentMethod(dto: RegisterTokenDto): Promise<StoredPaymentMethodResponseDto> {
    const rawPan = dto.cardDetails.cardNumber?.replace(/\D/g, '') || '';
    const last4 = dto.cardDetails.last4 || (rawPan.length >= 4 ? rawPan.slice(-4) : '4242');
    const brand = rawPan.startsWith('4') ? 'VISA' : rawPan.startsWith('5') ? 'MASTERCARD' : 'VISA';
    const maskedPan = `**** **** **** ${last4}`;

    // Tokenize using primary acquirer adapter (e.g. Stripe or Mock)
    const preferredGateway = 'STRIPE';
    const adapter = this.gatewayFactory.getAdapter(preferredGateway);

    let gatewayToken = `tok_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    if (adapter.tokenize) {
      try {
        const tokenRes = await adapter.tokenize({
          amount: 0,
          currency: 'USD',
          transactionReference: `TOK-REG-${Date.now()}`,
          cardDetails: dto.cardDetails,
        });
        if (tokenRes.gatewayTransactionId) {
          gatewayToken = tokenRes.gatewayTransactionId;
        }
      } catch (err) {
        this.logger.warn(`Acquirer tokenization fallback: ${(err as Error).message}`);
      }
    }

    // If new method is default, uncheck previous defaults for this customer
    if (dto.isDefault) {
      await this.tokenRepo.update(
        { customerReference: dto.customerReference, isDefault: true },
        { isDefault: false },
      );
    }

    const entity = this.tokenRepo.create({
      tenantId: '00000000-0000-0000-0000-000000000001',
      merchantAccountId: '00000000-0000-0000-0000-000000000002',
      customerReference: dto.customerReference,
      gatewayToken,
      gatewayCode: preferredGateway,
      cardBrand: brand,
      maskedPan,
      expMonth: dto.cardDetails.expMonth || '12',
      expYear: dto.cardDetails.expYear || '2028',
      isDefault: dto.isDefault ?? false,
      metadata: dto.metadata || {},
    });

    const saved = await this.tokenRepo.save(entity);
    this.logger.log(`💳 [Tokenization] Stored payment token for ${dto.customerReference}: [${maskedPan}] via ${preferredGateway}`);

    if (this.eventEmitter) {
      this.eventEmitter.emit(
        PaymentMethodTokenizedDomainEvent.EVENT_NAME,
        new PaymentMethodTokenizedDomainEvent(
          saved.id,
          saved.tenantId,
          saved.merchantAccountId,
          saved.customerReference,
          saved.gatewayCode,
          saved.cardBrand,
          saved.maskedPan,
        ),
      );
    }

    return this.toResponse(saved);
  }

  async chargeToken(dto: ChargeTokenDto, idempotencyKey?: string) {
    const stored = await this.tokenRepo.findOne({
      where: { id: dto.tokenId },
    });

    if (!stored) {
      throw new NotFoundException(`Stored payment method '${dto.tokenId}' not found`);
    }

    this.logger.log(`⚡ [Token Charge] Charging stored token [${stored.id}] for ${dto.transactionReference}`);

    return this.cascadingOrchestrator.executeCharge({
      merchantAccountCode: dto.merchantAccountCode,
      transactionReference: dto.transactionReference,
      amount: dto.amount,
      currency: dto.currency,
      channel: 'TOKEN_PAY',
      paymentToken: stored.gatewayToken,
      customerEmail: dto.customerEmail,
      customerReference: stored.customerReference,
      metadata: {
        ...dto.metadata,
        tokenId: stored.id,
        maskedPan: stored.maskedPan,
        cardBrand: stored.cardBrand,
      },
      idempotencyKey,
    });
  }

  async listCustomerPaymentMethods(customerReference: string): Promise<StoredPaymentMethodResponseDto[]> {
    const list = await this.tokenRepo.find({
      where: { customerReference },
      order: { isDefault: 'DESC', createdAt: 'DESC' },
    });
    return list.map((item) => this.toResponse(item));
  }

  async revokePaymentMethod(id: string): Promise<void> {
    const stored = await this.tokenRepo.findOne({ where: { id } });
    if (!stored) {
      throw new NotFoundException(`Payment method '${id}' not found`);
    }

    await this.tokenRepo.delete(id);
    this.logger.log(`🗑️ [Tokenization] Revoked stored payment method ${id}`);
  }

  private toResponse(entity: StoredPaymentMethodEntity): StoredPaymentMethodResponseDto {
    return {
      id: entity.id,
      customerReference: entity.customerReference,
      gatewayToken: entity.gatewayToken,
      gatewayCode: entity.gatewayCode,
      cardBrand: entity.cardBrand,
      maskedPan: entity.maskedPan,
      expMonth: entity.expMonth,
      expYear: entity.expYear,
      isDefault: entity.isDefault,
      createdAt: entity.createdAt,
    };
  }
}
