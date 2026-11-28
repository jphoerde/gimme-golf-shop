# Guia de contas e configuração

Ordem para uma pessoa não técnica abrir tudo e ligar o Gimme Golf Shop do início ao fim.

---

## 1. Supabase (já configurado ✅)

**O que é:** banco de dados, autenticação e armazenamento de fotos.

Já está funcionando em `https://twgwikobhfzgiavxqxnh.supabase.co`.

**O que falta:**
1. Entrar em https://supabase.com/dashboard/project/twgwikobhfzgiavxqxnh/sql/new.
2. Colar e executar o conteúdo de `supabase/migrations/001_marketplace_tables.sql`.
3. Colar e executar o conteúdo de `supabase/migrations/002_storage_buckets.sql`.
4. Em Settings → API, copiar a `service_role` key (NÃO a `anon key`) e colocar em `.env` como `SUPABASE_SERVICE_ROLE_KEY`.

**Deu certo quando:** o SQL executar sem erros vermelhos.

---

## 2. Resend (e-mail transacional)

**O que é:** serviço que envia os e-mails de confirmação de pagamento, rastreio, etc.

**Passos:**
1. Criar conta em https://resend.com — pode usar o Google.
2. No menu lateral, clicar em **Domains** → **Add Domain**.
3. Digitar `avisos.gimmegolf.com.br` e clicar em Add.
4. O Resend vai mostrar 4 registros DNS para adicionar no GoDaddy — seguir `docs/email-dns.md`.
5. Clicar em **Verify** no Resend após criar os registros (aguardar até 1 hora).
6. No menu lateral, clicar em **API Keys** → **Create API Key** → copiar a chave.
7. Colocar a chave em `.env`: `RESEND_API_KEY=re_xxxx`.
8. Mudar `EMAIL_PROVIDER=resend` no `.env`.

**Verificação:** `node scripts/verificar-email.mjs` → deve imprimir `✅ E-mail enviado com sucesso!`

**Deu certo quando:** você recebe um e-mail de teste em `contato@gimmegolf.com.br`.

---

## 3. Mercado Pago (gateway de pagamento)

**O que é:** processa pagamentos PIX e cartão de crédito, retém e libera o dinheiro das vendas.

**Requisitos:** CNPJ ativo (seu CNPJ de empresa ou MEI).

**Passos:**
1. Criar conta em https://www.mercadopago.com.br/hub/registration/landing com seu CNPJ.
2. Verificar a conta (upload de documentos — pode levar 1–3 dias úteis).
3. Entrar no **Dashboard de desenvolvedores**: https://www.mercadopago.com.br/developers/panel.
4. Clicar em **Suas aplicações** → **Criar aplicação**.
5. Preencher: nome "Gimme Golf Shop", tipo "Marketplace", ativar pagamentos e splits.
6. Aguardar aprovação do acesso à API de Marketplace (pode levar dias — ver `docs/perguntas-aos-provedores.md`).
7. Copiar o **Access Token de TESTE** e o **Access Token de PRODUÇÃO**.
8. Colocar em `.env`:
   - `MERCADOPAGO_ACCESS_TOKEN=APP_USR-xxxx` (produção)
   - `MERCADOPAGO_PUBLIC_KEY=APP_USR-xxxx` (pública)
   - `MERCADOPAGO_WEBHOOK_SECRET=xxxx` (criar em Webhooks → Adicionar URL → `https://gimmegolf.com.br/api/webhooks/mercadopago`)
9. Mudar `PAYMENTS_PROVIDER=mercadopago` no `.env`.

**Verificação:** `node scripts/verificar-mercadopago.mjs` → deve imprimir 3 ✅.

---

## 4. Correios (frete com rastreio)

**O que é:** emite etiquetas de postagem e consulta o rastreio automaticamente.

> **Alternativa sem burocracia:** manter `SHIPPING_PROVIDER=manual` — o vendedor posta por conta própria e informa o código de rastreio. Funciona do primeiro dia e não precisa de contrato.

**Se quiser a integração real:**
1. Criar conta em https://www.correios.com.br/atendimento/meu-correios com o CNPJ.
2. Solicitar contrato de encomendas no balcão de atendimento empresarial dos Correios.
3. Após o contrato ativo, criar um "componente" (usuário de API) no portal Meu Correios.
4. Obter o cartão de postagem (número de 10 dígitos).
5. Preencher `.env`:
   - `CORREIOS_USUARIO=`
   - `CORREIOS_SENHA=`
   - `CORREIOS_CARTAO_POSTAGEM=`
   - `CORREIOS_CONTRATO=`
6. Mudar `SHIPPING_PROVIDER=correios` no `.env`.

**Verificação:** `node scripts/verificar-correios.mjs` → deve imprimir 3 ✅.

---

## 5. Variáveis de ambiente no servidor

Após configurar tudo, as variáveis precisam estar no Supabase Edge Functions:

1. Entrar em https://supabase.com/dashboard/project/twgwikobhfzgiavxqxnh/settings/functions.
2. Para cada variável do `.env`, clicar em **Add secret** e preencher o nome e valor.
3. Mudar `APP_ENV=production`.

**ATENÇÃO:** o servidor recusa iniciar com `PAYMENTS_PROVIDER=fake` em produção.
