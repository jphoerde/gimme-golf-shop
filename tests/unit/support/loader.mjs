// Hook de resolução: troca imports remotos (esm.sh) pelo cliente falso local.
const FAKE = new URL('./fake-supabase.mjs', import.meta.url).href;

export async function resolve(specifier, context, next) {
  if (specifier.startsWith('https://esm.sh/@supabase/supabase-js')) {
    return { url: FAKE, shortCircuit: true };
  }
  if (specifier.startsWith('https://') || specifier.startsWith('http://')) {
    throw new Error(`Import remoto não permitido nos testes: ${specifier}`);
  }
  return next(specifier, context);
}
