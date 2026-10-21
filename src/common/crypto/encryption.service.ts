import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';

export interface EncryptedPayload {
  ciphertext: string;
  iv: string;
  authTag: string;
}

@Injectable()
export class EncryptionService {
  private readonly logger = new Logger(EncryptionService.name);
  private readonly algorithm = 'aes-256-gcm';
  private readonly masterKey: Buffer;

  constructor() {
    const rawKey = process.env.ENCRYPTION_MASTER_KEY;
    if (rawKey && rawKey.length === 64) {
      this.masterKey = Buffer.from(rawKey, 'hex');
    } else {
      // Deterministic 32-byte key for local development and test stability
      if (process.env.NODE_ENV === 'production') {
        throw new Error('ENCRYPTION_MASTER_KEY must be a 64-character (32 bytes) hex string in production');
      }
      this.masterKey = Buffer.from(
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        'hex',
      );
    }
  }

  /**
   * Encrypts plaintext string or JSON object using AES-256-GCM.
   */
  encrypt(plainTextOrObj: string | Record<string, unknown>): EncryptedPayload {
    const plainText =
      typeof plainTextOrObj === 'string'
        ? plainTextOrObj
        : JSON.stringify(plainTextOrObj);

    const iv = crypto.randomBytes(12); // Standard 12-byte IV for GCM
    const cipher = crypto.createCipheriv(this.algorithm, this.masterKey, iv);

    let ciphertext = cipher.update(plainText, 'utf8', 'hex');
    ciphertext += cipher.final('hex');
    const authTag = cipher.getAuthTag().toString('hex');

    return {
      ciphertext,
      iv: iv.toString('hex'),
      authTag,
    };
  }

  /**
   * Decrypts AES-256-GCM payload.
   */
  decrypt<T = any>(payload: EncryptedPayload): T {
    if (!payload?.ciphertext || !payload?.iv || !payload?.authTag) {
      throw new Error('Invalid encrypted payload: missing ciphertext, iv, or authTag');
    }

    const decipher = crypto.createDecipheriv(
      this.algorithm,
      this.masterKey,
      Buffer.from(payload.iv, 'hex'),
    );

    decipher.setAuthTag(Buffer.from(payload.authTag, 'hex'));

    let decrypted = decipher.update(payload.ciphertext, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    try {
      return JSON.parse(decrypted) as T;
    } catch {
      return decrypted as unknown as T;
    }
  }
}
