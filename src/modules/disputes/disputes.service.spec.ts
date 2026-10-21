import { Test, TestingModule } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DisputesService } from './disputes.service';
import { DISPUTE_REPOSITORY, DisputeRepositoryPort } from './domain/ports/dispute-repository.port';
import { DisputeAggregate } from './domain/aggregates/dispute.aggregate';
import { Money } from '../payments/domain/value-objects/money.value-object';
import { DisputeStatus } from './entities/dispute.entity';

describe('DisputesService (DDD & Representment)', () => {
  let service: DisputesService;
  let mockRepo: jest.Mocked<DisputeRepositoryPort>;
  let mockEventEmitter: jest.Mocked<EventEmitter2>;

  beforeEach(async () => {
    mockRepo = {
      save: jest.fn().mockImplementation(async (dispute) => dispute),
      findById: jest.fn(),
      findByDisputeReference: jest.fn(),
      findByTransactionReference: jest.fn(),
    };

    mockEventEmitter = {
      emit: jest.fn(),
    } as unknown as jest.Mocked<EventEmitter2>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DisputesService,
        {
          provide: DISPUTE_REPOSITORY,
          useValue: mockRepo,
        },
        {
          provide: EventEmitter2,
          useValue: mockEventEmitter,
        },
      ],
    }).compile();

    service = module.get<DisputesService>(DisputesService);
  });

  it('should ingest dispute alert and emit domain events', async () => {
    const dispute = await service.ingestDisputeAlert({
      transactionReference: 'TX-ETHOCA-02',
      amount: 45.0,
      currency: 'USD',
      reasonCode: 'FRAUD_SUSPECTED',
      source: 'ETHOCA',
      has3DSLiabilityShift: false,
    });

    expect(dispute.disputeReference).toBeDefined();
    expect(dispute.status).toBe(DisputeStatus.PRE_ALERT_RECEIVED);
    expect(mockRepo.save).toHaveBeenCalled();
    expect(mockEventEmitter.emit).toHaveBeenCalled();
  });

  it('should defuse alert with instant refund', async () => {
    const existing = DisputeAggregate.ingest({
      tenantId: 'tenant-1',
      transactionReference: 'TX-DEFUSE-02',
      amount: new Money(60.0, 'USD'),
      reasonCode: 'FRAUD_SUSPECTED',
      source: 'ETHOCA',
    });
    mockRepo.findByDisputeReference.mockResolvedValue(existing);

    const defused = await service.defuseAlertWithRefund(existing.disputeReference);
    expect(defused.status).toBe(DisputeStatus.DEFLECTED_AUTO_REFUNDED);
    expect(mockRepo.save).toHaveBeenCalled();
  });

  it('should submit representment evidence', async () => {
    const existing = DisputeAggregate.ingest({
      tenantId: 'tenant-1',
      transactionReference: 'TX-SUBMIT-02',
      amount: new Money(80.0, 'USD'),
      reasonCode: '10.4_OTHER_FRAUD',
      source: 'VISA_VROL',
      has3DSLiabilityShift: true,
    });
    mockRepo.findById.mockResolvedValue(existing);

    const updated = await service.submitEvidence(existing.id, {
      customerSignature: 'Base64SignatureBlob',
    });

    expect(updated.status).toBe(DisputeStatus.REPRESENTMENT_SUBMITTED);
    expect(updated.evidence.liabilityShiftProof).toBeDefined();
    expect(mockRepo.save).toHaveBeenCalled();
  });
});
