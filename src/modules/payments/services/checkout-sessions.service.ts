import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { RedisService } from '../../../common/redis/redis.service';
import {
  CreateCheckoutSessionDto,
  CheckoutSessionResponseDto,
  CheckoutSessionStatus,
} from '../dto/checkout-session.dto';

@Injectable()
export class CheckoutSessionsService {
  private readonly logger = new Logger(CheckoutSessionsService.name);
  // Resilient in-memory fallback for offline testing or temporary cache failover
  private readonly memoryStore = new Map<
    string,
    { data: CheckoutSessionResponseDto; expiryTimestamp: number }
  >();

  constructor(@Optional() private readonly redis?: RedisService) {}

  async createSession(
    dto: CreateCheckoutSessionDto,
    baseUrl = 'https://checkout.hs-payments.com',
  ): Promise<CheckoutSessionResponseDto> {
    const rawId = randomUUID().replace(/-/g, '');
    const sessionId = `cs_${rawId}`;
    const expiresInMinutes = Math.min(dto.expiresInMinutes || 30, 1440);
    const ttlSeconds = expiresInMinutes * 60;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);

    const allowedPaymentMethods =
      dto.allowedPaymentMethods && dto.allowedPaymentMethods.length > 0
        ? dto.allowedPaymentMethods
        : ['CARD', 'APPLE_PAY', 'GOOGLE_PAY', 'PIX', 'CRYPTO'];

    const session: CheckoutSessionResponseDto = {
      sessionId,
      sessionUrl: `${baseUrl}/pay/${sessionId}`,
      merchantAccountCode: dto.merchantAccountCode,
      amount: dto.amount,
      currency: dto.currency,
      status: 'OPEN',
      successUrl: dto.successUrl,
      cancelUrl: dto.cancelUrl,
      customerEmail: dto.customerEmail,
      allowedPaymentMethods,
      lineItems: dto.lineItems,
      expiresAt: expiresAt.toISOString(),
      createdAt: now.toISOString(),
      metadata: dto.metadata,
    };

    await this.persistSession(sessionId, session, ttlSeconds);
    this.logger.log(`🛒 Created Checkout Session: ${sessionId} for ${dto.merchantAccountCode} (${dto.amount} ${dto.currency})`);

    return session;
  }

  async getSession(sessionId: string): Promise<CheckoutSessionResponseDto> {
    const session = await this.readSession(sessionId);
    if (!session) {
      throw new NotFoundException(`Checkout session '${sessionId}' not found or expired`);
    }

    // Check if expired dynamically
    if (session.status === 'OPEN' && new Date(session.expiresAt).getTime() <= Date.now()) {
      session.status = 'EXPIRED';
      await this.persistSession(sessionId, session, 3600);
    }

    return session;
  }

  async expireSession(sessionId: string): Promise<CheckoutSessionResponseDto> {
    const session = await this.getSession(sessionId);

    if (session.status === 'COMPLETED') {
      throw new BadRequestException(`Cannot expire a completed checkout session`);
    }

    session.status = 'EXPIRED';
    await this.persistSession(sessionId, session, 3600);
    this.logger.log(`⏹️ Manually expired Checkout Session: ${sessionId}`);

    return session;
  }

  async completeSession(
    sessionId: string,
    paymentTransactionId: string,
  ): Promise<CheckoutSessionResponseDto> {
    const session = await this.getSession(sessionId);

    if (session.status === 'EXPIRED') {
      throw new BadRequestException(`Checkout session '${sessionId}' is expired`);
    }
    if (session.status === 'COMPLETED') {
      return session;
    }

    session.status = 'COMPLETED';
    session.paymentTransactionId = paymentTransactionId;
    await this.persistSession(sessionId, session, 86400);
    this.logger.log(`✅ Completed Checkout Session: ${sessionId} (Tx: ${paymentTransactionId})`);

    return session;
  }

  private async persistSession(
    sessionId: string,
    session: CheckoutSessionResponseDto,
    ttlSeconds: number,
  ): Promise<void> {
    const key = `checkout:session:${sessionId}`;
    const serialized = JSON.stringify(session);

    if (this.redis) {
      try {
        const client = this.redis.getClient();
        if (client) {
          await client.set(key, serialized, 'EX', ttlSeconds);
          return;
        }
      } catch (err) {
        this.logger.warn(`Redis unavailable for session write; using in-memory store: ${(err as Error).message}`);
      }
    }

    this.memoryStore.set(sessionId, {
      data: session,
      expiryTimestamp: Date.now() + ttlSeconds * 1000,
    });
  }

  private async readSession(sessionId: string): Promise<CheckoutSessionResponseDto | null> {
    const key = `checkout:session:${sessionId}`;

    if (this.redis) {
      try {
        const client = this.redis.getClient();
        if (client) {
          const raw = await client.get(key);
          if (raw) {
            return JSON.parse(raw);
          }
        }
      } catch (err) {
        this.logger.warn(`Redis unavailable for session read; using in-memory store: ${(err as Error).message}`);
      }
    }

    const item = this.memoryStore.get(sessionId);
    if (!item) return null;

    if (Date.now() > item.expiryTimestamp) {
      this.memoryStore.delete(sessionId);
      return null;
    }

    return item.data;
  }
}
