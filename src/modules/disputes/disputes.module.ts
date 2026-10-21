import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DisputeEntity } from './entities/dispute.entity';
import { DisputesService } from './disputes.service';
import { DisputesController } from './controllers/disputes.controller';
import { DISPUTE_REPOSITORY } from './domain/ports/dispute-repository.port';
import { TypeormDisputeRepository } from './infrastructure/typeorm-dispute.repository';

@Module({
  imports: [TypeOrmModule.forFeature([DisputeEntity])],
  controllers: [DisputesController],
  providers: [
    DisputesService,
    {
      provide: DISPUTE_REPOSITORY,
      useClass: TypeormDisputeRepository,
    },
  ],
  exports: [DisputesService, DISPUTE_REPOSITORY, TypeOrmModule],
})
export class DisputesModule {}
