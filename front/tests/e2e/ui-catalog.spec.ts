import AxeBuilder from '@axe-core/playwright';
import { ANA_ME, expect, mockFirebaseAuth, mockMe, mockPing, signIn, test } from './support/auth';

const VIEWPORTS = [
  { name: 'móvil', width: 375, height: 812 },
  { name: 'escritorio', width: 1280, height: 800 },
] as const;

for (const viewport of VIEWPORTS) {
  test.describe(`Catálogo de componentes (${viewport.name}, ${String(viewport.width)} px)`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    // El catálogo exige sesión: se simulan Firebase Auth y el back y se inicia sesión.
    test.beforeEach(async ({ page }) => {
      await mockPing(page, 200, { message: 'pong', version: 'e2e' });
      await mockFirebaseAuth(page);
      await mockMe(page, 200, ANA_ME);
      await signIn(page);
    });

    test('carga y no tiene violaciones de accesibilidad detectables por axe', async ({ page }) => {
      await page.goto('/catalogo-ui');
      await expect(
        page.getByRole('heading', { level: 1, name: 'Catálogo de componentes' }),
      ).toBeVisible();

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
        .analyze();

      expect(results.violations).toEqual([]);
    });

    test('muestra un foco visible cuando se llega a un botón con Tab', async ({ page }) => {
      await page.goto('/catalogo-ui');
      await page.getByLabel('Descripción de la petición (obligatorio)').focus();

      await page.keyboard.press('Tab');

      const button = page.getByRole('button', { name: 'Guardar' }).first();
      await expect(button).toBeFocused();
      // El anillo de foco de Tailwind (focus-visible:ring-2) se pinta con box-shadow.
      await expect(button).not.toHaveCSS('box-shadow', 'none');
    });
  });
}
