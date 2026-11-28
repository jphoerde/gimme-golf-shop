# Status das integrações externas

Atualizado em: 2026-11-28

| Provedor | Implementação | Status | Documentação seguida | Script de verificação |
|---|---|---|---|---|
| Mercado Pago | `payment-fake.ts` (interface) | ⚠️ **NÃO VERIFICADO** contra o provedor real | https://www.mercadopago.com.br/developers/pt/docs/checkout-api/landing (nov 2026) | `scripts/verificar-mercadopago.mjs` |
| Correios | `shipping-fake.ts` (interface) + stub do adaptador | ⚠️ **NÃO VERIFICADO** — sem contrato | https://cws.correios.com.br/apiDaCorreios (nov 2026) | `scripts/verificar-correios.mjs` |
| Resend (e-mail) | `email-fake.ts` (FakeEmailProvider) | ⚠️ **NÃO VERIFICADO** contra o provedor real | https://resend.com/docs/api-reference/emails/send-email (nov 2026) | `scripts/verificar-email.mjs` |
| Supabase Auth | Integrado e funcionando | ✅ Verificado | — | — |
| Supabase Storage | Configurado (bucket `product-photos`) | ✅ Em uso | — | — |

## Como verificar uma integração

1. Configure as credenciais em `.env` (ver `.env.example`).
2. `node scripts/verificar-<provedor>.mjs`
3. Se todos os testes passam, troque a variável `*_PROVIDER` no `.env` de `fake` para o provedor real.
4. Marque como "Verificado" nesta tabela com a data.

## Nota sobre adaptadores não verificados

Os adaptadores reais (Mercado Pago, Correios) foram escritos a partir da documentação oficial, mas **nunca foram executados contra o provedor real**. Podem existir diferenças de campo, versão de API ou autenticação. O script de verificação de cada um foi desenhado para detectar exatamente esses problemas com o mínimo de chamadas.
