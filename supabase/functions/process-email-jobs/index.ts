// Edge Function: POST /functions/v1/process-email-jobs
// Processa a fila de e-mails pendentes.
// Chamada pelo cron do Supabase (pg_cron) ou pelo painel /dev.
// Falha de envio NÃO impede a compra — apenas tenta novamente depois.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isServiceRoleRequest } from '../_shared/cors.ts';
import { getEmailProvider } from '../_shared/providers.ts';

const MAX_ATTEMPTS = 5;
const RETRY_DELAYS_MIN = [1, 5, 15, 60, 240]; // espera crescente entre tentativas

Deno.serve(async (req) => {
  if (!isServiceRoleRequest(req)) {
    return Response.json({ error: 'Acesso negado' }, { status: 401 });
  }
  const sbAdmin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  const now = new Date();

  // Busca jobs pendentes ou para retentar
  const { data: jobs } = await sbAdmin
    .from('email_jobs')
    .select('*')
    .in('status', ['pending', 'retry'])
    .lte('scheduled_at', now.toISOString())
    .lt('attempts', MAX_ATTEMPTS)
    .limit(50);

  if (!jobs?.length) return Response.json({ processed: 0 });

  const emailProvider = getEmailProvider();
  let processed = 0, failed = 0;

  for (const job of jobs) {
    try {
      const result = await emailProvider.send({
        to: job.recipient_email,
        toName: job.recipient_name,
        subject: job.subject,
        html: job.html,
        text: job.text ?? '',
        tags: { type: job.type, order_id: job.order_id ?? '' },
      });

      await sbAdmin.from('email_jobs').update({
        status: 'sent',
        attempts: job.attempts + 1,
        sent_at: now.toISOString(),
        last_error: null,
      }).eq('id', job.id);

      await sbAdmin.from('emails_enviados').insert({
        job_id: job.id,
        type: job.type,
        recipient_email: job.recipient_email,
        subject: job.subject,
        status: 'sent',
        external_id: result.externalId,
      });

      processed++;
    } catch (err) {
      const nextAttempt = job.attempts + 1;
      const delayMin = RETRY_DELAYS_MIN[Math.min(nextAttempt - 1, RETRY_DELAYS_MIN.length - 1)];
      const nextAt = new Date(Date.now() + delayMin * 60_000).toISOString();

      await sbAdmin.from('email_jobs').update({
        status: nextAttempt >= MAX_ATTEMPTS ? 'failed' : 'retry',
        attempts: nextAttempt,
        last_error: String(err),
        scheduled_at: nextAt,
      }).eq('id', job.id);

      console.error(`Email job ${job.id} falhou (tentativa ${nextAttempt}):`, err);
      failed++;
    }
  }

  return Response.json({ processed, failed });
});
