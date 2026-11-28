#!/usr/bin/env node
// Verifica a integração com os Correios.
// Execute com as credenciais de HOMOLOGAÇÃO quando o contrato existir.
// NÃO VERIFICADO CONTRA O PROVEDOR REAL (contrato não firmado ainda).
// Documentação seguida: https://cws.correios.com.br/apiDaCorreios (nov 2026)
// ATENÇÃO: a API real dos Correios exige contrato ativo e cartão de postagem.
// Sem essas credenciais, use SHIPPING_PROVIDER=manual.

import 'dotenv/config';

const { CORREIOS_USUARIO, CORREIOS_SENHA, CORREIOS_CARTAO_POSTAGEM, CORREIOS_CONTRATO } = process.env;

if (!CORREIOS_USUARIO || !CORREIOS_SENHA) {
  console.error('❌ CORREIOS_USUARIO e CORREIOS_SENHA não configurados em .env');
  console.error('   Enquanto isso, use SHIPPING_PROVIDER=manual.');
  process.exit(1);
}

// Ambiente de homologação dos Correios
const BASE = 'https://apidng.correios.com.br';

console.log('\n=== Verificação Correios (homologação) ===\n');

async function ok(label, fn) {
  try {
    const r = await fn();
    console.log(`✅ ${label}:`, JSON.stringify(r).slice(0, 120));
    return r;
  } catch (e) {
    console.error(`❌ ${label}:`, e.message);
    return null;
  }
}

// 1. Autenticar e obter token
const auth = await ok('1. Autenticação (obter token JWT)', async () => {
  const r = await fetch(`${BASE}/token/v1/autentica/cartaopostagem`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${CORREIOS_USUARIO}:${CORREIOS_SENHA}`).toString('base64')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ numero: CORREIOS_CARTAO_POSTAGEM }),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${await r.text()}`);
  return r.json();
});

if (!auth?.token) {
  console.error('\n❌ Falha na autenticação. Verifique as credenciais e o cartão de postagem.\n');
  process.exit(1);
}

const headers = { Authorization: `Bearer ${auth.token}`, 'Content-Type': 'application/json' };

// 2. Cotar frete
await ok('2. Cotação de frete (PAC 01010-000 → 20040-020, 1kg)', async () => {
  const r = await fetch(`${BASE}/preco/v1/nacional`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      idLote: '1',
      parametrosProduto: [{
        coProduto: '03220', // PAC
        nuRequisicao: '1',
        cepOrigem: '01010000',
        cepDestino: '20040020',
        psObjeto: '1000',
        tpObjeto: '2',
        comprimento: '30',
        largura: '20',
        altura: '10',
      }],
    }),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${await r.text()}`);
  const d = await r.json();
  return d[0];
});

// 3. Consultar CEP
await ok('3. Consultar CEP 01310-100', async () => {
  const r = await fetch(`${BASE}/cep/v2/enderecos/01310100`, { headers });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${await r.text()}`);
  return r.json();
});

console.log('\nSe os testes passaram, configure SHIPPING_PROVIDER=correios em .env.\n');
