import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChargesController } from './controllers/charges.controller';
import { WalletsController } from './controllers/wallets.controller';
import { TerminalsController } from './controllers/terminals.controller';
import { CheckoutSessionsController } from './controllers/checkout-sessions.controller';
import { TokensController } from './controllers/tokens.controller';
import { RefundsController } from './controllers/refunds.controller';
import { WalletsService } from './services/wallets.service';
import { CheckoutSessionsService } from './services/checkout-sessions.service';
import { TokensService } from './services/tokens.service';
import { RefundsService } from './services/refunds.service';
import { RoutingModule } from '../routing/routing.module';
import { GatewaysModule } from '../gateways/gateways.module';
import { PaymentTransactionEntity } from '../../database/entities/payment-transaction.entity';
import { CascadeAttemptEntity } from '../../database/entities/cascade-attempt.entity';
import { StoredPaymentMethodEntity } from '../../database/entities/stored-payment-method.entity';
import { RefundTransactionEntity } from '../../database/entities/refund-transaction.entity';
import { PAYMENT_TRANSACTION_REPOSITORY } from './domain/ports/payment-transaction-repository.port';
import { TypeOrmPaymentTransactionRepository } from './infrastructure/typeorm-payment-transaction.repository';
import { STORED_PAYMENT_METHOD_REPOSITORY } from './domain/ports/stored-payment-method-repository.port';
import { TypeormStoredPaymentMethodRepository } from './infrastructure/typeorm-stored-payment-method.repository';

@Module({
  imports: [
    RoutingModule,
    GatewaysModule,
    TypeOrmModule.forFeature([
      PaymentTransactionEntity,
      CascadeAttemptEntity,
      StoredPaymentMethodEntity,
      RefundTransactionEntity,
    ]),
  ],
  controllers: [
    ChargesController,
    WalletsController,
    TerminalsController,
    CheckoutSessionsController,
    TokensController,
    RefundsController,
  ],
  providers: [
    WalletsService,
    CheckoutSessionsService,
    TokensService,
    RefundsService,
    TypeOrmPaymentTransactionRepository,
    TypeormStoredPaymentMethodRepository,
    {
      provide: PAYMENT_TRANSACTION_REPOSITORY,
      useClass: TypeOrmPaymentTransactionRepository,
    },
    {
      provide: STORED_PAYMENT_METHOD_REPOSITORY,
      useClass: TypeormStoredPaymentMethodRepository,
    },
  ],
  exports: [
    WalletsService,
    CheckoutSessionsService,
    TokensService,
    RefundsService,
    PAYMENT_TRANSACTION_REPOSITORY,
    STORED_PAYMENT_METHOD_REPOSITORY,
    TypeOrmPaymentTransactionRepository,
    TypeormStoredPaymentMethodRepository,
  ],
})
export class PaymentsModule {}
