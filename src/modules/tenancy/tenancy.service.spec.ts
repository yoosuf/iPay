import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { TenancyService } from './tenancy.service';
import { TENANCY_REPOSITORY, TenancyRepositoryPort } from './domain/ports/tenancy-repository.port';
import { TenantEntity } from '../../database/entities/tenant.entity';
import { MerchantAccountAggregate } from './domain/aggregates/merchant-account.aggregate';

describe('TenancyService (DIP & Multi-Tenancy)', () => {
  let service: TenancyService;
  let mockRepo: jest.Mocked<TenancyRepositoryPort>;

  beforeEach(async () => {
    mockRepo = {
      getTenantByCode: jest.fn(),
      getMerchantAccount: jest.fn(),
      saveMerchantAccount: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TenancyService,
        {
          provide: TENANCY_REPOSITORY,
          useValue: mockRepo,
        },
      ],
    }).compile();

    service = module.get<TenancyService>(TenancyService);
  });

  it('should retrieve tenant by code', async () => {
    const tenant = new TenantEntity();
    tenant.code = 'TENANT_DEFAULT';
    tenant.name = 'HS Global';
    mockRepo.getTenantByCode.mockResolvedValue(tenant);

    const result = await service.getTenantByCode('TENANT_DEFAULT');
    expect(result.code).toBe('TENANT_DEFAULT');
  });

  it('should throw NotFoundException if tenant is not found', async () => {
    mockRepo.getTenantByCode.mockResolvedValue(null);
    await expect(service.getTenantByCode('NON_EXISTENT')).rejects.toThrow(NotFoundException);
  });

  it('should retrieve merchant account by code', async () => {
    const account = new MerchantAccountAggregate(
      'ma-1',
      'tenant-1',
      'MA_GLOBAL_01',
      'ECOM',
      'Global Ecom Account',
      'USD',
      true,
    );
    mockRepo.getMerchantAccount.mockResolvedValue(account);

    const result = await service.getMerchantAccount('tenant-1', 'MA_GLOBAL_01');
    expect(result.code).toBe('MA_GLOBAL_01');
    expect(result.businessType).toBe('ECOM');
  });

  it('should throw NotFoundException if merchant account is not found', async () => {
    mockRepo.getMerchantAccount.mockResolvedValue(null);
    await expect(service.getMerchantAccount('tenant-1', 'MA_MISSING')).rejects.toThrow(NotFoundException);
  });
});
