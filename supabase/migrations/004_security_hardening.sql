-- Migração 004: endurecimento de segurança (auditoria 2026-12-04)
--
-- Problemas corrigidos:
--  1. CRÍTICO  Qualquer usuário podia se promover a admin (UPDATE em profiles sem
--              restrição de colunas) e, como admin, mexer em settings, payment_intents,
--              payouts e usar o painel /dev.
--  2. ALTO     E-mail e telefone de todos os usuários legíveis por qualquer visitante.
--  3. ALTO     Comprador/vendedor podia reescrever pedidos (status, preço, partes) e
--              criar pedido com qualquer preço/status para qualquer vendedor.
--  4. ALTO     Comprador podia inserir payment_intent direto (valores e status livres).
--  5. MÉDIO    Ofertas: comprador podia aceitar a própria oferta; partes mutáveis.
--  6. MÉDIO    Produtos: vendedor podia mexer em campos de moderação/reserva.
--  7. MÉDIO    Avaliações: política quebrada (r2.order_id = r2.order_id bloqueava todas
--              depois da primeira) e sem checar que o avaliado é o vendedor do pedido.
--  8. MÉDIO    Disputas: qualquer usuário podia abrir disputa em pedido de terceiros.
--  9. BAIXO    Perguntas: vendedor podia reescrever o texto da pergunta do comprador.
-- 10. BAIXO    update_seller_rating sem search_path fixo (alerta do Supabase advisor)
--              e sem permissão para atualizar o perfil do vendedor.
--
-- Regra geral: escritas vindas do navegador (roles anon/authenticated) passam por
-- triggers que protegem colunas sensíveis. Edge Functions usam service_role e o SQL
-- Editor usa postgres; esses contextos não são afetados.

-- ============================================================
-- Helpers
-- ============================================================

-- true quando a escrita vem do navegador (JWT anon/authenticated)
create or replace function public.is_client_write()
returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce(auth.role(), '') in ('anon', 'authenticated')
     and coalesce(current_setting('app.trusted_write', true), '') <> 'on'
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;
revoke execute on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

-- remove < e > de texto livre (defesa extra contra XSS armazenado)
create or replace function public.clean_text(t text, max_len int)
returns text
language sql immutable
set search_path = ''
as $$
  select left(regexp_replace(coalesce(t, ''), '[<>]', '', 'g'), max_len)
$$;

-- ============================================================
-- 1 + 2. PROFILES
-- ============================================================
create or replace function public.guard_profile_write()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if public.is_client_write() then
    if tg_op = 'INSERT' then
      new.role := 'user';
      new.status := 'ativo';
      new.verified := false;
      new.verified_at := null;  new.verified_by := null;
      new.suspended_at := null; new.suspended_reason := null; new.suspended_by := null;
      new.rating := 0; new.rating_count := 0; new.avg_rating := 0;
      new.sales_count := 0; new.purchases_count := 0;
      new.joined := current_date;
      new.created_at := now();
      -- e-mail e confirmação vêm do auth.users, não do navegador
      select u.email, (u.email_confirmed_at is not null)
        into new.email, new.email_confirmed
        from auth.users u where u.id = new.id;
    else
      new.id := old.id;
      new.email := old.email;
      new.email_confirmed := old.email_confirmed;
      new.role := old.role;
      new.status := old.status;
      new.verified := old.verified;
      new.verified_at := old.verified_at;   new.verified_by := old.verified_by;
      new.suspended_at := old.suspended_at; new.suspended_reason := old.suspended_reason;
      new.suspended_by := old.suspended_by;
      new.rating := old.rating; new.rating_count := old.rating_count;
      new.avg_rating := old.avg_rating;
      new.sales_count := old.sales_count; new.purchases_count := old.purchases_count;
      new.joined := old.joined;
      new.created_at := old.created_at;
    end if;
  end if;

  -- campos de texto: tamanho e caracteres
  new.name  := public.clean_text(new.name, 100);
  if btrim(new.name) = '' then new.name := 'Usuário'; end if;
  new.city  := public.clean_text(new.city, 100);
  new.state := upper(left(regexp_replace(coalesce(new.state, ''), '[^A-Za-z]', '', 'g'), 2));
  new.bio   := public.clean_text(new.bio, 1000);
  new.phone := nullif(left(regexp_replace(coalesce(new.phone, ''), '[^0-9+() -]', '', 'g'), 20), '');
  new.initials := left(regexp_replace(coalesce(new.initials, ''), '[^[:alnum:]]', '', 'g'), 3);
  if new.color is null or new.color !~ '^#[0-9A-Fa-f]{6}$' then
    new.color := '#1B3B2C';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_profile_write on public.profiles;
