// Edge Function: POST /functions/v1/process-tracking
// Consulta rastreio de envios ativos e grava novos eventos.
// Chamada pelo cron do Supabase a cada hora.
// Respeita limites da API dos Correios quando configurada.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isServiceRoleRequest } from '../_shared/cors.ts';
import { getShippingProvider } from '../_shared/providers.ts';

const STALE_DAYS = 10; // envios sem movimento por N dias viram alerta no admin

Deno.serve(async (req) => {
  if (!isServiceRoleRequest(req)) {
    return Response.json({ error: 'Acesso negado' }, { status: 401 });
  }
  const sbAdmin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  // Busca pedidos com rastreio ativo (enviado mas não entregue)
  const { data: orders } = await sbAdmin
    .from('orders')
    .select('id, data')
    .not('data->>trackingCode', 'is', null)
    .not('data->>orderStatus', 'in', '("concluido","reembolsado","em_disputa")');

  if (!orders?.length) return Response.json({ checked: 0, newEvents: 0 });

  const shipping = getShippingProvider();
  let newEvents = 0;

  for (const order of orders) {
    const oData = order.data as Record<string, unknown>;
    const trackingCode = oData.trackingCode as string;
    if (!trackingCode) continue;

    try {
      const events = await shipping.trackPackage(trackingCode);

      for (const ev of events) {
        // Verifica se o evento já foi gravado (idempotência)
        const { count } = await sbAdmin
          .from('tracking_events')
          .select('*', { count: 'exact', head: true })
          .eq('order_id', order.id)
          .eq('status', ev.status)
          .eq('occurred_at', ev.occurredAt);

        if (!count) {
          await sbAdmin.from('tracking_events').insert({
            order_id: order.id,
            tracking_code: trackingCode,
            status: ev.status,
            raw_status: ev.rawStatus,
            occurred_at: ev.occurredAt,
          });
          newEvents++;

          // Enfileira e-mail de atualização
          await sbAdmin.from('email_jobs').insert({
            type: `tracking.${ev.status.toLowerCase()}`,
            recipient_email: oData.buyerEmail as string ?? 'buyer@fake.dev',
            subject: `Atualização do seu pedido — ${ev.rawStatus}`,
            html: `<p>Seu pedido <b>${order.id}</b>: ${ev.rawStatus}</p>`,
            text: `Pedido ${order.id}: ${ev.rawStatus}`,
            order_id: order.id,
          });
        }
      }

      // Verificar envio parado (sem eventos novos por STALE_DAYS dias)
      const { data: lastEvent } = await sbAdmin
        .from('tracking_events')
        .select('occurred_at')
        .eq('order_id', order.id)
        .order('occurred_at', { ascending: false })
        .limit(1)
        .single();

      if (lastEvent) {
        const daysSince = (Date.now() - new Date(lastEvent.occurred_at).getTime()) / 86_400_000;
        if (daysSince >= STALE_DAYS) {
          // Alerta no admin (via order_events)
          const { count: alertExists } = await sbAdmin
            .from('order_events').select('*', { count: 'exact', head: true })
            .eq('order_id', order.id).eq('type', 'tracking.stale_alert');
          if (!alertExists) {
            await sbAdmin.from('order_events').insert({
              order_id: order.id, type: 'tracking.stale_alert',
              actor_type: 'system',
              payload: { days_since_last_event: Math.floor(daysSince) },
            });
          }
        }
      }
    } catch (err) {
      console.error(`Tracking error for order ${order.id}:`, err);
    }
  }

  return Response.json({ checked: orders.length, newEvents });
});
