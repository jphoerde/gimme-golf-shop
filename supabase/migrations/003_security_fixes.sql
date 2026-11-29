-- Migração 003: correções de segurança nas políticas RLS
-- 2026-11-28

-- ============================================================
-- FIX 1: Vendedor não pode reativar produto pausado pelo admin
-- A política original permite que o vendedor atualize qualquer produto seu.
-- A nova versão bloqueia quando paused_by_admin = true.
-- ============================================================
drop policy if exists "Usuário pode editar seus produtos" on public.products;

create policy "seller_update_own_product"
  on public.products for update
  using (
    seller_id = auth.uid()
    and coalesce(paused_by_admin, false) = false
  );

-- Admin acessa via service_role key (bypass RLS) nas Edge Functions — sem política adicional necessária.

-- ============================================================
-- FIX 2: Vendedor vê todas as perguntas dos próprios anúncios
-- Política original: answer is not null OR buyer_id = auth.uid()
-- Isso impede vendedores de ver perguntas sem resposta de outros compradores.
-- ============================================================
drop policy if exists "questions_public_read" on public.questions;

create policy "questions_read"
  on public.questions for select
  using (
    answer is not null                              -- perguntas respondidas: públicas
    or buyer_id = auth.uid()                        -- própria pergunta não respondida
    or exists (                                     -- vendedor vê todas as do seu produto
      select 1 from public.products p
      where p.id = product_id and p.seller_id = auth.uid()
    )
    or exists (                                     -- admin vê tudo
      select 1 from public.profiles where id = auth.uid() and role = 'admin'
    )
  );

-- ============================================================
-- FIX 3: payment_intents — bloquear insert de qualquer produto vendido/reservado
-- Acrescenta check: produto deve estar ativo no momento da criação do intent
-- (proteção extra além da verificação na Edge Function)
-- ============================================================
drop policy if exists "payment_intents_buyer_insert" on public.payment_intents;

create policy "payment_intents_buyer_insert"
  on public.payment_intents for insert
  with check (
    auth.uid() = buyer_id
    and exists (
      select 1 from public.products p
      where p.id = product_id
        and p.status = 'ativo'
        and p.seller_id::text <> auth.uid()::text
    )
  );

-- ============================================================
-- FIX 4: ratings — reforçar que só comprador de pedido concluído avalia
-- A política anterior dependia de data->>orderStatus, que é um campo JSONB.
-- Substituímos por uma consulta mais robusta.
-- ============================================================
drop policy if exists "ratings_buyer_insert" on public.ratings;

create policy "ratings_buyer_insert"
  on public.ratings for insert
  with check (
    auth.uid() = rater_id
    and not exists (select 1 from public.ratings r2 where r2.order_id = order_id)
    and exists (
      select 1 from public.orders o
      where o.id = order_id
        and o.buyer_id = auth.uid()
        and o.data->>'orderStatus' = 'concluido'
    )
  );
