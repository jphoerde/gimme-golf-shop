// Implementação FALSA do EmailProvider para desenvolvimento.
// Grava o e-mail na tabela email_jobs (status=sent_fake) em vez de enviar.
// Visualize os e-mails em /dev/emails.
// Use EMAIL_PROVIDER=fake para desenvolvimento.

import type { EmailProvider, SendEmailParams, SendEmailResult } from './types.ts';

export class FakeEmailProvider implements EmailProvider {
  private supabaseUrl: string;
  private serviceKey: string;

  constructor(supabaseUrl: string, serviceKey: string) {
    this.supabaseUrl = supabaseUrl;
    this.serviceKey  = serviceKey;
  }

  async send(params: SendEmailParams): Promise<SendEmailResult> {
    const id = crypto.randomUUID();

    // Grava como enviado na tabela de log (a job já existe, aqui só loga)
    await fetch(`${this.supabaseUrl}/rest/v1/emails_enviados`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': this.serviceKey,
        'Authorization': `Bearer ${this.serviceKey}`,
        'Prefer': 'return=minimal',
      },
      body: JSON.stringify({
        type: params.tags?.type ?? 'unknown',
        recipient_email: params.to,
        subject: params.subject,
        status: 'fake',
        external_id: id,
      }),
    });

    console.log(`[email-fake] Para: ${params.to} | Assunto: ${params.subject}`);
    return { externalId: id, status: 'sent' };
  }
}

// Implementação REAL: Resend
// NÃO VERIFICADO CONTRA O PROVEDOR REAL.
// Documentação seguida: https://resend.com/docs/api-reference/emails/send-email (nov 2026)
// Rode scripts/verificar-email.mjs após configurar RESEND_API_KEY.
export class ResendEmailProvider implements EmailProvider {
  private apiKey: string;
  private from: string;

  constructor(apiKey: string, from: string) {
    this.apiKey = apiKey;
    this.from   = from;
  }

  async send(params: SendEmailParams): Promise<SendEmailResult> {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        from: this.from,
        to: params.toName ? `${params.toName} <${params.to}>` : params.to,
        subject: params.subject,
        html: params.html,
        text: params.text,
        reply_to: params.replyTo,
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Resend error ${res.status}: ${err}`);
    }

    const data = await res.json() as { id: string };
    return { externalId: data.id, status: 'sent' };
  }
}

export function createEmailProvider(
  supabaseUrl: string,
  serviceKey: string,
): EmailProvider {
  const provider = Deno.env.get('EMAIL_PROVIDER') ?? 'fake';
  if (provider === 'resend') {
    const apiKey = Deno.env.get('RESEND_API_KEY') ?? '';
    const from   = Deno.env.get('EMAIL_FROM') ?? 'avisos@avisos.gimmegolf.com.br';
    return new ResendEmailProvider(apiKey, from);
  }
  return new FakeEmailProvider(supabaseUrl, serviceKey);
}
