// Criação de pedido no servidor, a partir de um pagamento confirmado.
//
// É o ÚNICO caminho para um pedido nascer: desde a migração 006 o navegador
// não escreve em `orders`. Chame só com o cliente service_role e só depois que
// o pagamento estiver confirmado: pelo webhook do gateway (com a assinatura já
// verificada) ou, em desenvolvimento, pelo painel /dev (dev-actions).
//
// Garantias:
// - valores (preço, frete, comissão) e endereço vêm do payment_intent, que a
//   Edge Function create-order calculou e validou no servidor;
// - um pagamento gera no máximo um pedido, mesmo com webhook repetido ou duas
//   chamadas ao mesmo tempo (o intent é "reivindicado" com UPDATE condicional);
// - o produto vira "vendido" junto, então não dá para vender o mesmo item duas vezes.

// deno-lint-ignore no-explicit-any
type SupabaseAdmin = { from(table: string): any };

export type CreateOrderResult =
  | { ok: true; orderId: string; created: boolean }
  | { ok: false; status: number; error: string };

type Shipping = {
  address?: { name?: string; street?: string; city?: string; state?: string; zip?: string };
  code?: string;
  label?: string;
};

/** PED- + 10 dígitos de fonte criptográfica (o antigo Math.random de 5 dígitos colidia fácil). */
export function newOrderId(): string {
  const n = crypto.getRandomValues(new Uint32Array(2));
  return 'PED-' + String(n[0] % 100000).padStart(5, '0') + String(n[1] % 100000).padStart(5, '0');
}

function cityKey(s: unknown): string {
  return String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export async function createOrderFromPaidIntent(
  sbAdmin: SupabaseAdmin,
  intentId: string,
  opts: { now?: Date } = {},
): Promise<CreateOrderResult> {
  const now = opts.now ?? new Date();
  const nowIso = now.toISOString();

  const { data: intent, error: intentErr } = await sbAdmin
    .from('payment_intents')
    .select('id, order_id, product_id, buyer_id, seller_id, amount_cents, freight_cents, fee_rate, status, shipping')
    .eq('id', intentId)
    .single();
  if (intentErr || !intent) return { ok: false, status: 404, error: 'Pagamento não encontrado' };

  // Webhook repetido: o pedido já existe, devolve o mesmo.
  if (intent.order_id) return { ok: true, orderId: intent.order_id, created: false };

  if (intent.status !== 'paid') {
    return { ok: false, status: 409, error: 'Pagamento ainda não confirmado' };
  }

  // Reivindica o intent: só uma chamada consegue gravar o order_id.
  const orderId = newOrderId();
  const { data: claimed, error: claimErr } = await sbAdmin
    .from('payment_intents')
    .update({ order_id: orderId, updated_at: nowIso })
    .eq('id', intentId)
    .eq('status', 'paid')
    .is('order_id', null)
    .select('id');
  if (claimErr) throw claimErr;
  if (!claimed || claimed.length === 0) {
    // Outra chamada venceu a corrida: devolve o pedido dela.
    const { data: again } = await sbAdmin
      .from('payment_intents').select('order_id').eq('id', intentId).single();
    if (again?.order_id) return { ok: true, orderId: again.order_id, created: false };
    return { ok: false, status: 409, error: 'Pagamento mudou de estado, tente de novo' };
  }

  const shipping = (intent.shipping ?? {}) as Shipping;
  const addr = shipping.address ?? {};

  // Entrega local só é opção quando comprador e vendedor estão na mesma cidade.
  const { data: seller } = await sbAdmin
    .from('profiles').select('city, state').eq('id', intent.seller_id).single();
  const localEligible = !!seller
    && cityKey(addr.city) !== '' && cityKey(addr.city) === cityKey(seller.city)
    && cityKey(addr.state) === cityKey(seller.state);

  const order = {
    id: orderId,
    productId: intent.product_id,
    buyerId: intent.buyer_id,
    sellerId: intent.seller_id,
    price: intent.amount_cents / 100,
    freight: intent.freight_cents / 100,
    feeRate: Number(intent.fee_rate),
    date: nowIso.slice(0, 10),
    addressName: addr.name ?? null,
    addressStreet: addr.street ?? null,
    addressCity: addr.city ?? null,
    addressState: addr.state ?? null,
    addressZip: addr.zip ?? null,
    shippingCode: shipping.code ?? null,
    payment: 'PIX',
    deliveryMethod: localEligible ? null : 'correios',
    localEligible,
    localType: null,
    trackingCode: null, trackingStatus: null, trackingRaw: null, trackingHistory: [],
    shippedAt: null, deliveredAt: null, lastCheckedAt: null,
    protectionDeadline: null, paymentReleasedAt: null, paymentReleaseReason: null,
    orderStatus: 'aguardando_envio',
    intentId,
  };

  const { error: orderErr } = await sbAdmin.from('orders').insert({
    id: orderId,
    product_id: intent.product_id,
    buyer_id: intent.buyer_id,
    seller_id: intent.seller_id,
    data: order,
  });
  if (orderErr) {
    // Desfaz a reivindicação para o próximo webhook tentar de novo.
    await sbAdmin.from('payment_intents').update({ order_id: null }).eq('id', intentId).eq('order_id', orderId);
    throw orderErr;
  }

  await sbAdmin.from('products')
    .update({ status: 'vendido', sold_at: nowIso, stock_reserved: false, reserved_until: null })
    .eq('id', intent.product_id);

  await sbAdmin.from('order_events').insert({
    order_id: orderId,
    type: 'payment.confirmed',
    actor_type: 'system',
    payload: { intent_id: intentId, amount_cents: intent.amount_cents + intent.freight_cents },
  });

  return { ok: true, orderId, created: true };
}
