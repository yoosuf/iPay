import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';

export interface TenantContext {
  tenantId: string;
  tenantCode: string;
  merchantAccountId?: string;
  apiKeyId?: string;
  role?: string;
}

@Injectable()
export class TenancyContextService {
  private readonly storage = new AsyncLocalStorage<TenantContext>();

  runWithContext<R>(context: TenantContext, fn: () => R): R {
    return this.storage.run(context, fn);
  }

  getContext(): TenantContext | undefined {
    return this.storage.getStore();
  }

  getTenantId(): string {
    const ctx = this.getContext();
    return ctx?.tenantId || '00000000-0000-0000-0000-000000000001';
  }

  getTenantCode(): string {
    const ctx = this.getContext();
    return ctx?.tenantCode || 'TENANT_HS_GLOBAL';
  }
}
