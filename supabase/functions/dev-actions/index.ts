// Edge Function: POST /functions/v1/dev-actions
// Painel de desenvolvimento — simula eventos dos provedores falsos.
// DESLIGADO em produção (APP_ENV=production).
// Ações: confirmar pagamento, recusar, expirar, avançar rastreio, enviar e-mail de teste.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  if (Deno.env.get('APP_ENV') === 'production') {
    return Response.json({ error: 'Painel de dev desabilitado em produção' }, { status: 403 });
  }

  const sbUser = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: req.headers.get('Authorization')! } } },
  );
  const { data: { user } } = await sbUser.auth.getUser();
  if (!user) return Response.json({ error: 'Não autenticado' }, { status: 401 });

  const sbAdmin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  // Verifica papel admin
  const { data: profile } = await sbAdmin.from('profiles').select('role').eq('id', user.id).single();
  if (profile?.role !== 'admin') return Response.json({ error: 'Acesso negado' }, { status: 403 });

  const body = await req.json() as { action: string; payload: Record<string, unknown> };

  switch (body.action) {

    case 'payment.confirm': {
      const { intentId } = body.payload as { intentId: string };
      const now = new Date().toISOString();

      // Atualiza o payment_intent
      const { data: intent } = await sbAdmin
        .from('payment_intents').update({ status: 'paid', paid_at: now }).eq('id', intentId)
        .select().single();

      if (!intent) return Response.json({ error: 'Intent não encontrado' }, { status: 404 });

      // Cria o pedido na tabela orders
      const orderId = `PED-${Math.floor(10000 + Math.random() * 89999)}`;
      await sbAdmin.from('orders').upsert({
        id: orderId,
        product_id: intent.product_id,
        buyer_id: intent.buyer_id,
        seller_id: intent.seller_id,
        data: {
          id: orderId,
          productId: intent.product_id,
          buyerId: intent.buyer_id,
          sellerId: intent.seller_id,
          price: intent.amount_cents / 100,
          freight: intent.freight_cents / 100,
          feeRate: intent.fee_rate,
          payment: 'PIX',
          orderStatus: 'aguardando_envio',
          date: now.slice(0, 10),
          intentId,
        },
      });

      // Marca produto como vendido
      await sbAdmin.from('products').update({ status: 'vendido', sold_at: now, stock_reserved: false }).eq('id', intent.product_id);

      // Registra evento
      await sbAdmin.from('order_events').insert({
        order_id: orderId, type: 'payment.confirmed', actor_type: 'system',
        payload: { intent_id: intentId, amount_cents: intent.amount_cents },
      });

      // Enfileira e-mail de pagamento confirmado
      await sbAdmin.from('email_jobs').insert([
        {
          type: 'payment.confirmed.buyer',
          recipient_email: 'buyer@fake.dev',
          subject: `Pagamento confirmado — Pedido ${orderId}`,
          html: `<p>Pedido <b>${orderId}</b> confirmado. O vendedor tem 3 dias úteis para despachar.</p>`,
          text: `Pedido ${orderId} confirmado.`,
          order_id: orderId,
        },
        {
          type: 'payment.confirmed.seller',
          recipient_email: 'seller@fake.dev',
          subject: `Nova venda — Pedido ${orderId}`,
          html: `<p>Você tem uma nova venda! Pedido <b>${orderId}</b>. Despache em até 3 dias úteis.</p>`,
          text: `Nova venda! Pedido ${orderId}.`,
          order_id: orderId,
        },
      ]);

      return Response.json({ ok: true, orderId }, { headers: corsHeaders });
    }

    case 'payment.fail': {
      const { intentId, reason } = body.payload as { intentId: string; reason?: string };
      await sbAdmin.from('payment_intents').update({ status: reason === 'expired' ? 'expired' : 'failed' }).eq('id', intentId);
      // Libera a reserva do produto
      const { data: intent } = await sbAdmin.from('payment_intents').select('product_id').eq('id', intentId).single();
      if (intent) await sbAdmin.from('products').update({ stock_reserved: false, reserved_until: null }).eq('id', intent.product_id);
      return Response.json({ ok: true }, { headers: corsHeaders });
    }

    case 'tracking.advance': {
      const { orderId, status } = body.payload as { orderId: string; status: string };
      const now = new Date().toISOString();
      await sbAdmin.from('tracking_events').insert({
        order_id: orderId, tracking_code: `FAKE${orderId}BR`,
        status, raw_status: status.replace(/_/g, ' ').toLowerCase(), occurred_at: now,
      });
      // Atualiza o pedido
      const newOrderStatus: Record<string, string> = {
        ENVIADO: 'enviado', EM_TRANSITO: 'em_transito',
        SAIU_PARA_ENTREGA: 'saiu_para_entrega', ENTREGUE: 'entregue',
        PROBLEMA_NA_ENTREGA: 'problema_entrega',
      };
      if (newOrderStatus[status]) {
        await sbAdmin.from('orders').update({
          data: sbAdmin.from('orders').select() // placeholder — atualizamos via RPC
        }).eq('id', orderId);
        // Workaround: buscar + atualizar o campo data
        const { data: order } = await sbAdmin.from('orders').select('data').eq('id', orderId).single();
        if (order) {
          const updated = { ...order.data as Record<string, unknown>, orderStatus: newOrderStatus[status] };
          await sbAdmin.from('orders').update({ data: updated }).eq('id', orderId);
        }
      }
      await sbAdmin.from('order_events').insert({
        order_id: orderId, type: `tracking.${status.toLowerCase()}`,
        actor_type: 'system', payload: { raw_status: status },
      });
      return Response.json({ ok: true }, { headers: corsHeaders });
    }

    case 'list.pending_payments': {
      const { data } = await sbAdmin
        .from('payment_intents').select('id, product_id, buyer_id, amount_cents, freight_cents, status, created_at, expires_at')
        .in('status', ['pending']).order('created_at', { ascending: false }).limit(50);
      return Response.json({ items: data }, { headers: corsHeaders });
    }

    case 'list.email_jobs': {
      const { data } = await sbAdmin
        .from('email_jobs').select('id, type, recipient_email, subject, status, created_at')
        .order('created_at', { ascending: false }).limit(100);
      return Response.json({ items: data }, { headers: corsHeaders });
    }

    case 'list.pending_orders': {
      const { data } = await sbAdmin
        .from('orders').select('id, data, created_at')
        .order('created_at', { ascending: false }).limit(50);
      return Response.json({ items: data }, { headers: corsHeaders });
    }

    case 'run.email_processor': {
      // Dispara o processador de e-mails agora (em vez de esperar o cron)
      const inner = await fetch(
        `${Deno.env.get('SUPABASE_URL')}/functions/v1/process-email-jobs`,
        { method: 'POST', headers: { Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` } },
      );
      return Response.json({ ok: inner.ok, status: inner.status }, { headers: corsHeaders });
    }

    default:
      return Response.json({ error: `Ação desconhecida: ${body.action}` }, { status: 400, headers: corsHeaders });
  }
});