create trigger trg_guard_profile_write
  before insert or update on public.profiles
  for each row execute function public.guard_profile_write();

-- Leitura pública só das colunas de vitrine. e-mail, telefone e dados de
-- moderação deixam de ser visíveis para anon/authenticated.
revoke select on public.profiles from anon, authenticated;
grant select (
  id, name, city, state, bio, rating, rating_count, avg_rating,
  sales_count, purchases_count, initials, color, verified, joined,
  created_at, role, status
) on public.profiles to anon, authenticated;

-- ============================================================
-- 3. ORDERS — navegador só cria pedido válido; nunca altera
-- ============================================================
drop policy if exists "Comprador ou vendedor pode atualizar pedido" on public.orders;
drop policy if exists "Comprador pode criar pedido" on public.orders;

create policy "orders_buyer_insert"
  on public.orders for insert
  with check (
    auth.uid() = buyer_id
    and exists (
      select 1 from public.products p
      where p.id = orders.product_id
        and p.seller_id::text = orders.seller_id
        and p.seller_id <> auth.uid()
        and p.status = 'ativo'
    )
  );

create or replace function public.guard_order_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  prod_price numeric;
begin
  if not public.is_client_write() then return new; end if;
  select p.price into prod_price from public.products p where p.id = new.product_id;
  new.created_at := now();
  new.data := coalesce(new.data, '{}'::jsonb) || jsonb_build_object(
    'id',          new.id,
    'productId',   new.product_id,
    'buyerId',     new.buyer_id,
    'sellerId',    new.seller_id,
    'price',       prod_price,
    'orderStatus', 'aguardando_envio',
    'trackingCode', null,
    'paymentReleasedAt', null
  );
  return new;
end;
$$;

drop trigger if exists trg_guard_order_insert on public.orders;
create trigger trg_guard_order_insert
  before insert on public.orders
  for each row execute function public.guard_order_insert();

-- ============================================================
-- 4. PAYMENT_INTENTS — só a Edge Function create-order (service_role) cria
-- ============================================================
drop policy if exists "payment_intents_buyer_insert" on public.payment_intents;

-- ============================================================
-- 5. OFFERS
-- ============================================================
create or replace function public.guard_offer_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  real_seller text;
begin
  if not public.is_client_write() then return new; end if;

  if tg_op = 'INSERT' then
    select p.seller_id::text into real_seller from public.products p where p.id = new.product_id;
    if real_seller is not null then
      new.seller_id := real_seller;           -- vendedor real do anúncio
    end if;
    if new.seller_id = auth.uid()::text then
      raise exception 'Não é possível fazer oferta no próprio anúncio';
    end if;
    new.data := coalesce(new.data, '{}'::jsonb)
      || jsonb_build_object(
           'status', 'pendente',
           'buyerId', new.buyer_id,
           'buyerName', (select pr.name from public.profiles pr where pr.id = new.buyer_id),
           'message', public.clean_text(new.data->>'message', 500));
    new.created_at := now();
  else
    new.id := old.id;
    new.product_id := old.product_id;
    new.buyer_id := old.buyer_id;
    new.seller_id := old.seller_id;
    new.created_at := old.created_at;
    -- só o vendedor aceita/recusa
    if (new.data->>'status') is distinct from (old.data->>'status')
       and (new.data->>'status') in ('aceita', 'recusada')
       and auth.uid()::text <> old.seller_id then
      raise exception 'Só o vendedor pode aceitar ou recusar a oferta';
    end if;
    -- vendedor não altera o valor proposto pelo comprador
    if auth.uid() <> old.buyer_id then
      new.data := jsonb_set(new.data, '{amount}', coalesce(old.data->'amount', 'null'::jsonb));
      new.data := jsonb_set(new.data, '{buyerId}', to_jsonb(old.buyer_id));
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_offer_write on public.offers;
create trigger trg_guard_offer_write
  before insert or update on public.offers
  for each row execute function public.guard_offer_write();

