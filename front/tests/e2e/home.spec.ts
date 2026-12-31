import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const VIEWPORTS = [
  { name: 'móvil', width: 375, height: 812 },
  { name: 'escritorio', width: 1280, height: 800 },
] as const;

const PING_ROUTE = '**/api/v1/ping';
const CORS_HEADERS = { 'Access-Control-Allow-Origin': '*' };

/** Simula el API del back: nunca se llama al back real desde los e2e. */
async function mockPing(page: Page, status: number, body: unknown): Promise<void> {
  await page.unroute(PING_ROUTE);
  await page.route(PING_ROUTE, (route) =>
    route.fulfill({ status, headers: CORS_HEADERS, contentType: 'application/json', json: body }),
  );
}

for (const viewport of VIEWPORTS) {
  test.describe(`Página inicial (${viewport.name}, ${String(viewport.width)} px)`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test.beforeEach(async ({ page }) => {
      await mockPing(page, 200, { message: 'pong', version: 'e2e' });
    });

    test('declara el idioma español y el título Turnix', async ({ page }) => {
      await page.goto('/');

      await expect(page.locator('html')).toHaveAttribute('lang', 'es');
      await expect(page).toHaveTitle(/Turnix/);
    });

    test('muestra el encabezado Turnix y el entorno', async ({ page }) => {
      await page.goto('/');

      await expect(page.getByRole('heading', { level: 1, name: 'Turnix' })).toBeVisible();
      await expect(page.getByText('Entorno: e2e')).toBeVisible();
    });

    test('muestra «Página no encontrada» en una ruta profunda y su enlace lleva a la portada', async ({
      page,
    }) => {
      await page.goto('/cualquier/ruta');

      await expect(page).toHaveTitle(/Turnix/);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Página no encontrada' }),
      ).toBeVisible();

      await page.getByRole('link', { name: 'Volver al inicio' }).click();

      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Turnix' })).toBeVisible();
    });

    test('muestra la versión del API cuando responde pong', async ({ page }) => {
      await page.goto('/');

      await expect(page.getByRole('status')).toHaveText('API: pong (versión e2e)');
    });

    test('muestra el error de conexión cuando el API responde 500', async ({ page }) => {
      await mockPing(page, 500, { detail: 'Internal Server Error' });

      await page.goto('/');

      await expect(page.getByRole('status')).toHaveText('No se pudo conectar con el API');
      await expect(page.getByRole('heading', { level: 1, name: 'Turnix' })).toBeVisible();
    });

    test('muestra la cabecera con el enlace «Turnix» centrado', async ({ page }) => {
      await page.goto('/');

      const link = page.getByRole('banner').getByRole('link', { name: 'Turnix', exact: true });
      await expect(link).toBeVisible();
      const box = await link.boundingBox();
      expect(box).not.toBeNull();
      const linkCenter = (box?.x ?? 0) + (box?.width ?? 0) / 2;
      expect(Math.abs(linkCenter - viewport.width / 2)).toBeLessThanOrEqual(2);
    });

    test('mantiene la cabecera arriba al desplazarse por una página más alta que la ventana', async ({
      page,
    }) => {
      await page.goto('/catalogo-ui');
      const heading = page.getByRole('heading', { level: 1 });
      await expect(heading).toBeVisible();
      const pageBox = await page.locator('body').boundingBox();
      expect(pageBox?.height ?? 0).toBeGreaterThan(viewport.height);
      const headingTopBefore = (await heading.boundingBox())?.y ?? 0;

      await page.mouse.wheel(0, 600);

      await expect
        .poll(async () => (await heading.boundingBox())?.y ?? 0)
        .toBeLessThan(headingTopBefore);
      const bannerBox = await page.getByRole('banner').boundingBox();
      expect(bannerBox?.y).toBe(0);
      await expect(page.getByRole('banner')).toBeInViewport();
    });

    test('tiene exactamente un main en la portada y en «Página no encontrada»', async ({
      page,
    }) => {
      await page.goto('/');
      await expect(page.getByRole('main')).toHaveCount(1);
      await expect(page.getByRole('banner')).toHaveCount(1);

      await page.goto('/cualquier/ruta');
      await expect(page.getByRole('main')).toHaveCount(1);
      await expect(page.getByRole('banner')).toHaveCount(1);
    });

    test('declara el favicon /favicon.svg y se sirve como image/svg+xml', async ({ page }) => {
      await page.goto('/');

      await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', '/favicon.svg');
      const response = await page.request.get('/favicon.svg');
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toContain('image/svg+xml');
    });

    test('no tiene violaciones de accesibilidad detectables por axe', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('status')).toHaveText('API: pong (versión e2e)');

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
        .analyze();

      expect(results.violations).toEqual([]);
    });

    test('la página no encontrada no tiene violaciones de accesibilidad detectables por axe', async ({
      page,
    }) => {
      await page.goto('/cualquier/ruta');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
        .analyze();

      expect(results.violations).toEqual([]);
    });
  });
}
