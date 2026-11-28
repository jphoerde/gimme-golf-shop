# Roteiro de go-live

Troque um serviço por vez. Teste entre cada troca. Nunca mude dois ao mesmo tempo.

---

## Pré-requisito

Ter feito uma compra de ponta a ponta com os três provedores `fake` e ter confirmado:
- [ ] Pagamento falso confirmado no painel `/dev`
- [ ] E-mail de pagamento confirmado aparece em `/dev/emails`
- [ ] Rastreio avança pelo painel `/dev`
- [ ] Liberar repasse funciona

---

## Passo 1: E-mail

**Mude:** `EMAIL_PROVIDER=fake` → `EMAIL_PROVIDER=resend`

**Teste:**
1. `node scripts/verificar-email.mjs` → deve imprimir `✅`
2. Criar uma conta de teste no site → deve chegar e-mail de confirmação em até 1 minuto
3. Se chegou: continuar. Se não: ver `docs/email-dns.md` e aguardar propagação do DNS.

---

## Passo 2: Frete

**Mude:** `SHIPPING_PROVIDER=fake` → `SHIPPING_PROVIDER=manual`

**Teste:**
1. Publicar um anúncio de teste com CEP de origem preenchido
2. Ir ao checkout → cotação de frete deve aparecer com os valores da tabela do admin
3. Finalizar o fluxo (ainda com pagamento fake)
4. Verificar que o e-mail de "despachar em 3 dias" chegou

> Se tiver contrato com os Correios: mude para `SHIPPING_PROVIDER=correios` e rode `node scripts/verificar-correios.mjs` antes.

---

## Passo 3: Pagamento (a etapa mais crítica)

**Antes:** leia todo o `docs/perguntas-aos-provedores.md` e confirme que o Mercado Pago aprovou o acesso à API de Marketplace.

**Mude:** `PAYMENTS_PROVIDER=fake` → `PAYMENTS_PROVIDER=mercadopago`  
         `APP_ENV=development` → `APP_ENV=production`

**Teste:**
1. `node scripts/verificar-mercadopago.mjs` → deve imprimir 3 ✅
2. Fazer uma compra real de baixo valor (R$1,00 de um anúncio de teste)
3. Pagar o PIX com um celular real
4. Confirmar que o pedido avançou para "Aguardando envio" automaticamente (via webhook)
5. Confirmar que o e-mail de pagamento confirmado chegou
6. Estornar o pagamento via API ou dashboard do Mercado Pago
7. Confirmar que o estorno chegou

**Deu certo quando:** o ciclo completo (pagar → receber e-mail → estornar) funcionou com dinheiro real.

---

## Depois do go-live

- Monitorar `/admin/financeiro` → conciliação diária deve mostrar sem divergências
- Monitorar `/admin/moderacao` → fila de denúncias e disputas
- Monitorar `/dev/emails` (só em desenvolvimento) ou painel do Resend para bounces
- Primeira semana: verificar diariamente se todos os webhooks estão chegando (logs no Supabase Edge Functions)
