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

const EJ = '00000000-0000-4000-8000-000000000001';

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

/** Bloque de usuario de la barra superior: su nombre accesible lleva el Servicio y el nombre. */
function userBlock(page: Page) {
  return page.getByRole('banner').getByRole('button', { name: /Servicio de ejemplo/ });
}

/** Pantalla sin menú: ni barra superior, ni menú lateral, ni botón del panel. */
async function expectNoMenu(page: Page): Promise<void> {
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.getByRole('banner')).toHaveCount(0);
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page.getByRole('complementary')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Abrir menú' })).toHaveCount(0);
}

for (const viewport of VIEWPORTS) {
  test.describe(`Acceso (${viewport.name}, ${String(viewport.width)} px)`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test.beforeEach(async ({ page }) => {
      await mockPing(page, 200, { message: 'pong', version: 'e2e' });
    });

    test('lleva al login sin sesión y, tras entrar, a la ruta pedida', async ({ page }) => {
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
      // Los datos del usuario se piden con el ID token en todas las rutas con sesión.
      await expect.poll(() => authorizations.length).toBeGreaterThan(0);
      expect(authorizations[0]).toMatch(/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
    });

    test('lleva al login sin sesión y, tras entrar, al servicio y la pestaña pedidos', async ({
      page,
    }) => {
      await mockFirebaseAuth(page);
      await mockMe(page, 200, ANA_ME);

      await page.goto(`/${EJ}/servicio/guardias`);
      await expect(loginHeading(page)).toBeVisible();
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByText('En progreso')).toHaveCount(0);

      await page.getByLabel('Email').fill(ANA.email);
      await page.getByLabel('Contraseña').fill(ANA.password);
      await page.getByRole('button', { name: 'Iniciar sesión' }).click();

      await expect(page).toHaveURL(`/${EJ}/servicio/guardias`);
      await expect(page.getByRole('link', { name: 'Guardias', exact: true })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(userBlock(page)).toHaveAccessibleName(/Servicio de ejemplo/);
    });

    test('tras entrar sin ruta pedida llega a los Cuadrantes del servicio con su nombre en la barra superior', async ({
      page,
    }) => {
      await mockFirebaseAuth(page);
      await mockMe(page, 200, ANA_ME);

      await signIn(page);

      await expect(page).toHaveURL(`/${EJ}/cuadrantes`);
      await expect(page.getByRole('main').getByText('En progreso')).toBeVisible();
      await expect(userBlock(page)).toHaveAccessibleName(/Servicio de ejemplo Ana García/);
      if (viewport.width >= 768) {
        await expect(userBlock(page).getByText('Ana García')).toBeVisible();
      } else {
        await expect(userBlock(page).getByText('AG', { exact: true })).toBeVisible();
        // El nombre completo queda solo para lectores de pantalla: no ocupa sitio en la barra.
        await expect(userBlock(page).getByText('Ana García')).toHaveCount(1);
        expect((await userBlock(page).boundingBox())?.width ?? 0).toBeLessThanOrEqual(48);
      }
    });

    test('lleva al inicio cuando se abre /login con la sesión iniciada', async ({ page }) => {
      await mockFirebaseAuth(page);
      await mockMe(page, 200, ANA_ME);
      await signIn(page);
      await expect(page).toHaveURL(`/${EJ}/cuadrantes`);

      await page.goto('/login');

      await expect(page).toHaveURL(`/${EJ}/cuadrantes`);
      await expect(loginHeading(page)).toHaveCount(0);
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
      await expect(page.getByRole('link', { name: 'Turnix', exact: true })).toBeVisible();
      await expectNoMenu(page);
      await expect(page.getByText('En progreso')).toHaveCount(0);
      await expectNoAxeViolations(page);

      await page.getByRole('button', { name: 'Cerrar sesión' }).click();

      await expect(loginHeading(page)).toBeVisible();
    });

    test('muestra el aviso con «Reintentar» dentro y fuera de un servicio cuando /me responde 500, y el menú sigue ofreciendo «Cerrar sesión»', async ({
      page,
    }) => {
      await mockFirebaseAuth(page);
      await mockMe(page, 500, { type: 'about:blank', title: 'Internal Server Error', status: 500 });

      await signIn(page);

      const alert = page.getByRole('main').getByRole('alert');
      await expect(alert).toHaveText('No se han podido cargar tus datos.', { timeout: 15_000 });
      await expect(
        page.getByRole('main').getByRole('button', { name: 'Reintentar' }),
      ).toBeVisible();
      await expect(userBlock(page)).not.toHaveAccessibleName(/Ana García/);
      await expectNoAxeViolations(page);

      await page.goto('/estado');
      await expect(page.getByRole('main').getByRole('alert')).toHaveText(
        'No se han podido cargar tus datos.',
        { timeout: 15_000 },
      );

      await page.goto(`/${EJ}/cuadrantes`);
      await userBlock(page).click();
      await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();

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

    test('«Cerrar sesión» desde el menú del bloque de usuario vuelve al login y / deja de ser accesible', async ({
      page,
    }) => {
      await mockFirebaseAuth(page);
      await mockMe(page, 200, ANA_ME);
      await signIn(page);
      await expect(userBlock(page)).toHaveAccessibleName(/Ana García/);

      await userBlock(page).click();
      await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();

      await expect(loginHeading(page)).toBeVisible();
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByText(/Ana García/)).toHaveCount(0);
      await expect(page.getByText(EXPIRED)).toHaveCount(0);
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

      await page.goto(`/${EJ}/equidad/periodo`);
      await expect(userBlock(page)).toHaveAccessibleName(/Ana García/);
      await page.reload();

      await expect(page).toHaveURL(`/${EJ}/equidad/periodo`);
      await expect(userBlock(page)).toHaveAccessibleName(/Ana García/);
    });

    test('muestra el logo de Turnix sobre el formulario, sin menú, en las pantallas de acceso', async ({
      page,
    }) => {
      await mockFirebaseAuth(page);

      for (const [route, title] of [
        ['/login', 'Accede a Turnix'],
        ['/recuperar-contrasena', '¿Has olvidado tu contraseña?'],
      ] as const) {
        await page.goto(route);
        const heading = page.getByRole('heading', { level: 1, name: title });
        await expect(heading).toBeVisible();

        await expectNoMenu(page);
        const logo = page.getByRole('link', { name: 'Turnix', exact: true });
        await expect(logo).toBeVisible();
        await expect(logo.getByRole('img', { name: 'Turnix' })).toBeVisible();
        const logoBox = await logo.boundingBox();
        const headingBox = await heading.boundingBox();
        expect((logoBox?.y ?? 0) + (logoBox?.height ?? 0)).toBeLessThanOrEqual(headingBox?.y ?? 0);
        // Centrado en la pantalla, como el formulario.
        const logoCenter = (logoBox?.x ?? 0) + (logoBox?.width ?? 0) / 2;
        expect(Math.abs(logoCenter - viewport.width / 2)).toBeLessThanOrEqual(2);
      }
    });

    test('no tiene violaciones de axe en /login ni en el inicio con sesión', async ({ page }) => {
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
      await expect(page).toHaveURL(`/${EJ}/cuadrantes`);
      await expect(page.getByRole('main').getByText('En progreso')).toBeVisible();
      await expect(userBlock(page)).toHaveAccessibleName(/Ana García/);
      await expectNoAxeViolations(page);
    });
  });
}
