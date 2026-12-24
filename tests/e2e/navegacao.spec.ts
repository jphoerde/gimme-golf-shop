// Roteiro de fumaça: todas as telas principais abrem sem erro.
import { test, expect } from '../support/fixtures';

const ERRO_TELA = 'Algo deu errado ao carregar esta tela';
const NAO_ENCONTRADA = 'Página não encontrada';

test.describe('telas públicas', () => {
  test('home carrega com produtos @celular', async ({ app, page }) => {
    await app.open('#/');
    await expect(page.locator('#app')).not.toContainText(ERRO_TELA);
    await expect(page.locator('article.pcard').first()).toBeVisible();
    await expect(page).toHaveTitle(/Gimme Golf/i);
  });

  const publicas = [
    '#/busca', '#/busca?cat=taco', '#/busca?cat=bola', '#/busca?cat=sapato',
    '#/produto/t001', '#/produto/b001', '#/fitting', '#/login', '#/cadastro',
    '#/como-funciona', '#/loja/joao',
  ];
  for (const rota of publicas) {
    test(`abre ${rota}`, async ({ app, page }) => {
      await app.open(rota);
      await expect(page.locator('#app')).not.toContainText(ERRO_TELA);
      await expect(page.locator('#app')).not.toContainText(NAO_ENCONTRADA);
    });
  }

  test('rota inexistente mostra "página não encontrada"', async ({ app, page }) => {
    await app.open('#/nao-existe');
    await expect(page.locator('#app')).toContainText(NAO_ENCONTRADA);
  });

  test('produto inexistente mostra "página não encontrada"', async ({ app, page }) => {
    await app.open('#/produto/zzz999');
    await expect(page.locator('#app')).toContainText(NAO_ENCONTRADA);
  });
});

test.describe('telas que exigem login', () => {
  for (const rota of ['#/favoritos', '#/compras', '#/checkout/t002', '#/vendedor', '#/perfil', '#/admin']) {
    test(`visitante em ${rota} vai para o login`, async ({ app, page }) => {
      await app.open(rota);
      await expect.poll(() => page.evaluate(() => location.hash)).toContain('#/login?next=');
    });
  }

  const comUsuario: Array<[string, string]> = [
    ['#/favoritos', 'joao'], ['#/compras', 'joao'], ['#/checkout/t002', 'joao'],
    ['#/vendedor', 'joao'], ['#/vendedor/anuncios', 'joao'], ['#/vendedor/cadastrar', 'joao'],
    ['#/vendedor/cadastrar/taco', 'joao'], ['#/vendedor/cadastrar/bola', 'joao'], ['#/vendedor/cadastrar/sapato', 'joao'],
    ['#/vendedor/vendas', 'joao'], ['#/vendedor/perguntas', 'joao'], ['#/vendedor/ofertas', 'joao'],
    ['#/perfil', 'joao'],
    ['#/admin', 'admin'], ['#/admin/pedidos', 'admin'], ['#/admin/anuncios', 'admin'],
    ['#/admin/usuarios', 'admin'], ['#/admin/moderacao', 'admin'],
    ['#/admin/financeiro', 'admin'], ['#/admin/auditoria', 'admin'],
  ];
  for (const [rota, user] of comUsuario) {
    test(`${user} abre ${rota}`, async ({ app, page }) => {
      await app.loginDemo(user);
      await app.go(rota);
      await expect(page.locator('#app')).not.toContainText(ERRO_TELA);
      await expect(page.locator('#app')).not.toContainText(NAO_ENCONTRADA);
    });
  }

  test('#/vendedor/perfil redireciona para #/perfil', async ({ app, page }) => {
    await app.loginDemo('joao');
    await app.go('#/vendedor/perfil');
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/perfil');
  });
});
