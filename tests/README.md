# Testes automatizados do Gimme Golf

Três camadas, todas sem rede e sem tocar na produção:

| Camada | Onde | O que cobre | Comando |
|---|---|---|---|
| Regras estáticas | `tests/static/` | CSP sem `unsafe-inline`, nada de JS inline, `profiles` nunca com `select('*')`, RLS ligado em toda tabela, nenhuma política de escrita aberta, nenhum segredo no git, `?v=` do `app.js` aumentado quando ele muda, arquivos publicados | `npm run test:static` |
| Edge Functions | `tests/unit/` | validações, CORS, service role, provedores fake, `create-order` (login, reserva, anti-abuso, valores em centavos), fila de e-mail | `npm run test:functions` |
| Navegador (Playwright) | `tests/e2e/` | todas as telas abrem, lógica do `app.js` (busca, fitting, rastreio, comissão, sanitização), compra completa, cadastro de anúncio com foto, ofertas, perguntas, admin, login com Supabase simulado, XSS vindo do banco, versão celular | `npm run test:e2e` |

`npm test` roda tudo.

## Primeira vez na máquina

```bash
npm ci
npx playwright install chromium
npm test
```

Requer Node 22.18 ou mais novo.

## Por que nada chega à produção

- O site é servido localmente (`tests/support/static-server.mjs`).
- `tests/support/fixtures.ts` intercepta **toda** requisição do navegador. O Supabase recebe respostas falsas; Google, fontes e qualquer outro host são bloqueados.
- Em modo demonstração, se o app tentar gravar algo no Supabase (POST/PATCH/DELETE), o teste falha.
- Os testes de "usuário real" usam um usuário falso (`USUARIO_REAL`) que só existe no mock.
- As Edge Functions rodam com um cliente Supabase falso (`tests/unit/support/fake-supabase.mjs`) e `fetch` bloqueado.
- Erros de JavaScript na página (inclusive os que o `render()` engole e só manda para o console) reprovam o teste.

## No GitHub

`.github/workflows/testes-e-deploy.yml` roda os testes em todo PR e todo push. No `main`, o site só é publicado se tudo passar, depois que o GitHub Pages for configurado para publicar pelo GitHub Actions (Settings > Pages > Source: GitHub Actions).

## Escrevendo testes novos

- Importe `test` e `expect` de `../support/fixtures` (não direto do Playwright) para herdar as proteções.
- `app.open('#/rota')`, `app.loginDemo('joao')`, `app.go('#/outra')`, `app.store('STORE.orders')`.
- Para simular um usuário logado de verdade: `simularUsuarioReal(sb)` e `app.loginReal(USUARIO_REAL.email, USUARIO_REAL.senha)`; depois confira o que foi enviado em `sb.calls`.
- Marque com `@celular` no nome os testes que também devem rodar no tamanho de celular.
- Bug conhecido e ainda não corrigido: escreva o teste com `test.fixme` e um comentário; troque para `test` quando a correção entrar.
