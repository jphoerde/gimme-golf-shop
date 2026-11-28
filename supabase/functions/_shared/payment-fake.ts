// Implementação FALSA do PaymentProvider para desenvolvimento e testes.
// Não envia dinheiro real. Use PAYMENTS_PROVIDER=fake.
// Controle pelo painel em /dev (Edge Function dev-actions).

import type {
  PaymentProvider,
  CreateChargeParams,
  Charge,
  RefundResult,
  PayoutResult,
  WebhookEvent,
} from './types.ts';
import { ProviderError } from './types.ts';

export class FakePaymentProvider implements PaymentProvider {
  async createCharge(params: CreateChargeParams): Promise<Charge> {
    const id = `fake_${crypto.randomUUID().split('-')[0]}`;
    const expiresAt = new Date(Date.now() + (params.expiresInMinutes ?? 30) * 60_000).toISOString();

    return {
      id,
      externalId: id,
      status: 'pending',
      pixCode: `00020126330014BR.GOV.BCB.PIX0111${id.toUpperCase()}5204000053039865406${params.amountCents.toString().padStart(10,'0')}5802BR5920Gimme Golf Shop6008Brasilia62290525${id}6304FAKE`,
      pixQrBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      expiresAt,
    };
  }

  async getCharge(externalId: string): Promise<Charge> {
    // Na implementação real, consultaria a API do gateway.
    // Aqui, o estado é controlado pelo painel /dev via dev_fake_events.
    return {
      id: externalId,
      externalId,
      status: 'pending',
    };
  }

  async refund(externalId: string, amountCents?: number, note?: string): Promise<RefundResult> {
    return {
      id: `refund_${crypto.randomUUID().split('-')[0]}`,
      chargeId: externalId,
      amountCents: amountCents ?? 0,
      status: 'ok',
    };
  }

  async releasePayout(chargeExternalId: string): Promise<PayoutResult> {
    return {
      id: `payout_${crypto.randomUUID().split('-')[0]}`,
      chargeId: chargeExternalId,
      amountCents: 0,
      releasedAt: new Date().toISOString(),
    };
  }

  verifyWebhook(payload: string, signature: string): void {
    // Fake: aceita assinatura "fake-sig" ou qualquer valor para facilitar testes
    if (signature !== 'fake-sig' && !signature.startsWith('fake-')) {
      throw new ProviderError('fake-payment', 'INVALID_SIGNATURE', 'Assinatura inválida no modo fake. Use "fake-sig".');
    }
  }

  parseWebhookEvent(payload: unknown): WebhookEvent {
    const p = payload as Record<string, unknown>;
    return {
      type: p.type as WebhookEvent['type'],
      chargeExternalId: p.charge_id as string,
      amountCents: p.amount_cents as number | undefined,
      raw: payload,
    };
  }
}

export const fakePayment = new FakePaymentProvider();
