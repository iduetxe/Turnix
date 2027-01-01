import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import {
  ANA,
  ANA_ME,
  expect,
  mockFirebaseAuth,
  mockMe,
  mockPing,
  signIn,
  test,
} from './support/auth';

const EJ = '00000000-0000-4000-8000-000000000001';

const VIEWPORTS = [
  { name: 'móvil', width: 375, height: 812 },
  { name: 'escritorio', width: 1280, height: 800 },
] as const;

async function expectNoAxeViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .analyze();
  expect(results.violations).toEqual([]);
}

/** Pantalla sin menú: ni barra superior, ni menú lateral, ni botón del panel; el logo lleva a `/`. */
async function expectNoMenu(page: Page): Promise<void> {
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.getByRole('banner')).toHaveCount(0);
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page.getByRole('complementary')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Abrir menú' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Turnix', exact: true })).toHaveAttribute(
    'href',
    '/',
  );
}

for (const viewport of VIEWPORTS) {
  test.describe(`Página de estado (${viewport.name}, ${String(viewport.width)} px)`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    // Todas las vistas exigen sesión: se simulan Firebase Auth y el back y se inicia sesión.
    test.beforeEach(async ({ page }) => {
      await mockPing(page, 200, { message: 'pong', version: 'e2e' });
      await mockFirebaseAuth(page);
      await mockMe(page, 200, ANA_ME);
      await signIn(page);
    });

    test('declara el idioma español y el título Turnix', async ({ page }) => {
      await page.goto('/estado');

      await expect(page.locator('html')).toHaveAttribute('lang', 'es');
      await expect(page).toHaveTitle(/Turnix/);
    });

    test('muestra el encabezado Turnix y el entorno', async ({ page }) => {
      await page.goto('/estado');

      await expect(page.getByRole('heading', { level: 1, name: 'Turnix' })).toBeVisible();
      await expect(page.getByText('Entorno: e2e')).toBeVisible();
    });

    test('muestra la versión del API cuando responde pong', async ({ page }) => {
      await page.goto('/estado');

      await expect(page.getByRole('status')).toHaveText('API: pong (versión e2e)');
    });

    test('muestra el error de conexión cuando el API responde 500', async ({ page }) => {
      await mockPing(page, 500, { detail: 'Internal Server Error' });

      await page.goto('/estado');

      await expect(page.getByRole('status')).toHaveText('No se pudo conectar con el API');
      await expect(page.getByRole('heading', { level: 1, name: 'Turnix' })).toBeVisible();
    });

    test('se muestra sin menú lateral ni barra superior, con el logo arriba como enlace al inicio', async ({
      page,
    }) => {
      await page.goto('/estado');
      const heading = page.getByRole('heading', { level: 1, name: 'Turnix' });
      await expect(heading).toBeVisible();

      await expectNoMenu(page);
      const logo = page.getByRole('link', { name: 'Turnix', exact: true });
      await expect(logo).toBeVisible();
      const logoBox = await logo.boundingBox();
      const headingBox = await heading.boundingBox();
      expect((logoBox?.y ?? 0) + (logoBox?.height ?? 0)).toBeLessThanOrEqual(headingBox?.y ?? 0);

      await logo.click();

      await expect(page).toHaveURL(`/${EJ}/cuadrantes`);
    });

    test('ningún menú de la aplicación tiene una entrada que lleve a /estado', async ({ page }) => {
      await page.goto(`/${EJ}/cuadrantes`);
      await expect(page.getByRole('main').getByText('En progreso')).toBeVisible();

      await expect(page.locator('a[href$="/estado"]')).toHaveCount(0);
    });

    test('muestra «Página no encontrada» sin menú en una ruta profunda y su enlace lleva al inicio', async ({
      page,
    }) => {
      await page.goto('/cualquier/ruta');

      await expect(page).toHaveTitle(/Turnix/);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Página no encontrada' }),
      ).toBeVisible();
      await expectNoMenu(page);

      await page.getByRole('link', { name: 'Volver al inicio' }).click();

      await expect(page).toHaveURL(`/${EJ}/cuadrantes`);
      await expect(page.getByRole('main').getByText('En progreso')).toBeVisible();
    });

    test('declara el favicon /favicon.svg y se sirve como image/svg+xml', async ({ page }) => {
      await page.goto('/estado');

      await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', '/favicon.svg');
      const response = await page.request.get('/favicon.svg');
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toContain('image/svg+xml');
    });

    test('no tiene violaciones de accesibilidad detectables por axe', async ({ page }) => {
      await page.goto('/estado');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('status')).toHaveText('API: pong (versión e2e)');

      await expectNoAxeViolations(page);
    });

    test('la página no encontrada no tiene violaciones de accesibilidad detectables por axe', async ({
      page,
    }) => {
      await page.goto('/cualquier/ruta');
      await expect(
        page.getByRole('heading', { level: 1, name: 'Página no encontrada' }),
      ).toBeVisible();

      await expectNoAxeViolations(page);
    });
  });

  test.describe(`Página de estado sin sesión (${viewport.name}, ${String(viewport.width)} px)`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('lleva al inicio de sesión y, tras entrar, a /estado', async ({ page }) => {
      await mockPing(page, 200, { message: 'pong', version: 'e2e' });
      await mockFirebaseAuth(page);
      await mockMe(page, 200, ANA_ME);

      await page.goto('/estado');
      await expect(page.getByRole('heading', { level: 1, name: 'Accede a Turnix' })).toBeVisible();
      await expect(page.getByText(/^Entorno:/)).toHaveCount(0);

      await page.getByLabel('Email').fill(ANA.email);
      await page.getByLabel('Contraseña').fill(ANA.password);
      await page.getByRole('button', { name: 'Iniciar sesión' }).click();

      await expect(page).toHaveURL('/estado');
      await expect(page.getByRole('status')).toHaveText('API: pong (versión e2e)');
    });
  });
}
