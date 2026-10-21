import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LedgerAccountEntity } from './entities/ledger-account.entity';
import { LedgerEntryEntity } from './entities/ledger-entry.entity';
import { LedgerService } from './ledger.service';
import { PaymentLedgerListener } from './listeners/payment-ledger.listener';
import { LedgerController } from './controllers/ledger.controller';
import { LEDGER_REPOSITORY } from './domain/ports/ledger-repository.port';
import { TypeormLedgerRepository } from './infrastructure/typeorm-ledger.repository';

@Module({
  imports: [TypeOrmModule.forFeature([LedgerAccountEntity, LedgerEntryEntity])],
  controllers: [LedgerController],
  providers: [
    LedgerService,
    PaymentLedgerListener,
    {
      provide: LEDGER_REPOSITORY,
      useClass: TypeormLedgerRepository,
    },
  ],
  exports: [LedgerService, LEDGER_REPOSITORY, TypeOrmModule],
})
export class LedgerModule {}
