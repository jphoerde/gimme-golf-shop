// Implementação FALSA + MANUAL do ShippingProvider.
// Use SHIPPING_PROVIDER=fake para desenvolvimento.
// Use SHIPPING_PROVIDER=manual para produção sem contrato Correios.

import type {
  ShippingProvider,
  ShippingQuoteParams,
  ShippingOption,
  TrackingEvent,
  ShippingLabel,
} from './types.ts';

// Tabela de frete manual: lida do banco (settings.freight_manual).
// Valores padrão enquanto o banco não está configurado.
const DEFAULT_OPTIONS: ShippingOption[] = [
  { code: 'padrao',   label: 'Padrão (5–10 dias úteis)',  priceCents: 1800, estimatedDays: 8 },
  { code: 'expresso', label: 'Expresso (2–4 dias úteis)', priceCents: 3200, estimatedDays: 3 },
];

// Eventos de rastreio falsos, avançados pelo painel /dev.
const FAKE_JOURNEY: TrackingEvent[] = [
  { status: 'AGUARDANDO_ENVIO',  rawStatus: 'Aguardando postagem pelo vendedor',    occurredAt: '' },
  { status: 'ENVIADO',           rawStatus: 'Objeto postado',                        occurredAt: '' },
  { status: 'EM_TRANSITO',       rawStatus: 'Objeto em trânsito - por favor aguarde',occurredAt: '' },
  { status: 'SAIU_PARA_ENTREGA', rawStatus: 'Objeto saiu para entrega ao destinatário', occurredAt: '' },
  { status: 'ENTREGUE',          rawStatus: 'Objeto entregue ao destinatário',       occurredAt: '' },
];

export class FakeShippingProvider implements ShippingProvider {
  async quote(_params: ShippingQuoteParams): Promise<ShippingOption[]> {
    // Retorna a tabela padrão.
    // No modo manual real, buscaria de settings.freight_manual.
    return DEFAULT_OPTIONS;
  }

  async createLabel(orderId: string, _params: ShippingQuoteParams): Promise<ShippingLabel> {
    return {
      trackingCode: `FAKE${orderId.replace(/[^A-Z0-9]/gi,'').toUpperCase().slice(0,8)}BR`,
      labelBase64: '', // sem PDF real no modo fake
    };
  }

  async trackPackage(trackingCode: string): Promise<TrackingEvent[]> {
    // No modo fake, o estado vem dos dev_fake_events.
    // Aqui retorna vazio; o painel /dev insere eventos.
    return [];
  }
}

export class ManualShippingProvider implements ShippingProvider {
  async quote(_params: ShippingQuoteParams): Promise<ShippingOption[]> {
    return DEFAULT_OPTIONS;
  }

  // Não gera etiqueta: o vendedor posta por conta própria.
  async trackPackage(trackingCode: string): Promise<TrackingEvent[]> {
    // Redireciona ao rastreio público dos Correios via link.
    // Eventos são inseridos pelo vendedor ou pelo comprador ao confirmar.
    return [];
  }
}

export const fakeShipping   = new FakeShippingProvider();
export const manualShipping = new ManualShippingProvider();
