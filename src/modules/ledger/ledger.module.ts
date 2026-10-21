import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LedgerAccountEntity } from './entities/ledger-account.entity';
import { LedgerEntryEntity } from './entities/ledger-entry.entity';
import { LedgerService } from './ledger.service';
import { PaymentLedgerListener } from './listeners/payment-ledger.listener';
import { LedgerController } from './controllers/ledger.controller';

@Module({
  imports: [TypeOrmModule.forFeature([LedgerAccountEntity, LedgerEntryEntity])],
  controllers: [LedgerController],
  providers: [LedgerService, PaymentLedgerListener],
  exports: [LedgerService, TypeOrmModule],
})
export class LedgerModule {}
