import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const VIEWPORTS = [
  { name: 'móvil', width: 375, height: 812 },
  { name: 'escritorio', width: 1280, height: 800 },
] as const;

for (const viewport of VIEWPORTS) {
  test.describe(`Página inicial (${viewport.name}, ${String(viewport.width)} px)`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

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

    test('sirve la aplicación en una ruta profunda', async ({ page }) => {
      await page.goto('/cualquier/ruta');

      await expect(page.getByRole('heading', { level: 1, name: 'Turnix' })).toBeVisible();
    });

    test('no tiene violaciones de accesibilidad detectables por axe', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
        .analyze();

      expect(results.violations).toEqual([]);
    });
  });
}
