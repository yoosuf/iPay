import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DisputeEntity } from './entities/dispute.entity';
import { DisputesService } from './disputes.service';
import { DisputesController } from './controllers/disputes.controller';

@Module({
  imports: [TypeOrmModule.forFeature([DisputeEntity])],
  controllers: [DisputesController],
  providers: [DisputesService],
  exports: [DisputesService, TypeOrmModule],
})
export class DisputesModule {}
