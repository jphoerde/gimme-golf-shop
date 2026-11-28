#!/usr/bin/env node
// Verifica a integração com o Mercado Pago.
// Execute DEPOIS de ter MERCADOPAGO_ACCESS_TOKEN configurado.
// NÃO VERIFICADO CONTRA O PROVEDOR REAL (conta não criada ainda).
// Documentação seguida: https://www.mercadopago.com.br/developers/pt/docs/checkout-api/landing (nov 2026)

import 'dotenv/config';

const TOKEN = process.env.MERCADOPAGO_ACCESS_TOKEN;
if (!TOKEN) {
  console.error('❌ MERCADOPAGO_ACCESS_TOKEN não configurado em .env');
  process.exit(1);
}

const BASE = 'https://api.mercadopago.com';
const headers = { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' };

async function ok(label, fn) {
  try {
    const r = await fn();
    console.log(`✅ ${label}:`, JSON.stringify(r).slice(0, 120));
  } catch (e) {
    console.error(`❌ ${label}:`, e.message);
  }
}

console.log('\n=== Verificação Mercado Pago ===\n');

await ok('1. Obter token (validar credenciais)', async () => {
  const r = await fetch(`${BASE}/v1/users/me`, { headers });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${await r.text()}`);
  const d = await r.json();
  return { id: d.id, email: d.email, country: d.country_id };
});

await ok('2. Criar pagamento PIX de R$1,00 (ambiente de teste)', async () => {
  const r = await fetch(`${BASE}/v1/payments`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      transaction_amount: 1.00,
      payment_method_id: 'pix',
      payer: { email: 'test@gimme.dev', first_name: 'Teste', last_name: 'Gimme' },
      description: 'Verificação Gimme Golf Shop',
    }),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${await r.text()}`);
  const d = await r.json();
  return { id: d.id, status: d.status, pix_code: d.point_of_interaction?.transaction_data?.qr_code?.slice(0, 30) };
});

await ok('3. Listar aplicações do marketplace', async () => {
  const r = await fetch(`${BASE}/v1/oauth/clients`, { headers });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${await r.text()}`);
  const d = await r.json();
  return { total: d.total, apps: d.results?.slice(0,2).map(a => a.id) };
});

console.log('\nSe os três testes passaram, o gateway está pronto. Configure PAYMENTS_PROVIDER=mercadopago em .env.\n');
