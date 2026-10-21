---
name: payment-multitenancy-security
description: >-
  Enforces multi-tenant data isolation, AES-256-GCM credential encryption, API
  key / OAuth2 auth, and PCI-DSS SAQ-A compliance. Use when implementing guards,
  interceptors, AsyncLocalStorage tenancy, or encryption helpers.
---

# Payment Multi-Tenancy & Security Skill

## Purpose
The Payment Engine serves multiple enterprise clients and hundreds of merchant locations. Strict tenant isolation and PCI-DSS compliance boundaries are paramount. This skill provides instructions on maintaining tenant segregation, securing merchant credentials at rest, and validating API keys.

---

## 1. Request-Scoped Tenant Context (`AsyncLocalStorage`)

To prevent manual passing of `tenantId` through every service method, use Node.js `AsyncLocalStorage`:

```typescript
export interface TenantContext {
  tenantId: string;
  tenantCode: string;
  merchantAccountId?: string;
  clientId: string;
}

export const tenantContextStorage = new AsyncLocalStorage<TenantContext>();

export function getTenantContext(): TenantContext {
  const ctx = tenantContextStorage.getStore();
  if (!ctx) {
    throw new UnauthorizedException('Tenant context not resolved');
  }
  return ctx;
}
```

### TypeORM Query Scoping Hook
Ensure all repository queries automatically append `WHERE tenant_id = :tenantId`:
```typescript
@Injectable()
export class TenantAwareRepository<T extends { tenantId: string }> {
  // Enforces query scoping automatically using getTenantContext()
}
```

---

## 2. Gateway Credential Encryption at Rest (AES-256-GCM)

Merchant credentials (e.g. Till API keys, Stripe restricted keys) stored in `GATEWAY_CONFIG.encrypted_credentials` must be encrypted using AES-256-GCM:

```typescript
export class EncryptionService {
  private readonly algorithm = 'aes-256-gcm';
  private readonly masterKey: Buffer; // 32 bytes from process.env.ENCRYPTION_MASTER_KEY

  encrypt(plainText: string): { ciphertext: string; iv: string; authTag: string } {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv(this.algorithm, this.masterKey, iv);
    let ciphertext = cipher.update(plainText, 'utf8', 'hex');
    ciphertext += cipher.final('hex');
    const authTag = cipher.getAuthTag().toString('hex');
    return { ciphertext, iv: iv.toString('hex'), authTag };
  }

  decrypt(ciphertext: string, ivHex: string, authTagHex: string): string {
    const decipher = crypto.createDecipheriv(this.algorithm, this.masterKey, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
    let decrypted = decipher.update(ciphertext, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }
}
```

---

## 3. PCI-DSS SAQ-A Boundary Verification

When generating code, verify the following:
1. **No PAN Storage:** Never accept or store raw 16-digit Primary Account Numbers in request bodies, DTOs, entities, or logs.
2. **Masked Card Attributes Only:**
   - `last4`: e.g. `'4242'`
   - `cardBrand`: e.g. `'VISA'`
   - `expMonth`: `'12'`
   - `expYear`: `'2028'`
3. **Pino Redaction Configuration:**
   Configure `nestjs-pino` with redact paths:
   ```typescript
   redact: [
     'req.headers.authorization',
     'req.headers["x-api-key"]',
     'req.body.cardNumber',
     'req.body.cvv',
     'req.body.password',
     'req.body.apiKey',
     'req.body.apiSecret',
   ]
   ```

---

## 4. Authentication Guards

### ApiKeyGuard
- Looks up header `X-API-Key: sk_live_...`
- Computes SHA-256 hash of provided key and matches against stored hashes in DB.
- Rejects expired or inactive keys with `401 Unauthorized`.
- Injects resolved `tenantId` into `tenantContextStorage`.

### JwtAuthGuard (OAuth2)
- Validates Bearer token JWT signature against issuer public keys.
- Extracts `tenant_id`, `client_id`, and `scopes` from token claims.
