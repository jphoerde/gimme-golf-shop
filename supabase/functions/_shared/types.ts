// Interfaces dos provedores externos do Gimme Golf Shop.
// O resto do sistema depende APENAS destas interfaces.
// Trocar o provedor real = mudar a implementação, não o chamador.

// ============================================================
// PAYMENT PROVIDER
// ============================================================

export interface CreateChargeParams {
  orderId: string;
  buyerEmail: string;
  buyerName: string;
  amountCents: number;        // preço do item
  freightCents: number;
  feeCents: number;
  payoutCents: number;        // o que o vendedor vai receber
  sellerId: string;
  description: string;
  expiresInMinutes?: number;  // padrão: 30 minutos para PIX
  releaseAfterHours?: number; // custódia: horas até liberar ao vendedor
}

export interface Charge {
  id: string;                 // ID interno
  externalId: string;         // ID no provedor
  status: 'pending' | 'paid' | 'expired' | 'refunded' | 'failed';
  pixCode?: string;           // copia-e-cola do PIX
  pixQrBase64?: string;       // QR code em base64
  paidAt?: string;
  expiresAt?: string;
}

export interface RefundResult {
  id: string;
  chargeId: string;
  amountCents: number;
  status: 'ok' | 'pending';
}

export interface PayoutResult {
  id: string;
  chargeId: string;
  amountCents: number;
  releasedAt: string;
}

export interface WebhookEvent {
  type: 'payment.paid' | 'payment.expired' | 'payment.failed' | 'refund.created';
  chargeExternalId: string;
  amountCents?: number;
  raw: unknown;
}

export interface PaymentProvider {
  /** Cria uma cobrança PIX (único método na v1). */
  createCharge(params: CreateChargeParams): Promise<Charge>;
  /** Consulta o estado atual da cobrança no provedor. */
  getCharge(externalId: string): Promise<Charge>;
  /** Estorna total ou parcialmente. */
  refund(externalId: string, amountCents?: number, note?: string): Promise<RefundResult>;
  /** Libera o repasse retido ao vendedor. */
  releasePayout(chargeExternalId: string): Promise<PayoutResult>;
  /** Verifica a assinatura do webhook. Lança erro se inválida. */
  verifyWebhook(payload: string, signature: string): void;
  /** Interpreta o payload e devolve um evento normalizado. */
  parseWebhookEvent(payload: unknown): WebhookEvent;
}

// ============================================================
// SHIPPING PROVIDER
// ============================================================

export interface ShippingQuoteParams {
  originCep: string;
  destinationCep: string;
  weightG: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}

export interface ShippingOption {
  code: string;           // ex: 'padrao' | 'expresso' | '04510' | '04014'
  label: string;
  priceCents: number;
  estimatedDays: number;
}

export interface TrackingEvent {
  status: string;
  rawStatus: string;
  occurredAt: string;
}

export interface ShippingLabel {
  trackingCode: string;
  labelPdfUrl?: string;
  labelBase64?: string;
}

export interface ShippingProvider {
  /** Retorna opções de frete com preço e prazo. */
  quote(params: ShippingQuoteParams): Promise<ShippingOption[]>;
  /** Gera etiqueta de postagem. Pode não ser suportado em modo manual. */
  createLabel?(orderId: string, params: ShippingQuoteParams): Promise<ShippingLabel>;
  /** Consulta eventos de rastreio de um código. */
  trackPackage(trackingCode: string): Promise<TrackingEvent[]>;
}

// ============================================================
// EMAIL PROVIDER
// ============================================================

export interface SendEmailParams {
  to: string;
  toName?: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  tags?: Record<string, string>;
}

export interface SendEmailResult {
  externalId: string;
  status: 'sent' | 'queued';
}

export interface EmailProvider {
  send(params: SendEmailParams): Promise<SendEmailResult>;
}

// ============================================================
// Erros padronizados
// ============================================================

export class ProviderError extends Error {
  constructor(
    public readonly provider: string,
    public readonly code: string,
    message: string,
    public readonly retryable = false,
  ) {
    super(`[${provider}] ${code}: ${message}`);
    this.name = 'ProviderError';
  }
}
