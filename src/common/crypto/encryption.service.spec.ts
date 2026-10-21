import { EncryptionService } from './encryption.service';

describe('EncryptionService (AES-256-GCM)', () => {
  let service: EncryptionService;

  beforeEach(() => {
    service = new EncryptionService();
  });

  it('should encrypt and decrypt a plaintext string correctly', () => {
    const secret = 'sk_live_checkout_super_secret_key_123';
    const encrypted = service.encrypt(secret);

    expect(encrypted.ciphertext).toBeDefined();
    expect(encrypted.iv).toHaveLength(24); // 12 bytes = 24 hex chars
    expect(encrypted.authTag).toHaveLength(32); // 16 bytes = 32 hex chars
    expect(encrypted.ciphertext).not.toEqual(secret);

    const decrypted = service.decrypt<string>(encrypted);
    expect(decrypted).toEqual(secret);
  });

  it('should encrypt and decrypt complex JSON credentials objects', () => {
    const creds = {
      apiKey: 'sk_test_12345',
      merchantId: 'mid_checkout_99',
      applePayCert: '-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----',
    };

    const encrypted = service.encrypt(creds);
    const decrypted = service.decrypt<typeof creds>(encrypted);

    expect(decrypted).toEqual(creds);
    expect(decrypted.apiKey).toBe('sk_test_12345');
    expect(decrypted.merchantId).toBe('mid_checkout_99');
  });

  it('should generate distinct random IVs for the same plaintext', () => {
    const text = 'same_secret_value';
    const enc1 = service.encrypt(text);
    const enc2 = service.encrypt(text);

    expect(enc1.iv).not.toEqual(enc2.iv);
    expect(enc1.ciphertext).not.toEqual(enc2.ciphertext);
  });

  it('should fail decryption if ciphertext or authTag is tampered with', () => {
    const encrypted = service.encrypt('sensitive_value');
    const tampered = {
      ...encrypted,
      authTag: '00000000000000000000000000000000',
    };

    expect(() => service.decrypt(tampered)).toThrow();
  });
});
