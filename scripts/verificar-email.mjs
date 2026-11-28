#!/usr/bin/env node
// Verifica a integração com o Resend.
// Execute DEPOIS de ter RESEND_API_KEY configurado e o domínio verificado.
// NÃO VERIFICADO CONTRA O PROVEDOR REAL (conta não criada ainda).
// Documentação seguida: https://resend.com/docs/api-reference/emails/send-email (nov 2026)

import 'dotenv/config';

const KEY  = process.env.RESEND_API_KEY;
const FROM = process.env.EMAIL_FROM ?? 'avisos@avisos.gimmegolf.com.br';
const TO   = process.env.SUPPORT_EMAIL ?? 'contato@gimmegolf.com.br';

if (!KEY) {
  console.error('❌ RESEND_API_KEY não configurado em .env');
  process.exit(1);
}

console.log('\n=== Verificação Resend ===\n');

try {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` },
    body: JSON.stringify({
      from: FROM,
      to: TO,
      subject: '[Gimme Golf] Verificação do sistema de e-mail',
      html: '<p>Este é um e-mail de verificação do <b>Gimme Golf Shop</b>. Se você recebeu, o sistema está funcionando.</p>',
      text: 'Este é um e-mail de verificação do Gimme Golf Shop.',
    }),
  });

  const d = await r.json();

  if (r.ok) {
    console.log(`✅ E-mail enviado com sucesso! ID: ${d.id}`);
    console.log(`   De: ${FROM}`);
    console.log(`   Para: ${TO}`);
    console.log('\nSe recebeu o e-mail, configure EMAIL_PROVIDER=resend em .env.\n');
  } else {
    console.error(`❌ Falha ao enviar: HTTP ${r.status}`);
    console.error('   Resposta:', JSON.stringify(d));
    console.error('\nCausa provável: domínio não verificado no Resend ou chave inválida.');
    console.error('Verifique docs/email-dns.md para os registros DNS necessários.\n');
  }
} catch (e) {
  console.error('❌ Erro de rede:', e.message);
}
