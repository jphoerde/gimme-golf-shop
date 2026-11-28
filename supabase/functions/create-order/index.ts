// Edge Function: POST /functions/v1/create-order
// Reserva o item, cria o payment_intent e devolve os dados de pagamento.
// Toda lógica de dinheiro fica aqui, nunca no navegador.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getPaymentProvider, getShippingProvider, assertProductionProviders } from '../_shared/providers.ts';

assertProductionProviders();

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const sbUser = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: req.headers.get('Authorization')! } } },
    );
    const { data: { user }, error: authErr } = await sbUser.auth.getUser();
    if (authErr || !user) return Response.json({ error: 'Não autenticado' }, { status: 401 });

    // Service role para operações privilegiadas (reserva atômica)
    const sbAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const body = await req.json() as {
      productId: string;
      shippingCode: string;      // 'padrao' | 'expresso'
      address: {
        name: string; street: string; city: string; state: string; zip: string;
      };
    };

    if (!body.productId || !body.shippingCode || !body.address) {
      return Response.json({ error: 'Campos obrigatórios faltando' }, { status: 400 });
    }

    // 1. Buscar produto e verificar disponibilidade
    const { data: product, error: prodErr } = await sbAdmin
      .from('products')
      .select('id, seller_id, status, price, data, stock_reserved, reserved_until')
      .eq('id', body.productId)
      .single();

    if (prodErr || !product) {
      return Response.json({ error: 'Produto não encontrado' }, { status: 404 });
    }
    if (product.status !== 'ativo') {
      return Response.json({ error: 'Produto não disponível' }, { status: 409 });
    }
    if (product.seller_id === user.id) {
      return Response.json({ error: 'Você não pode comprar o próprio anúncio' }, { status: 400 });
    }

    // Verificar se já está reservado por outra pessoa
    const isReserved =
      product.stock_reserved &&
      product.reserved_until &&
      new Date(product.reserved_until) > new Date();
    if (isReserved) {
      return Response.json({ error: 'Este item já está sendo comprado por outro usuário. Tente em alguns minutos.' }, { status: 409 });
    }

    // 2. Cotar frete
    const shipping = getShippingProvider();
    const shippingOptions = await shipping.quote({
      originCep: (product.data as Record<string, unknown>).origin_cep as string ?? '01310000',
      destinationCep: body.address.zip.replace(/\D/g, ''),
      weightG:    Number((product.data as Record<string, unknown>).weight_g) || 1000,
      lengthCm:   30, widthCm: 20, heightCm: 10,
    });
    const chosenOption = shippingOptions.find(o => o.code === body.shippingCode);
    if (!chosenOption) {
      return Response.json({ error: 'Opção de frete inválida' }, { status: 400 });
    }

    // 3. Calcular valores no servidor
    const { data: feeSettings } = await sbAdmin
      .from('settings').select('value').eq('key', 'fee_rate').single();
    const feeRate    = Number((feeSettings?.value as string) ?? '0.10');
    const priceCents = Math.round(product.price * 100);
    const freightCents = chosenOption.priceCents;
    const feeCents   = Math.round(priceCents * feeRate);
    const payoutCents = priceCents + freightCents - feeCents;

    // 4. Buscar perfil do comprador
    const { data: buyer } = await sbAdmin
      .from('profiles').select('name, email').eq('id', user.id).single();

    // 5. Reservar o produto atomicamente (15 minutos para pagar)
    const reservedUntil = new Date(Date.now() + 15 * 60_000).toISOString();
    await sbAdmin.from('products').update({
      stock_reserved: true,
      reserved_until: reservedUntil,
    }).eq('id', body.productId);

    // 6. Criar o payment_intent no banco
    const { data: { dispatchSettings } } = await sbAdmin
      .from('settings').select('value').eq('key', 'dispatch_days').single()
      .then(r => ({ data: { dispatchSettings: r.data } }));
    const { data: { protectionSettings } } = await sbAdmin
      .from('settings').select('value').eq('key', 'protection_hours').single()
      .then(r => ({ data: { protectionSettings: r.data } }));

    const { data: intent, error: intentErr } = await sbAdmin
      .from('payment_intents').insert({
        product_id: body.productId,
        buyer_id: user.id,
        seller_id: product.seller_id,
        amount_cents: priceCents,
        freight_cents: freightCents,
        fee_rate: feeRate,
        fee_cents: feeCents,
        payout_cents: payoutCents,
        status: 'pending',
        provider: Deno.env.get('PAYMENTS_PROVIDER') ?? 'fake',
        expires_at: reservedUntil,
        release_at: new Date(Date.now() + Number(protectionSettings?.value ?? 48) * 3_600_000).toISOString(),
      }).select().single();

    if (intentErr) throw intentErr;

    // 7. Criar cobrança no provedor de pagamento
    const payment = getPaymentProvider();
    const charge = await payment.createCharge({
      orderId: intent.id,
      buyerEmail: buyer?.email ?? user.email ?? '',
      buyerName: buyer?.name ?? '',
      amountCents: priceCents + freightCents,
      freightCents,
      feeCents,
      payoutCents,
      sellerId: product.seller_id,
      description: `Gimme Golf – ${(product.data as Record<string, unknown>).brand} ${(product.data as Record<string, unknown>).model}`,
      expiresInMinutes: 15,
    });

    // 8. Atualizar o intent com os dados da cobrança
    await sbAdmin.from('payment_intents').update({
      external_id: charge.externalId,
      pix_code: charge.pixCode,
      pix_qr_base64: charge.pixQrBase64,
      expires_at: charge.expiresAt,
      external_data: charge as unknown as Record<string, unknown>,
    }).eq('id', intent.id);

    // 9. Registrar evento no order_events
    await sbAdmin.from('order_events').insert({
      order_id: intent.id,
      type: 'checkout.initiated',
      actor_id: user.id,
      actor_type: 'buyer',
      payload: { product_id: body.productId, amount_cents: priceCents + freightCents },
    });

    return Response.json({
      intentId: intent.id,
      pixCode: charge.pixCode,
      pixQrBase64: charge.pixQrBase64,
      amountCents: priceCents + freightCents,
      expiresAt: charge.expiresAt,
      shipping: { label: chosenOption.label, priceCents: freightCents, estimatedDays: chosenOption.estimatedDays },
    }, { headers: corsHeaders });

  } catch (err) {
    console.error('create-order error:', err);
    return Response.json({ error: 'Erro interno' }, { status: 500, headers: corsHeaders });
  }
});
