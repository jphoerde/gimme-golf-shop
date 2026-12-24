-- ============================================================
-- 006 — Pedido só nasce no servidor
--
-- Falha corrigida (revisão de segurança de 24/12/2026, ALTA):
-- a policy "orders_buyer_insert" deixava qualquer usuário logado inserir em
-- orders direto do navegador, com o Pix ainda simulado. O vendedor via uma
-- venda "aguardando envio" sem nenhum dinheiro, com frete, comissão e endereço
-- vindos do navegador, e dava para criar vários pedidos para o mesmo item.
--
-- A partir daqui:
-- - anon e authenticated só LEEM orders (a policy de SELECT continua igual:
--   comprador e vendedor veem os próprios pedidos);
-- - pedido só é criado pelo servidor (service_role), depois que o pagamento
--   está confirmado: Edge Function create-order reserva o item e cria o
--   payment_intent; a confirmação do gateway (webhook) chama
--   createOrderFromPaidIntent (supabase/functions/_shared/orders.ts);
-- - o endereço de entrega fica guardado no payment_intent (coluna shipping),
--   calculado e validado no servidor, e vai para o pedido só depois do pagamento.
--
-- Pode rodar mais de uma vez sem erro.
-- ============================================================

drop policy if exists "orders_buyer_insert" on public.orders;
drop policy if exists "Comprador pode criar pedido" on public.orders;
drop policy if exists "Comprador ou vendedor pode atualizar pedido" on public.orders;

-- Defesa extra: mesmo que alguém recrie uma policy de escrita por engano,
-- o navegador não tem privilégio para escrever em orders.
revoke insert, update, delete, truncate, references, trigger
  on public.orders from anon, authenticated;
grant select on public.orders to anon, authenticated;

-- Endereço e frete escolhidos no checkout, guardados pelo servidor.
alter table public.payment_intents add column if not exists shipping jsonb;

-- Um pagamento gera no máximo um pedido (webhooks chegam repetidos).
create unique index if not exists payment_intents_order_id_unique
  on public.payment_intents(order_id) where order_id is not null;
