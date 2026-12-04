// CORS restrito ao domínio de produção + localhost para dev.
// Nunca use '*' em rotas autenticadas.

const ALLOWED_ORIGINS = [
  'https://gimmegolf.com.br',
  'http://localhost:9999',
  'http://localhost:3000',
  'http://127.0.0.1:9999',
];

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Vary': 'Origin',
  };
}

export function handleOptions(req: Request): Response | null {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders(req) });
  }
  return null;
}

// Validação de input simples
export function validateProductId(id: unknown): string {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,50}$/.test(id)) {
    throw new Error('productId inválido');
  }
  return id;
}

export function validateCep(cep: unknown): string {
  if (typeof cep !== 'string') throw new Error('CEP inválido');
  const clean = cep.replace(/\D/g, '');
  if (clean.length !== 8) throw new Error('CEP deve ter 8 dígitos');
  return clean;
}

export function validateShippingCode(code: unknown): string {
  const allowed = ['padrao', 'expresso', '03220', '03298', '04510', '04014'];
  if (typeof code !== 'string' || !allowed.includes(code)) {
    throw new Error(`Código de frete inválido. Valores aceitos: ${allowed.join(', ')}`);
  }
  return code;
}

export function validateAddress(addr: unknown): {
  name: string; street: string; city: string; state: string; zip: string;
} {
  if (!addr || typeof addr !== 'object') throw new Error('Endereço inválido');
  const a = addr as Record<string, unknown>;
  const BR_STATES = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];
  if (typeof a.name !== 'string' || a.name.trim().length < 2) throw new Error('Nome inválido');
  if (typeof a.street !== 'string' || a.street.trim().length < 3) throw new Error('Rua inválida');
  if (typeof a.city !== 'string' || a.city.trim().length < 2) throw new Error('Cidade inválida');
  if (typeof a.state !== 'string' || !BR_STATES.includes(a.state)) throw new Error('Estado inválido');
  return {
    name: a.name.trim().slice(0, 100),
    street: a.street.trim().slice(0, 200),
    city: a.city.trim().slice(0, 100),
    state: a.state,
    zip: validateCep(a.zip),
  };
}

// Sanitiza strings: remove caracteres de controle, limita tamanho
export function sanitize(val: unknown, maxLen = 500): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').slice(0, maxLen).trim();
}

// Comparação em tempo constante (não vaza, pelo tempo de resposta, quantos
// caracteres do segredo estavam certos).
function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) {
    diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  }
  return diff === 0;
}

// Funções internas (processadores de fila, cron) só aceitam a service role key.
// A chave pública (anon) também é um JWT válido, então verify_jwt sozinho não basta.
export function isServiceRoleRequest(req: Request): boolean {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  return token.length > 0 && key.length > 0 && timingSafeEqual(token, key);
}