-- ============================================================
-- 6. PRODUCTS — campos de moderação/reserva só pelo servidor
-- ============================================================
create or replace function public.guard_product_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_client_write() then return new; end if;

  if new.status not in ('ativo', 'pausado', 'rascunho', 'vendido') then
    raise exception 'Status de anúncio inválido';
  end if;
  if new.price is null or new.price < 0 or new.price > 1000000
     or (new.price = 0 and new.status <> 'rascunho') then
    raise exception 'Preço inválido';
  end if;

  if tg_op = 'INSERT' then
    if new.id !~ '^[A-Za-z0-9_-]{1,60}$' then
      raise exception 'ID de anúncio inválido';
    end if;
    new.paused_by_admin := false;
    new.removed_at := null; new.removed_reason := null; new.removed_by := null;
    new.stock_reserved := false; new.reserved_until := null;
    new.sold_at := null;
    new.created_at := now();
  else
    new.id := old.id;
    new.seller_id := old.seller_id;
    new.created_at := old.created_at;
    new.paused_by_admin := old.paused_by_admin;
    new.removed_at := old.removed_at; new.removed_reason := old.removed_reason;
    new.removed_by := old.removed_by;
    new.stock_reserved := old.stock_reserved; new.reserved_until := old.reserved_until;
    new.sold_at := old.sold_at;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_product_write on public.products;
create trigger trg_guard_product_write
  before insert or update on public.products
  for each row execute function public.guard_product_write();

-- ============================================================
-- 7. RATINGS
-- ============================================================
drop policy if exists "ratings_buyer_insert" on public.ratings;

create policy "ratings_buyer_insert"
  on public.ratings for insert
  with check (
    auth.uid() = rater_id
    and exists (
      select 1 from public.orders o
      where o.id = ratings.order_id
        and o.buyer_id = auth.uid()
        and o.seller_id = ratings.rated_id::text
        and o.data->>'orderStatus' = 'concluido'
    )
  );

create or replace function public.update_seller_rating()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  perform set_config('app.trusted_write', 'on', true);
  update public.profiles
  set
    avg_rating   = (select round(avg(score)::numeric, 2) from public.ratings where rated_id = new.rated_id),
    rating_count = (select count(*) from public.ratings where rated_id = new.rated_id),
    sales_count  = (select count(*) from public.orders
                    where seller_id = new.rated_id::text and data->>'orderStatus' = 'concluido')
  where id = new.rated_id;
  perform set_config('app.trusted_write', 'off', true);
  return new;
end;
$$;

-- ============================================================
-- 8. DISPUTES — só comprador ou vendedor do pedido
-- ============================================================
drop policy if exists "disputes_buyer_insert" on public.disputes;

create policy "disputes_party_insert"
  on public.disputes for insert
  with check (
    auth.uid() = opened_by
    and status = 'aberta'
    and resolution is null
    and resolved_by is null
    and exists (
      select 1 from public.orders o
      where o.id = disputes.order_id
        and (o.buyer_id = auth.uid() or o.seller_id = auth.uid()::text)
    )
  );

-- reports: denúncia nasce aberta e sem resolução
drop policy if exists "reports_reporter_insert" on public.reports;
create policy "reports_reporter_insert"
  on public.reports for insert
  with check (
    auth.uid() = reporter_id
    and status = 'aberta'
    and resolution is null
    and resolved_by is null
  );

-- ============================================================
-- 9. QUESTIONS
-- ============================================================
create or replace function public.guard_question_write()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_client_write() then return new; end if;
  if public.is_admin() then return new; end if;

  if tg_op = 'INSERT' then
    select p.name into new.buyer_name from public.profiles p where p.id = auth.uid();
    new.text := public.clean_text(new.text, 1000);
    new.answer := null; new.answered_by := null; new.answered_at := null;
    new.created_at := now();
  else
    -- vendedor só responde
    new.id := old.id;
    new.product_id := old.product_id;
    new.buyer_id := old.buyer_id;
    new.buyer_name := old.buyer_name;
    new.text := old.text;
    new.created_at := old.created_at;
    new.answer := public.clean_text(new.answer, 1000);
    new.answered_by := auth.uid();
    new.answered_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_question_write on public.questions;
create trigger trg_guard_question_write
  before insert or update on public.questions
  for each row execute function public.guard_question_write();

-- funções de trigger não precisam ser chamáveis via API
revoke execute on function public.guard_profile_write()  from public, anon, authenticated;
revoke execute on function public.guard_order_insert()   from public, anon, authenticated;
revoke execute on function public.guard_offer_write()    from public, anon, authenticated;
revoke execute on function public.guard_product_write()  from public, anon, authenticated;
revoke execute on function public.guard_question_write() from public, anon, authenticated;
revoke execute on function public.update_seller_rating() from public, anon, authenticated;
