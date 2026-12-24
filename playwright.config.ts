import { defineConfig, devices } from '@playwright/test';

// Testes de navegador do Gimme Golf.
// O site é servido localmente e TODA chamada de rede para fora (Supabase,
// Google, fontes) é interceptada em tests/support/fixtures.ts. Nada chega à
// produção: nenhum dado real é criado e nada é cobrado.
const PORT = 4173;

// Em máquinas sem o Chromium do Playwright (ex.: sandbox), aponte
// PW_CHROMIUM_PATH para outro binário do Chromium.
const localChromium = process.env.PW_CHROMIUM_PATH
  ? {
      executablePath: process.env.PW_CHROMIUM_PATH,
      args: ['--no-sandbox', '--no-zygote', '--use-gl=angle', '--use-angle=swiftshader', '--disable-gpu'],
    }
  : undefined;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 30_000,
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    serviceWorkers: 'block',
    launchOptions: localChromium,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], launchOptions: localChromium } },
    {
      name: 'celular',
      use: { ...devices['Pixel 7'], launchOptions: localChromium },
      // No celular roda só o roteiro principal (smoke) para não dobrar o tempo.
      grep: /@celular/,
    },
  ],
  webServer: {
    command: `node tests/support/static-server.mjs ${PORT}`,
    url: `http://127.0.0.1:${PORT}/index.html`,
    reuseExistingServer: !process.env.CI,
    timeout: 15_000,
  },
});
