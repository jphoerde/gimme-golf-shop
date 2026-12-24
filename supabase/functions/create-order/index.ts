// Edge Function: POST /functions/v1/create-order
// Reserva o item, cria o payment_intent e devolve os dados de pagamento.
// Toda lógica de dinheiro fica aqui, nunca no navegador.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getPaymentProvider, getShippingProvider, assertProductionProviders } from '../_shared/providers.ts';
import { corsHeaders, handleOptions, validateProductId, validateShippingCode, validateAddress } from '../_shared/cors.ts';

assertProductionProviders();

Deno.serve(async (req) => {
  const preflight = handleOptions(req);
  if (preflight) return preflight;
  const headers = corsHeaders(req);

  try {
    const sbUser = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: req.headers.get('Authorization')! } } },
    );
    const { data: { user }, error: authErr } = await sbUser.auth.getUser();
    if (authErr || !user) return Response.json({ error: 'Não autenticado' }, { status: 401, headers: headers });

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

    // Validar e sanitizar input
    let productId: string, shippingCode: string, address: ReturnType<typeof validateAddress>;
    try {
      productId    = validateProductId(body.productId);
      shippingCode = validateShippingCode(body.shippingCode);
      address      = validateAddress(body.address);
    } catch (e) {
      return Response.json({ error: (e as Error).message }, { status: 400, headers: headers });
    }

    // 1. Buscar produto e verificar disponibilidade
    const { data: product, error: prodErr } = await sbAdmin
      .from('products')
      .select('id, seller_id, status, price, data, stock_reserved, reserved_until')
      .eq('id', productId)
      .single();

    if (prodErr || !product) {
      return Response.json({ error: 'Produto não encontrado' }, { status: 404, headers: headers });
    }
    if (product.status !== 'ativo') {
      return Response.json({ error: 'Produto não disponível' }, { status: 409, headers: headers });
    }
    if (product.seller_id === user.id) {
      return Response.json({ error: 'Você não pode comprar o próprio anúncio' }, { status: 400, headers: headers });
    }

    // Verificar se já está reservado por outra pessoa
    const isReserved =
      product.stock_reserved &&
      product.reserved_until &&
      new Date(product.reserved_until) > new Date();
    if (isReserved) {
      return Response.json({ error: 'Este item já está sendo comprado por outro usuário. Tente em alguns minutos.' }, { status: 409, headers: headers });
    }

    // Limite anti-abuso: no máximo 5 checkouts pendentes por comprador na última hora
    // (impede travar anúncios de outras pessoas com reservas em série).
    const { count: recentIntents } = await sbAdmin
      .from('payment_intents')
      .select('id', { count: 'exact', head: true })
      .eq('buyer_id', user.id)
      .eq('status', 'pending')
      .gte('created_at', new Date(Date.now() - 3_600_000).toISOString());
    if ((recentIntents ?? 0) >= 5) {
      return Response.json({ error: 'Muitas tentativas de compra. Aguarde alguns minutos.' }, { status: 429, headers: headers });
    }

    // 2. Cotar frete
    const shipping = getShippingProvider();
    const shippingOptions = await shipping.quote({
      originCep: (product.data as Record<string, unknown>).origin_cep as string ?? '01310000',
      destinationCep: address.zip,
      weightG:    Number((product.data as Record<string, unknown>).weight_g) || 1000,
      lengthCm:   30, widthCm: 20, heightCm: 10,
    });
    const chosenOption = shippingOptions.find(o => o.code === shippingCode);
    if (!chosenOption) {
      return Response.json({ error: 'Opção de frete inválida' }, { status: 400, headers: headers });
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
    // A condição no próprio UPDATE garante que, se duas pessoas clicarem ao mesmo
    // tempo, só uma consegue a reserva.
    const reservedUntil = new Date(Date.now() + 15 * 60_000).toISOString();
    const nowIso = new Date().toISOString();
    const { data: reservedRows, error: reserveErr } = await sbAdmin.from('products').update({
      stock_reserved: true,
      reserved_until: reservedUntil,
    })
      .eq('id', productId)
      .eq('status', 'ativo')
      .or(`stock_reserved.is.null,stock_reserved.eq.false,reserved_until.is.null,reserved_until.lt.${nowIso}`)
      .select('id');
    if (reserveErr || !reservedRows || reservedRows.length === 0) {
      return Response.json({ error: 'Este item já está sendo comprado por outro usuário. Tente em alguns minutos.' }, { status: 409, headers: headers });
    }

    // 6. Criar o payment_intent no banco
    const { data: { dispatchSettings } } = await sbAdmin
      .from('settings').select('value').eq('key', 'dispatch_days').single()
      .then(r => ({ data: { dispatchSettings: r.data } }));
    const { data: { protectionSettings } } = await sbAdmin
      .from('settings').select('value').eq('key', 'protection_hours').single()
      .then(r => ({ data: { protectionSettings: r.data } }));

    const { data: intent, error: intentErr } = await sbAdmin
      .from('payment_intents').insert({
        product_id: productId,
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
        // Endereço validado acima; vai para o pedido só depois do pagamento.
        shipping: { address, code: chosenOption.code, label: chosenOption.label },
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
      payload: { product_id: productId, amount_cents: priceCents + freightCents },
    });

    return Response.json({
      intentId: intent.id,
      pixCode: charge.pixCode,
      pixQrBase64: charge.pixQrBase64,
      amountCents: priceCents + freightCents,
      expiresAt: charge.expiresAt,
      shipping: { label: chosenOption.label, priceCents: freightCents, estimatedDays: chosenOption.estimatedDays },
    }, { headers: headers });

  } catch (err) {
    console.error('create-order error:', err);
    return Response.json({ error: 'Erro interno' }, { status: 500, headers: headers });
  }
});
