# DNS para e-mail transacional

Para enviar e-mails de `avisos@avisos.gimmegolf.com.br` sem cair no spam, você precisa criar 4 registros DNS no GoDaddy. São registros técnicos que provam que o Gimme tem autorização para enviar e-mails nesse domínio.

Faça isso **depois de criar a conta no Resend** — ele vai gerar os valores exatos de DKIM para você copiar.

---

## 1. SPF — diz quais servidores podem enviar e-mails pelo seu domínio

**Tipo:** TXT  
**Nome:** `avisos` (isso cria o subdomínio `avisos.gimmegolf.com.br`)  
**Valor:**
```
v=spf1 include:amazonses.com ~all
```
> O Resend usa a infra da AWS SES. Se o Resend fornecer outro domínio, substitua `amazonses.com` pelo valor que eles indicarem.

**TTL:** 1 hora

---

## 2. DKIM — assinatura digital de cada e-mail enviado

**Tipo:** TXT  
**Nome:** `resend._domainkey.avisos` (ou o nome que o Resend indicar)  
**Valor:** gerado automaticamente pelo Resend após criar o domínio na dashboard deles. Vai parecer com:
```
p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQ...
```
**TTL:** 1 hora

> Onde encontrar: Resend → Domains → `avisos.gimmegolf.com.br` → DNS Records

---

## 3. DMARC — política de o que fazer com e-mails suspeitos

**Tipo:** TXT  
**Nome:** `_dmarc.avisos`  
**Valor:**
```
v=DMARC1; p=quarantine; rua=mailto:contato@gimmegolf.com.br; adkim=s; aspf=s
```
**TTL:** 1 hora

Significado: e-mails suspeitos vão para o spam (`quarantine`). Relatórios chegam em `contato@gimmegolf.com.br`.

---

## 4. MX de retorno (bounce) — recebe as devoluções

**Tipo:** MX  
**Nome:** `avisos`  
**Valor:** endereço fornecido pelo Resend (algo como `feedback-smtp.us-east-1.amazonses.com`)  
**Prioridade:** 10  
**TTL:** 1 hora

---

## Como verificar

Depois de criar os registros e esperar de 15 minutos a 1 hora:

1. No dashboard do Resend: Domains → `avisos.gimmegolf.com.br` → clique em "Verify" — deve ficar verde.
2. Rode `node scripts/verificar-email.mjs` — deve imprimir `✅ E-mail enviado com sucesso!`.
3. Verifique se recebeu o e-mail de teste em `contato@gimmegolf.com.br`.

---

## Passo a passo no GoDaddy

1. Entre em dcc.godaddy.com → Meus Produtos → DNS ao lado de `gimmegolf.com.br`.
2. Clique em "Adicionar novo registro" para cada um dos 4 registros acima.
3. Use `avisos` como nome (não o domínio completo — o GoDaddy adiciona `.gimmegolf.com.br` automaticamente).
4. Salve e aguarde 15–60 minutos para propagar.
