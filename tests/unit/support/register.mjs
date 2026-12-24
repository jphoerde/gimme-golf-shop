// Prepara o Node para importar as Edge Functions (escritas para Deno):
// - cria um objeto Deno falso (env + serve) antes de qualquer import;
// - redireciona o import de https://esm.sh/@supabase/supabase-js@2 para um
//   cliente Supabase falso, então nenhum teste fala com a rede.
import { register } from 'node:module';

const env = new Map();
globalThis.__denoEnv = env;
globalThis.__handlers = new Map();
globalThis.Deno = {
  env: {
    get: (k) => (env.has(k) ? env.get(k) : undefined),
    set: (k, v) => env.set(k, v),
    delete: (k) => env.delete(k),
  },
  serve: (handler) => {
    // Guarda o handler da função que está sendo importada agora.
    globalThis.__lastHandler = handler;
  },
};

// Rede bloqueada: qualquer fetch sem um stub instalado pelo teste falha.
globalThis.__fetchCalls = [];
globalThis.__fetchStub = null;
globalThis.fetch = async (url, init) => {
  globalThis.__fetchCalls.push({ url: String(url), init });
  if (globalThis.__fetchStub) return globalThis.__fetchStub(String(url), init);
  throw new Error(`Rede bloqueada nos testes: ${url}`);
};

register('./loader.mjs', import.meta.url);
