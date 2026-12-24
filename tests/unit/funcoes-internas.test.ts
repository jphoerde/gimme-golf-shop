// Funções internas (fila de e-mail): só a service role key entra, e falha de
// envio agenda nova tentativa em vez de perder o e-mail.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore módulo JS de apoio
import { resetSb } from './support/fake-supabase.mjs';
import '../../supabase/functions/process-email-jobs/index.ts';

const handler = (globalThis as any).__lastHandler as (r: Request) => Promise<Response>;
const env = (globalThis as any).__denoEnv as Map<string, string>;
const g = globalThis as any;

const chamar = (auth?: string) => handler(new Request('https://x/functions/v1/process-email-jobs', { method: 'POST', headers: auth ? { Authorization: auth } : {} }));

beforeEach(() => {
  env.clear();
  env.set('SUPABASE_URL', 'https://fake.supabase.co');
  env.set('SUPABASE_SERVICE_ROLE_KEY', 'service-key-teste');
  g.__fetchStub = null;
  g.__fetchCalls.length = 0;
});

const JOB = { id: 'job-1', recipient_email: 'a@exemplo.invalid', recipient_name: 'A', subject: 'Pedido', html: '<p>x</p>', type: 'pedido.criado', order_id: 'o1', attempts: 0 };

describe('process-email-jobs', () => {
  test('sem a service role key: 401 e nada é lido', async () => {
    const sb = resetSb();
    assert.equal((await chamar()).status, 401);
    assert.equal((await chamar('Bearer chave-anon-publica')).status, 401);
    assert.equal(sb.log.length, 0);
  });

  test('fila vazia: processa 0', async () => {
    resetSb({ resolve: () => ({ data: [] }) });
    const r = await chamar('Bearer service-key-teste');
    assert.deepEqual(await r.json(), { processed: 0 });
  });

  test('envio fake grava como enviado', async () => {
    g.__fetchStub = async () => new Response(null, { status: 201 });
    const sb = resetSb({ resolve: (op: any) => (op.table === 'email_jobs' && op.action === 'select' ? { data: [JOB] } : { data: null }) });
    const r = await chamar('Bearer service-key-teste');
    assert.deepEqual(await r.json(), { processed: 1, failed: 0 });
    const upd = sb.log.find((o: any) => o.table === 'email_jobs' && o.action === 'update').payload;
    assert.equal(upd.status, 'sent');
    assert.equal(upd.attempts, 1);
    // O provedor fake só registra no próprio banco (URL do Supabase falso), nunca no Resend.
    assert.ok(g.__fetchCalls.every((c: any) => c.url.startsWith('https://fake.supabase.co/')));
  });

  test('falha de envio agenda nova tentativa; na 5ª vira failed', async () => {
    g.__fetchStub = async () => { throw new Error('fora do ar'); };
    let sb = resetSb({ resolve: (op: any) => (op.table === 'email_jobs' && op.action === 'select' ? { data: [JOB] } : { data: null }) });
    let r = await chamar('Bearer service-key-teste');
    assert.deepEqual(await r.json(), { processed: 0, failed: 1 });
    let upd = sb.log.find((o: any) => o.table === 'email_jobs' && o.action === 'update').payload;
    assert.equal(upd.status, 'retry');
    assert.ok(new Date(upd.scheduled_at).getTime() > Date.now());

    sb = resetSb({ resolve: (op: any) => (op.table === 'email_jobs' && op.action === 'select' ? { data: [{ ...JOB, attempts: 4 }] } : { data: null }) });
    r = await chamar('Bearer service-key-teste');
    upd = sb.log.find((o: any) => o.table === 'email_jobs' && o.action === 'update').payload;
    assert.equal(upd.status, 'failed');
    assert.equal(upd.attempts, 5);
  });
});
