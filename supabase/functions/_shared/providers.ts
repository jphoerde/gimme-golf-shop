// Fábrica de provedores — escolhe a implementação via variável de ambiente.
// PAYMENTS_PROVIDER=fake|mercadopago
// SHIPPING_PROVIDER=fake|manual|correios
// EMAIL_PROVIDER=fake|resend

import type { PaymentProvider, ShippingProvider, EmailProvider } from './types.ts';
import { FakePaymentProvider } from './payment-fake.ts';
import { FakeShippingProvider, ManualShippingProvider } from './shipping-fake.ts';
import { createEmailProvider } from './email-fake.ts';

export function getPaymentProvider(): PaymentProvider {
  const p = Deno.env.get('PAYMENTS_PROVIDER') ?? 'fake';
  if (p === 'fake') return new FakePaymentProvider();
  // Mercado Pago: adicionar quando scripts/verificar-pagamento.mjs confirmar
  throw new Error(`PAYMENTS_PROVIDER="${p}" não implementado. Use "fake" por enquanto.`);
}

export function getShippingProvider(): ShippingProvider {
  const p = Deno.env.get('SHIPPING_PROVIDER') ?? 'fake';
  if (p === 'fake')   return new FakeShippingProvider();
  if (p === 'manual') return new ManualShippingProvider();
  // Correios: adicionar quando scripts/verificar-correios.mjs confirmar
  throw new Error(`SHIPPING_PROVIDER="${p}" não implementado. Use "fake" ou "manual".`);
}

export function getEmailProvider(): EmailProvider {
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  return createEmailProvider(url, key);
}

/** Em produção, recusa iniciar com pagamento fake. */
export function assertProductionProviders() {
  const env = Deno.env.get('APP_ENV') ?? 'development';
  if (env === 'production' && (Deno.env.get('PAYMENTS_PROVIDER') ?? 'fake') === 'fake') {
    throw new Error(
      'ERRO: PAYMENTS_PROVIDER=fake não é permitido em produção. ' +
      'Configure um gateway real antes de ir ao ar.',
    );
  }
}
