// Edge Function: POST /functions/v1/shipping-quote
// Calcula opções de frete para um anúncio específico.
// Usuário autenticado chama no checkout.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getShippingProvider, assertProductionProviders } from '../_shared/providers.ts';
import { corsHeaders, handleOptions, validateProductId, validateCep } from '../_shared/cors.ts';

assertProductionProviders();

Deno.serve(async (req) => {
  const preflight = handleOptions(req);
  if (preflight) return preflight;
  const headers = corsHeaders(req);

  try {
    const sb = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: req.headers.get('Authorization')! } } },
    );

    const { data: { user }, error: authErr } = await sb.auth.getUser();
    if (authErr || !user) return Response.json({ error: 'Não autenticado' }, { status: 401, headers });

    const body = await req.json() as { productId: string; destinationCep: string };

    let productId: string, destinationCep: string;
    try {
      productId      = validateProductId(body.productId);
      destinationCep = validateCep(body.destinationCep);
    } catch (e) {
      return Response.json({ error: (e as Error).message }, { status: 400, headers });
    }

    const { data: product } = await sb
      .from('products').select('id, data, seller_id').eq('id', productId).single();

    if (!product) return Response.json({ error: 'Produto não encontrado' }, { status: 404, headers });

    const pData = product.data as Record<string, unknown>;
    const originCep = (pData.origin_cep as string | undefined) ?? '01310000';

    const shipping = getShippingProvider();
    const options = await shipping.quote({
      originCep,
      destinationCep,
      weightG:  Number(pData.weight_g)      || 1000,
      lengthCm: Number(pData.pkg_length_cm) || 30,
      widthCm:  Number(pData.pkg_width_cm)  || 20,
      heightCm: Number(pData.pkg_height_cm) || 10,
    });

    return Response.json({ options }, { headers });
  } catch (err) {
    console.error(err);
    return Response.json({ error: 'Erro interno' }, { status: 500, headers });
  }
});
