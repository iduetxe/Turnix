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

const VIEWPORTS = [
  { name: 'móvil', width: 375, height: 812 },
  { name: 'escritorio', width: 1280, height: 800 },
] as const;

const EXPIRED = 'Tu sesión ha caducado. Vuelve a iniciar sesión.';

async function expectNoAxeViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .analyze();
  expect(results.violations).toEqual([]);
}

function loginHeading(page: Page) {
  return page.getByRole('heading', { level: 1, name: 'Accede a Turnix' });
}

for (const viewport of VIEWPORTS) {
  test.describe(`Acceso (${viewport.name}, ${String(viewport.width)} px)`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test.beforeEach(async ({ page }) => {
      await mockPing(page, 200, { message: 'pong', version: 'e2e' });
    });

    test('lleva al login sin sesión y, tras entrar, a la ruta pedida con el saludo', async ({
      page,
    }) => {
      await mockFirebaseAuth(page);
      const authorizations = await mockMe(page, 200, ANA_ME);

      await page.goto('/catalogo-ui');
      await expect(loginHeading(page)).toBeVisible();
      await expect(page).toHaveURL(/\/login$/);

      await page.getByLabel('Email').fill(ANA.email);
      await page.getByLabel('Contraseña').fill(ANA.password);
      await page.getByRole('button', { name: 'Iniciar sesión' }).click();

      await expect(
        page.getByRole('heading', { level: 1, name: 'Catálogo de componentes' }),
      ).toBeVisible();
      await expect(page).toHaveURL(/\/catalogo-ui$/);
      await expect(page.getByRole('banner').getByText('Hola, Ana García')).toBeVisible();
      expect(authorizations[0]).toMatch(/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
    });

    test('muestra el error cuando las credenciales son incorrectas', async ({ page }) => {
      await mockFirebaseAuth(page);

      await page.goto('/login');
      await page.getByLabel('Email').fill(ANA.email);
      await page.getByLabel('Contraseña').fill('contraseña-incorrecta');
      await page.getByRole('button', { name: 'Iniciar sesión' }).click();

      await expect(page.getByRole('alert')).toHaveText('El email o la contraseña no son correctos');
      await expect(loginHeading(page)).toBeVisible();
    });

    test('muestra «Acceso no autorizado» con /me 403 y «Cerrar sesión» lleva al login', async ({
      page,
    }) => {
      await mockFirebaseAuth(page);
      await mockMe(page, 403, { type: 'about:blank', title: 'Forbidden', status: 403 });

      await signIn(page);

      await expect(
        page.getByRole('heading', { level: 1, name: 'Acceso no autorizado' }),
      ).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Turnix', exact: true })).toBeHidden();
      await expectNoAxeViolations(page);

      await page.getByRole('button', { name: 'Cerrar sesión' }).click();

      await expect(loginHeading(page)).toBeVisible();
    });

    test('vuelve al login con el aviso de sesión caducada cuando /me responde 401', async ({
      page,
    }) => {
      await mockFirebaseAuth(page);
      await mockMe(page, 401, { type: 'about:blank', title: 'Unauthorized', status: 401 });

      await signIn(page);

      await expect(loginHeading(page)).toBeVisible();
      await expect(page.getByRole('status')).toHaveText(EXPIRED);
    });

    test('«Cerrar sesión» desde la cabecera vuelve al login y / deja de ser accesible', async ({
      page,
    }) => {
      await mockFirebaseAuth(page);
      await mockMe(page, 200, ANA_ME);
      await signIn(page);
      await expect(page.getByText('Hola, Ana García')).toBeVisible();

      await page.getByRole('banner').getByRole('button', { name: 'Cerrar sesión' }).click();

      await expect(loginHeading(page)).toBeVisible();
      await expect(page.getByText(/Hola,/)).toBeHidden();
      await page.goto('/');
      await expect(loginHeading(page)).toBeVisible();
    });

    test('la recuperación de contraseña muestra la confirmación neutra', async ({ page }) => {
      const firebase = await mockFirebaseAuth(page);

      await page.goto('/login');
      await page.getByRole('link', { name: '¿Has olvidado tu contraseña?' }).click();
      await expect(
        page.getByRole('heading', { level: 1, name: '¿Has olvidado tu contraseña?' }),
      ).toBeVisible();
      await expectNoAxeViolations(page);
      await page.getByLabel('Email').fill('nadie@example.com');
      await page.getByRole('button', { name: 'Enviar enlace' }).click();

      await expect(page.getByRole('status')).toHaveText(
        'Si existe una cuenta con ese email, recibirás un enlace para elegir una contraseña nueva',
      );
      expect(firebase.calls).toContain('accounts:sendOobCode');
      await page.getByRole('link', { name: 'Volver al inicio de sesión' }).click();
      await expect(loginHeading(page)).toBeVisible();
    });

    test('no ofrece registro ni llama nunca a accounts:signUp', async ({ page }) => {
      const firebase = await mockFirebaseAuth(page);
      await mockMe(page, 200, ANA_ME);

      await page.goto('/login');
      await expect(loginHeading(page)).toBeVisible();
      await expect(page.getByText(/regist|crear cuenta/i)).toHaveCount(0);
      await signIn(page);

      expect(firebase.calls).not.toContain('accounts:signUp');
      expect(firebase.calls).toContain('accounts:signInWithPassword');
    });

    test('conserva la sesión al recargar', async ({ page }) => {
      await mockFirebaseAuth(page);
      await mockMe(page, 200, ANA_ME);
      await signIn(page);
      await page.goto('/catalogo-ui');
      await expect(
        page.getByRole('heading', { level: 1, name: 'Catálogo de componentes' }),
      ).toBeVisible();

      await page.reload();

      await expect(
        page.getByRole('heading', { level: 1, name: 'Catálogo de componentes' }),
      ).toBeVisible();
      await expect(page).toHaveURL(/\/catalogo-ui$/);
      await expect(page.getByText('Hola, Ana García')).toBeVisible();
    });

    test('mantiene el logo centrado con el saludo en la cabecera', async ({ page }) => {
      await mockFirebaseAuth(page);
      await mockMe(page, 200, ANA_ME);
      await signIn(page);
      await expect(page.getByText('Hola, Ana García')).toBeVisible();

      const link = page.getByRole('banner').getByRole('link', { name: 'Turnix', exact: true });
      const box = await link.boundingBox();
      const linkCenter = (box?.x ?? 0) + (box?.width ?? 0) / 2;
      expect(Math.abs(linkCenter - viewport.width / 2)).toBeLessThanOrEqual(2);
      const greetingBox = await page.getByText('Hola, Ana García').boundingBox();
      const buttonBox = await page
        .getByRole('banner')
        .getByRole('button', { name: 'Cerrar sesión' })
        .boundingBox();
      // Ni el saludo ni el botón se solapan con el logo.
      for (const other of [greetingBox, buttonBox]) {
        expect(other).not.toBeNull();
        const overlaps =
          (other?.x ?? 0) < (box?.x ?? 0) + (box?.width ?? 0) &&
          (other?.x ?? 0) + (other?.width ?? 0) > (box?.x ?? 0);
        expect(overlaps).toBe(false);
      }
    });

    test('no tiene violaciones de axe en /login ni en la portada con sesión', async ({ page }) => {
      await mockFirebaseAuth(page);
      await mockMe(page, 200, ANA_ME);

      await page.goto('/login');
      await expect(loginHeading(page)).toBeVisible();
      await expectNoAxeViolations(page);

      await page.getByLabel('Email').fill(ANA.email);
      await page.getByLabel('Contraseña').fill('contraseña-incorrecta');
      await page.getByRole('button', { name: 'Iniciar sesión' }).click();
      await expect(page.getByRole('alert')).toBeVisible();
      await expectNoAxeViolations(page);

      await signIn(page);
      await expect(page.getByText('Hola, Ana García')).toBeVisible();
      await expect(page.getByRole('status')).toHaveText('API: pong (versión e2e)');
      await expectNoAxeViolations(page);
    });
  });
}
