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

    test('se muestra sin cabecera ni menú, con el logo arriba como enlace al inicio', async ({
      page,
    }) => {
      await page.goto('/catalogo-ui');
      const heading = page.getByRole('heading', { level: 1, name: 'Catálogo de componentes' });
      await expect(heading).toBeVisible();

      await expect(page.getByRole('main')).toHaveCount(1);
      await expect(page.getByRole('banner')).toHaveCount(0);
      await expect(page.getByRole('navigation')).toHaveCount(0);
      await expect(page.getByRole('complementary')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Abrir menú' })).toHaveCount(0);
      const logo = page.getByRole('link', { name: 'Turnix', exact: true });
      await expect(logo).toBeVisible();
      await expect(logo).toHaveAttribute('href', '/');
      const logoBox = await logo.boundingBox();
      const headingBox = await heading.boundingBox();
      expect((logoBox?.y ?? 0) + (logoBox?.height ?? 0)).toBeLessThanOrEqual(headingBox?.y ?? 0);
    });

    test('muestra el marcador «En progreso» entre los componentes', async ({ page }) => {
      await page.goto('/catalogo-ui');

      const section = page.getByRole('region', { name: 'Marcador «En progreso»' });
      await expect(section.getByText('En progreso', { exact: true })).toBeVisible();
      await expect(section.getByText('Estamos construyendo esta pantalla.')).toBeVisible();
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
