import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { ANA_ME, expect, mockFirebaseAuth, mockMe, mockPing, signIn, test } from './support/auth';

/** Servicio provisional («Servicio de ejemplo»): el único que puede ver un e2e. */
const EJ = '00000000-0000-4000-8000-000000000001';

const MOBILE = { name: 'móvil', width: 375, height: 812 } as const;
const DESKTOP = { name: 'escritorio', width: 1280, height: 800 } as const;
const VIEWPORTS = [MOBILE, DESKTOP] as const;

type Viewport = (typeof VIEWPORTS)[number];

/** Ancho del menú lateral desplegado y plegado (px). */
const SIDEBAR_WIDTH = 240;
const SIDEBAR_COLLAPSED_WIDTH = 64;

const AREAS = [
  { name: 'Cuadrantes', path: `/${EJ}/cuadrantes` },
  { name: 'Plantilla', path: `/${EJ}/plantilla` },
  { name: 'Equidad', path: `/${EJ}/equidad/anual` },
  { name: 'Servicio', path: `/${EJ}/servicio/perfiles` },
] as const;

const AREA_VIEWS = [
  'cuadrantes',
  'plantilla',
  'equidad/anual',
  'equidad/periodo',
  'servicio/perfiles',
  'servicio/mananas',
  'servicio/guardias',
  'servicio/calendario',
];

const RECORD_VIEWS = [
  'plantilla/7/datos',
  'plantilla/7/contrato',
  'plantilla/7/actividades',
  'plantilla/7/equidad',
  'cuadrantes/12/peticiones',
  'cuadrantes/12/cuadrante',
];

function isMobile(viewport: Viewport): boolean {
  return viewport.width < 768;
}

async function expectNoAxeViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .analyze();
  expect(results.violations).toEqual([]);
}

/** Simula Firebase Auth y el back e inicia sesión: se llega a los Cuadrantes del servicio de ejemplo. */
async function signInAsAna(page: Page): Promise<void> {
  await mockPing(page, 200, { message: 'pong', version: 'e2e' });
  await mockFirebaseAuth(page);
  await mockMe(page, 200, ANA_ME);
  await signIn(page);
  await expect(page).toHaveURL(`/${EJ}/cuadrantes`);
}

function banner(page: Page): Locator {
  return page.getByRole('banner');
}

function title(page: Page, name: string): Locator {
  return banner(page).getByRole('heading', { level: 1, name, exact: true });
}

function inProgress(page: Page): Locator {
  return page.getByRole('main').getByText('En progreso', { exact: true });
}

function userBlock(page: Page): Locator {
  return banner(page).getByRole('button', { name: /Servicio de ejemplo/ });
}

function mobilePanel(page: Page): Locator {
  return page.getByRole('dialog', { name: 'Menú principal' });
}

/**
 * Navegación principal tal y como la usa una persona: el menú lateral en escritorio y, en móvil,
 * el panel que abre «Abrir menú».
 */
async function openPrimaryNav(page: Page, viewport: Viewport): Promise<Locator> {
  if (!isMobile(viewport)) {
    return page.getByRole('complementary').getByRole('navigation', { name: 'Principal' });
  }
  await page.getByRole('button', { name: 'Abrir menú' }).click();
  await expect(mobilePanel(page)).toBeVisible();
  return mobilePanel(page).getByRole('navigation', { name: 'Principal' });
}

/** En móvil cierra el panel abierto con `openPrimaryNav`; en escritorio no hay nada que cerrar. */
async function closePrimaryNav(page: Page, viewport: Viewport): Promise<void> {
  if (isMobile(viewport)) {
    await page.keyboard.press('Escape');
    await expect(mobilePanel(page)).toBeHidden();
  }
}

/**
 * Alarga la vista para que sea más alta que la ventana: el marcador provisional cabe entero y no
 * habría nada que desplazar. El código se evalúa en la página (los e2e se compilan sin tipos DOM).
 */
async function makeViewTallerThanWindow(page: Page): Promise<void> {
  await page.evaluate(`(() => {
    const filler = document.createElement('p');
    filler.textContent = 'Contenido de una vista más alta que la ventana.';
    filler.style.height = '1500px';
    filler.style.flexShrink = '0';
    document.querySelector('main').append(filler);
  })()`);
}

for (const viewport of VIEWPORTS) {
  test.describe(`Navegación (${viewport.name}, ${String(viewport.width)} px)`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test.beforeEach(async ({ page }) => {
      await signInAsAna(page);
    });

    // (a)
    test('/ lleva a los Cuadrantes del servicio de ejemplo y las cuatro entradas navegan dentro de él y marcan la activa', async ({
      page,
    }) => {
      let pings = 0;
      page.on('request', (request) => {
        if (request.url().includes('/api/v1/ping')) {
          pings += 1;
        }
      });

      await page.goto('/');

      await expect(page).toHaveURL(`/${EJ}/cuadrantes`);
      await expect(title(page, 'Cuadrantes')).toBeVisible();
      await expect(inProgress(page)).toBeVisible();

      const nav = await openPrimaryNav(page, viewport);
      await expect(nav.getByRole('link')).toHaveText(AREAS.map((area) => area.name));
      for (const area of AREAS) {
        await expect(nav.getByRole('link', { name: area.name, exact: true })).toHaveAttribute(
          'href',
          area.path,
        );
      }
      await closePrimaryNav(page, viewport);

      for (const area of [AREAS[1], AREAS[2], AREAS[3], AREAS[0]]) {
        const menu = await openPrimaryNav(page, viewport);
        await menu.getByRole('link', { name: area.name, exact: true }).click();

        await expect(page).toHaveURL(area.path);
        await expect(title(page, area.name)).toBeVisible();
        await expect(inProgress(page)).toBeVisible();

        const menuAfter = await openPrimaryNav(page, viewport);
        await expect(menuAfter.locator('[aria-current="page"]')).toHaveText([area.name]);
        await closePrimaryNav(page, viewport);
      }

      // La página inicial no comprueba el API: eso queda para /estado.
      expect(pings).toBe(0);
      await expect(page.getByText(/^API:/)).toHaveCount(0);
    });

    test('el logo del menú lleva a los Cuadrantes del servicio', async ({ page }) => {
      await page.goto(`/${EJ}/servicio/calendario`);
      await expect(title(page, 'Servicio')).toBeVisible();

      const scope = isMobile(viewport) ? mobilePanel(page) : page.getByRole('complementary');
      await openPrimaryNav(page, viewport);
      const logo = scope.getByRole('link', { name: 'Turnix', exact: true });
      await expect(logo.getByRole('img', { name: 'Turnix' })).toBeVisible();
      await logo.click();

      await expect(page).toHaveURL(`/${EJ}/cuadrantes`);
      await expect(title(page, 'Cuadrantes')).toBeVisible();
    });

    // (b)
    for (const route of [
      '/11111111-1111-4111-8111-111111111111/cuadrantes',
      '/cualquier/ruta',
      '/cuadrantes',
    ]) {
      test(`${route} muestra «Página no encontrada» sin menú`, async ({ page }) => {
        await page.goto(route);

        await expect(
          page.getByRole('main').getByRole('heading', { level: 1, name: 'Página no encontrada' }),
        ).toBeVisible();
        await expect(page).toHaveURL(route);
        await expect(page.getByRole('main')).toHaveCount(1);
        await expect(banner(page)).toHaveCount(0);
        await expect(page.getByRole('navigation')).toHaveCount(0);
        await expect(page.getByRole('complementary')).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Abrir menú' })).toHaveCount(0);
        await expect(page.getByText('En progreso')).toHaveCount(0);
        await expect(page.getByRole('link', { name: 'Turnix', exact: true })).toHaveAttribute(
          'href',
          '/',
        );
        await expectNoAxeViolations(page);
      });
    }

    // (e)
    test('cada pestaña tiene su URL, y atrás, adelante, recargar y el enlace directo la mantienen', async ({
      page,
    }) => {
      await page.goto(`/${EJ}/servicio/perfiles`);
      const tabs = page.getByRole('navigation', { name: 'Pestañas de Servicio' });
      await expect(tabs.getByRole('link')).toHaveText([
        'Perfiles',
        'Mañanas',
        'Guardias',
        'Calendario',
      ]);
      await expect(tabs.locator('[aria-current="page"]')).toHaveText(['Perfiles']);

      await tabs.getByRole('link', { name: 'Guardias', exact: true }).click();

      await expect(page).toHaveURL(`/${EJ}/servicio/guardias`);
      await expect(tabs.locator('[aria-current="page"]')).toHaveText(['Guardias']);
      await expect(title(page, 'Servicio')).toBeVisible();

      await page.goBack();
      await expect(page).toHaveURL(`/${EJ}/servicio/perfiles`);
      await expect(tabs.locator('[aria-current="page"]')).toHaveText(['Perfiles']);

      await page.goForward();
      await expect(page).toHaveURL(`/${EJ}/servicio/guardias`);
      await page.reload();
      await expect(page).toHaveURL(`/${EJ}/servicio/guardias`);
      await expect(tabs.locator('[aria-current="page"]')).toHaveText(['Guardias']);

      await page.goto(`/${EJ}/servicio/calendario`);
      await expect(tabs.locator('[aria-current="page"]')).toHaveText(['Calendario']);

      await page.goto(`/${EJ}/equidad/anual`);
      const equityTabs = page.getByRole('navigation', { name: 'Pestañas de Equidad' });
      await expect(equityTabs.getByRole('link')).toHaveText(['Acumulado anual', 'Periodo actual']);
      await expect(equityTabs.locator('[aria-current="page"]')).toHaveText(['Acumulado anual']);

      await equityTabs.getByRole('link', { name: 'Periodo actual' }).click();
      await expect(page).toHaveURL(`/${EJ}/equidad/periodo`);
      await page.reload();
      await expect(page).toHaveURL(`/${EJ}/equidad/periodo`);
      await expect(equityTabs.locator('[aria-current="page"]')).toHaveText(['Periodo actual']);
    });

    test('Cuadrantes y Plantilla no tienen pestañas y la navegación nunca usa role="tablist"', async ({
      page,
    }) => {
      for (const area of ['cuadrantes', 'plantilla']) {
        await page.goto(`/${EJ}/${area}`);
        await expect(inProgress(page)).toBeVisible();

        await expect(page.getByRole('navigation', { name: /^Pestañas de/ })).toHaveCount(0);
      }
      await page.goto(`/${EJ}/servicio/perfiles`);
      await expect(page.getByRole('navigation', { name: /^Pestañas de/ })).toHaveCount(1);
      await expect(page.getByRole('tablist')).toHaveCount(0);
      await expect(page.getByRole('tab')).toHaveCount(0);
    });

    test('las rutas sin pestaña llevan a la primera sin romper el botón atrás', async ({
      page,
    }) => {
      for (const [from, to] of [
        [`/${EJ}`, `/${EJ}/cuadrantes`],
        [`/${EJ}/equidad`, `/${EJ}/equidad/anual`],
        [`/${EJ}/servicio`, `/${EJ}/servicio/perfiles`],
        [`/${EJ}/plantilla/7`, `/${EJ}/plantilla/7/datos`],
        [`/${EJ}/cuadrantes/12`, `/${EJ}/cuadrantes/12/peticiones`],
      ] as const) {
        await page.goto(from);

        await expect(page).toHaveURL(to);
        await expect(inProgress(page)).toBeVisible();
      }

      await page.goto(`/${EJ}/cuadrantes`);
      const nav = await openPrimaryNav(page, viewport);
      await nav.getByRole('link', { name: 'Servicio', exact: true }).click();
      await expect(page).toHaveURL(`/${EJ}/servicio/perfiles`);

      await page.goBack();

      await expect(page).toHaveURL(`/${EJ}/cuadrantes`);
      await expect(title(page, 'Cuadrantes')).toBeVisible();
    });

    // (f)
    test('la ficha de un trabajador muestra «← Plantilla», «Trabajador» y sus pestañas, no las del área', async ({
      page,
    }) => {
      await page.goto(`/${EJ}/plantilla/7/contrato`);

      await expect(title(page, 'Trabajador')).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      const back = banner(page).getByRole('link', { name: 'Volver a Plantilla' });
      await expect(back).toBeVisible();
      await expect(back).toHaveText('Plantilla');
      await expect(back.locator('svg')).toBeVisible();
      const tabs = page.getByRole('navigation', { name: 'Pestañas de Trabajador' });
      await expect(tabs.getByRole('link')).toHaveText([
        'Datos y perfiles',
        'Contrato y cuotas',
        'Actividades fijas',
        'Equidad',
      ]);
      await expect(tabs.locator('[aria-current="page"]')).toHaveText(['Contrato y cuotas']);
      await expect(page.getByRole('navigation', { name: /^Pestañas de/ })).toHaveCount(1);

      const nav = await openPrimaryNav(page, viewport);
      await expect(nav.locator('[aria-current="page"]')).toHaveText(['Plantilla']);
      await closePrimaryNav(page, viewport);

      await tabs.getByRole('link', { name: 'Actividades fijas' }).click();
      await expect(page).toHaveURL(`/${EJ}/plantilla/7/actividades`);
      await expect(tabs.locator('[aria-current="page"]')).toHaveText(['Actividades fijas']);
      await expect(title(page, 'Trabajador')).toBeVisible();

      await back.click();

      await expect(page).toHaveURL(`/${EJ}/plantilla`);
      await expect(title(page, 'Plantilla')).toBeVisible();
      await expect(page.getByRole('navigation', { name: /^Pestañas de/ })).toHaveCount(0);
      await expect(banner(page).getByRole('link')).toHaveCount(0);
    });

    test('la ficha de un periodo muestra «← Cuadrantes», «Periodo» y sus pestañas', async ({
      page,
    }) => {
      await page.goto(`/${EJ}/cuadrantes/12/cuadrante`);

      await expect(title(page, 'Periodo')).toBeVisible();
      const back = banner(page).getByRole('link', { name: 'Volver a Cuadrantes' });
      await expect(back).toHaveText('Cuadrantes');
      const tabs = page.getByRole('navigation', { name: 'Pestañas de Periodo' });
      await expect(tabs.getByRole('link')).toHaveText(['Peticiones', 'Cuadrante']);
      await expect(tabs.locator('[aria-current="page"]')).toHaveText(['Cuadrante']);
      await expect(page.getByRole('navigation', { name: /^Pestañas de/ })).toHaveCount(1);

      await tabs.getByRole('link', { name: 'Peticiones' }).click();
      await expect(page).toHaveURL(`/${EJ}/cuadrantes/12/peticiones`);

      await back.click();

      await expect(page).toHaveURL(`/${EJ}/cuadrantes`);
      await expect(title(page, 'Cuadrantes')).toBeVisible();
      await expect(page.getByRole('navigation', { name: /^Pestañas de/ })).toHaveCount(0);
    });

    // (g)
    test('las catorce vistas muestran «En progreso»', async ({ page }) => {
      const views = [...AREA_VIEWS, ...RECORD_VIEWS];
      expect(views).toHaveLength(14);

      for (const view of views) {
        await page.goto(`/${EJ}/${view}`);

        await expect(page).toHaveURL(`/${EJ}/${view}`);
        await expect(inProgress(page)).toBeVisible();
        await expect(
          page.getByRole('main').getByText('Estamos construyendo esta pantalla.'),
        ).toBeVisible();
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      }
    });

    test('una ruta que no existe dentro del servicio muestra «Página no encontrada» dentro del layout', async ({
      page,
    }) => {
      for (const view of ['servicio/turnos', 'plantilla/7/nominas', 'otra-cosa']) {
        await page.goto(`/${EJ}/${view}`);

        await expect(
          page.getByRole('main').getByRole('heading', { level: 1, name: 'Página no encontrada' }),
        ).toBeVisible();
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
        await expect(banner(page)).toBeVisible();
        await expect(page.getByRole('navigation', { name: /^Pestañas de/ })).toHaveCount(0);
        await expect(inProgress(page)).toHaveCount(0);
      }

      const nav = await openPrimaryNav(page, viewport);
      await expect(nav.getByRole('link')).toHaveCount(4);
      await expect(nav.locator('[aria-current="page"]')).toHaveCount(0);
      await closePrimaryNav(page, viewport);
      await expectNoAxeViolations(page);
    });

    // (h)
    test('el menú del bloque muestra el Servicio y el nombre, no ofrece «Cambiar de servicio» y «Cerrar sesión» lleva al inicio de sesión', async ({
      page,
    }) => {
      const block = userBlock(page);
      await expect(block).toHaveAccessibleName(/Servicio de ejemplo/);
      await expect(block).toHaveAccessibleName(/Ana García/);
      // A la derecha de la barra superior.
      const blockBox = await block.boundingBox();
      expect((blockBox?.x ?? 0) + (blockBox?.width ?? 0)).toBeGreaterThan(viewport.width - 24);
      expect((blockBox?.x ?? 0) + (blockBox?.width ?? 0)).toBeLessThanOrEqual(viewport.width);

      await block.click();

      const menu = page.getByRole('menu');
      await expect(menu).toBeVisible();
      await expect(menu.getByText('Servicio de ejemplo')).toBeVisible();
      await expect(menu.getByText('Ana García')).toBeVisible();
      await expect(menu.getByText('Cambiar de servicio')).toHaveCount(0);
      await expect(menu.getByRole('menuitemradio')).toHaveCount(0);
      const menuBox = await menu.boundingBox();
      expect(menuBox?.x ?? -1).toBeGreaterThanOrEqual(0);
      expect((menuBox?.x ?? 0) + (menuBox?.width ?? 0)).toBeLessThanOrEqual(viewport.width);

      await menu.getByRole('menuitem', { name: 'Cerrar sesión' }).click();

      await expect(page.getByRole('heading', { level: 1, name: 'Accede a Turnix' })).toBeVisible();
      await expect(page).toHaveURL('/login');
    });

    test('el menú del bloque se abre con Intro y se cierra con Escape devolviendo el foco', async ({
      page,
    }) => {
      const block = userBlock(page);
      await block.focus();

      await page.keyboard.press('Enter');
      await expect(page.getByRole('menu')).toBeVisible();

      await page.keyboard.press('Escape');

      await expect(page.getByRole('menu')).toBeHidden();
      await expect(block).toBeFocused();
    });

    // (k)
    test.describe('con una ventana de 300 px de alto', () => {
      test.use({ viewport: { width: viewport.width, height: 300 } });

      test('la barra superior y las pestañas siguen visibles tras desplazar un contenido más alto que la ventana', async ({
        page,
      }) => {
        await page.goto(`/${EJ}/servicio/perfiles`);
        await expect(inProgress(page)).toBeVisible();
        const main = page.getByRole('main');
        await makeViewTallerThanWindow(page);
        const topBefore = (await inProgress(page).boundingBox())?.y ?? 0;

        await main.hover();
        await page.mouse.wheel(0, 600);

        // Se desplaza el contenido, no la página: la barra sigue pegada arriba.
        await expect
          .poll(async () => (await inProgress(page).boundingBox())?.y ?? 0)
          .toBeLessThan(topBefore);
        const bannerBox = await banner(page).boundingBox();
        expect(bannerBox?.y).toBe(0);
        await expect(banner(page)).toBeInViewport({ ratio: 1 });
        await expect(title(page, 'Servicio')).toBeInViewport();
        await expect(page.getByRole('navigation', { name: 'Pestañas de Servicio' })).toBeInViewport(
          { ratio: 1 },
        );
        await expect(inProgress(page)).not.toBeInViewport();
        await expectNoAxeViolations(page);
      });

      test('el contenido alto se puede desplazar solo con el teclado', async ({ page }) => {
        await page.goto(`/${EJ}/cuadrantes`);
        await expect(inProgress(page)).toBeVisible();
        const main = page.getByRole('main');
        await makeViewTallerThanWindow(page);
        const topBefore = (await inProgress(page).boundingBox())?.y ?? 0;

        await main.focus();
        await expect(main).toBeFocused();
        await page.keyboard.press('PageDown');

        await expect
          .poll(async () => (await inProgress(page).boundingBox())?.y ?? 0)
          .toBeLessThan(topBefore);
        await expect(banner(page)).toBeInViewport({ ratio: 1 });
      });
    });

    // (l)
    test('hay un único main y una navegación «Principal» con nombre distinto al de las pestañas', async ({
      page,
    }) => {
      await page.goto(`/${EJ}/servicio/perfiles`);
      await expect(inProgress(page)).toBeVisible();

      await expect(page.getByRole('main')).toHaveCount(1);
      await expect(banner(page)).toHaveCount(1);
      await expect(page.getByRole('navigation', { name: 'Pestañas de Servicio' })).toHaveCount(1);

      const nav = await openPrimaryNav(page, viewport);
      await expect(nav).toBeVisible();
      await expect(page.getByRole('navigation', { name: 'Principal' })).toHaveCount(1);
      // Con el panel abierto el resto queda oculto a los lectores de pantalla, pero sigue habiendo
      // un único main en la página.
      await expect(page.locator('main')).toHaveCount(1);
    });

    // (m)
    for (const view of ['cuadrantes', 'servicio/perfiles', 'plantilla/7/contrato']) {
      test(`${view} no tiene violaciones de accesibilidad detectables por axe`, async ({
        page,
      }) => {
        await page.goto(`/${EJ}/${view}`);
        await expect(inProgress(page)).toBeVisible();
        await expect(userBlock(page)).toHaveAccessibleName(/Ana García/);

        await expectNoAxeViolations(page);
      });
    }

    test('no tiene violaciones de axe con el menú del bloque de usuario abierto', async ({
      page,
    }) => {
      await page.goto(`/${EJ}/servicio/perfiles`);
      await expect(userBlock(page)).toHaveAccessibleName(/Ana García/);

      await userBlock(page).click();
      await expect(page.getByRole('menu')).toBeVisible();

      await expectNoAxeViolations(page);
    });
  });
}

test.describe(`Menú lateral (${DESKTOP.name}, ${String(DESKTOP.width)} px)`, () => {
  test.use({ viewport: { width: DESKTOP.width, height: DESKTOP.height } });

  test.beforeEach(async ({ page }) => {
    await signInAsAna(page);
  });

  function sidebar(page: Page): Locator {
    return page.getByRole('complementary');
  }

  async function sidebarWidth(page: Page): Promise<number> {
    return (await sidebar(page).boundingBox())?.width ?? 0;
  }

  // (i) escritorio
  test('muestra el menú lateral fijo, con icono y texto en cada entrada, y no el botón «Abrir menú»', async ({
    page,
  }) => {
    await expect(sidebar(page)).toBeVisible();
    expect(await sidebarWidth(page)).toBe(SIDEBAR_WIDTH);
    const box = await sidebar(page).boundingBox();
    expect(box?.x).toBe(0);
    expect(box?.height).toBe(DESKTOP.height);
    const links = sidebar(page).getByRole('navigation', { name: 'Principal' }).getByRole('link');
    await expect(links).toHaveText(AREAS.map((area) => area.name));
    for (const link of await links.all()) {
      await expect(link.locator('svg')).toBeVisible();
      await expect(link.locator('span')).toBeVisible();
    }
    await expect(page.getByRole('button', { name: 'Abrir menú' })).toBeHidden();
    await expect(mobilePanel(page)).toHaveCount(0);

    // La barra superior y el contenido quedan a la derecha del menú.
    expect((await banner(page).boundingBox())?.x).toBe(SIDEBAR_WIDTH);
    expect((await page.getByRole('main').boundingBox())?.x).toBe(SIDEBAR_WIDTH);
  });

  // (c)
  test('aparece desplegado, se pliega a solo iconos y recuerda el estado al recargar', async ({
    page,
  }) => {
    const toggle = sidebar(page).getByRole('button', { name: 'Plegar menú' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const fullLogo = sidebar(page).getByRole('link', { name: 'Turnix', exact: true });
    await expect(fullLogo.locator('img')).toHaveCount(2);

    await toggle.click();

    const expand = sidebar(page).getByRole('button', { name: 'Desplegar menú' });
    await expect(expand).toHaveAttribute('aria-expanded', 'false');
    await expect.poll(() => sidebarWidth(page)).toBe(SIDEBAR_COLLAPSED_WIDTH);
    // El contenido ocupa el espacio liberado.
    await expect
      .poll(async () => (await page.getByRole('main').boundingBox())?.x)
      .toBe(SIDEBAR_COLLAPSED_WIDTH);
    expect((await page.getByRole('main').boundingBox())?.width).toBe(
      DESKTOP.width - SIDEBAR_COLLAPSED_WIDTH,
    );
    const links = sidebar(page).getByRole('navigation', { name: 'Principal' }).getByRole('link');
    await expect(links).toHaveCount(4);
    for (const [index, link] of (await links.all()).entries()) {
      await expect(link).toHaveAccessibleName(AREAS[index]?.name ?? '');
      await expect(link.locator('svg')).toBeVisible();
      // El texto queda solo para lectores de pantalla: no ocupa sitio junto al icono.
      expect((await link.locator('span').boundingBox())?.width ?? 0).toBeLessThanOrEqual(1);
    }
    await expect(fullLogo.locator('img')).toHaveCount(1);
    await expect(fullLogo.getByRole('img', { name: 'Turnix' })).toBeVisible();

    await page.reload();

    await expect(expand).toHaveAttribute('aria-expanded', 'false');
    expect(await sidebarWidth(page)).toBe(SIDEBAR_COLLAPSED_WIDTH);

    // Sigue plegado en otra área del servicio.
    await links.nth(2).click();
    await expect(page).toHaveURL(`/${EJ}/equidad/anual`);
    expect(await sidebarWidth(page)).toBe(SIDEBAR_COLLAPSED_WIDTH);

    await expand.click();

    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(() => sidebarWidth(page)).toBe(SIDEBAR_WIDTH);
    await expect(links.nth(2).locator('span')).toHaveText('Equidad');

    await page.reload();

    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(await sidebarWidth(page)).toBe(SIDEBAR_WIDTH);
  });

  // (d)
  test('plegado, se llega con el tabulador a «Servicio», se ve su nombre y con Intro se navega', async ({
    page,
  }) => {
    await sidebar(page).getByRole('button', { name: 'Plegar menú' }).click();
    await expect.poll(() => sidebarWidth(page)).toBe(SIDEBAR_COLLAPSED_WIDTH);
    // Tras recargar el foco empieza al principio del documento, como al abrir la aplicación.
    await page.reload();
    await expect(sidebar(page).getByRole('button', { name: 'Desplegar menú' })).toBeVisible();
    const service = sidebar(page).getByRole('link', { name: 'Servicio', exact: true });

    // Logo, Cuadrantes, Plantilla, Equidad y Servicio.
    for (let presses = 0; presses < 5; presses += 1) {
      await page.keyboard.press('Tab');
    }

    await expect(service).toBeFocused();
    await expect(service).not.toHaveCSS('box-shadow', 'none');
    const tooltip = page.locator('[data-side="right"]').filter({ hasText: 'Servicio' });
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('tooltip')).toHaveText('Servicio');
    // Junto al icono: a la derecha del menú plegado y a su altura.
    const tooltipBox = await tooltip.boundingBox();
    const linkBox = await service.boundingBox();
    expect(tooltipBox?.x ?? 0).toBeGreaterThanOrEqual((linkBox?.x ?? 0) + (linkBox?.width ?? 0));
    expect(tooltipBox?.x ?? 0).toBeLessThan(SIDEBAR_COLLAPSED_WIDTH + 32);
    expect(Math.abs((tooltipBox?.y ?? 0) - (linkBox?.y ?? 0))).toBeLessThan(linkBox?.height ?? 0);

    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(`/${EJ}/servicio/perfiles`);
    await expect(title(page, 'Servicio')).toBeVisible();
  });

  test('plegado, muestra el nombre de la entrada al pasar el ratón y desplegado no', async ({
    page,
  }) => {
    const equity = sidebar(page).getByRole('link', { name: 'Equidad', exact: true });
    await equity.hover();
    await expect(page.getByRole('link', { name: 'Equidad', exact: true })).toBeVisible();
    await expect(page.locator('[data-side="right"]')).toHaveCount(0);

    await sidebar(page).getByRole('button', { name: 'Plegar menú' }).click();
    await expect.poll(() => sidebarWidth(page)).toBe(SIDEBAR_COLLAPSED_WIDTH);
    await equity.hover();

    await expect(page.locator('[data-side="right"]').filter({ hasText: 'Equidad' })).toBeVisible();
    await expect(equity).toHaveAccessibleName('Equidad');
  });

  // (h) escritorio
  test('la barra muestra «Servicio de ejemplo» encima de «Ana García»', async ({ page }) => {
    const block = userBlock(page);
    const service = block.getByText('Servicio de ejemplo');
    const name = block.getByText('Ana García');
    await expect(service).toBeVisible();
    await expect(name).toBeVisible();

    const serviceBox = await service.boundingBox();
    const nameBox = await name.boundingBox();
    expect((serviceBox?.y ?? 0) + (serviceBox?.height ?? 0)).toBeLessThanOrEqual(nameBox?.y ?? 0);
    // El Servicio va destacado: más peso que el nombre.
    await expect(service).toHaveCSS('font-weight', '600');
    await expect(name).toHaveCSS('font-weight', '400');
    await expect(block.getByText('AG', { exact: true })).toBeVisible();
  });

  // (m) escritorio
  test('no tiene violaciones de axe con el menú plegado', async ({ page }) => {
    await page.goto(`/${EJ}/servicio/perfiles`);
    await expect(userBlock(page)).toHaveAccessibleName(/Ana García/);
    await sidebar(page).getByRole('button', { name: 'Plegar menú' }).click();
    await expect.poll(() => sidebarWidth(page)).toBe(SIDEBAR_COLLAPSED_WIDTH);

    await expectNoAxeViolations(page);

    // También con el nombre de una entrada a la vista.
    await sidebar(page).getByRole('link', { name: 'Equidad', exact: true }).focus();
    await expect(page.getByRole('tooltip')).toHaveText('Equidad');
    await expectNoAxeViolations(page);
  });
});

test.describe(`Panel del menú (${MOBILE.name}, ${String(MOBILE.width)} px)`, () => {
  test.use({ viewport: { width: MOBILE.width, height: MOBILE.height } });

  test.beforeEach(async ({ page }) => {
    await signInAsAna(page);
  });

  // (i) móvil
  test('no hay menú fijo: «Abrir menú» abre el panel con el logo y las cuatro entradas, y navegar lo cierra', async ({
    page,
  }) => {
    await expect(page.getByRole('complementary')).toBeHidden();
    await expect(page.getByRole('navigation', { name: 'Principal' })).toHaveCount(0);
    const opener = banner(page).getByRole('button', { name: 'Abrir menú' });
    await expect(opener).toBeVisible();
    // El contenido ocupa todo el ancho.
    expect((await page.getByRole('main').boundingBox())?.width).toBe(MOBILE.width);

    await opener.click();

    const panel = mobilePanel(page);
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('link', { name: 'Turnix', exact: true })).toBeVisible();
    const links = panel.getByRole('navigation', { name: 'Principal' }).getByRole('link');
    await expect(links).toHaveText(AREAS.map((area) => area.name));
    for (const link of await links.all()) {
      await expect(link.locator('svg')).toBeVisible();
      await expect(link.locator('span')).toBeVisible();
    }
    // Entra desde la izquierda, superpuesto, sin ocupar toda la pantalla.
    await expect.poll(async () => (await panel.boundingBox())?.x).toBe(0);
    const panelBox = await panel.boundingBox();
    expect(panelBox?.width ?? 0).toBeLessThan(MOBILE.width);
    expect(panelBox?.height).toBe(MOBILE.height);
    // El foco queda dentro del panel.
    await expect(panel.locator(':focus')).toHaveCount(1);

    await links.filter({ hasText: 'Equidad' }).click();

    await expect(page).toHaveURL(`/${EJ}/equidad/anual`);
    await expect(panel).toBeHidden();
    await expect(title(page, 'Equidad')).toBeVisible();
  });

  test('Escape y «Cerrar menú» cierran el panel sin cambiar de página y devuelven el foco a «Abrir menú»', async ({
    page,
  }) => {
    await page.goto(`/${EJ}/servicio/guardias`);
    const opener = banner(page).getByRole('button', { name: 'Abrir menú' });

    await opener.click();
    await expect(mobilePanel(page)).toBeVisible();
    await page.keyboard.press('Escape');

    await expect(mobilePanel(page)).toBeHidden();
    await expect(page).toHaveURL(`/${EJ}/servicio/guardias`);
    await expect(opener).toBeFocused();

    await opener.click();
    await expect(mobilePanel(page)).toBeVisible();
    await mobilePanel(page).getByRole('button', { name: 'Cerrar menú' }).click();

    await expect(mobilePanel(page)).toBeHidden();
    await expect(page).toHaveURL(`/${EJ}/servicio/guardias`);
    await expect(opener).toBeFocused();
  });

  test('el foco no sale del panel al tabular mientras está abierto', async ({ page }) => {
    await banner(page).getByRole('button', { name: 'Abrir menú' }).click();
    const panel = mobilePanel(page);
    await expect(panel).toBeVisible();

    for (let presses = 0; presses < 8; presses += 1) {
      await page.keyboard.press('Tab');
      await expect(panel.locator(':focus')).toHaveCount(1);
    }
  });

  // (h) móvil
  test('la barra muestra las iniciales «AG» en un botón que nombra el Servicio y al usuario', async ({
    page,
  }) => {
    const block = userBlock(page);
    await expect(block.getByText('AG', { exact: true })).toBeVisible();
    // El Servicio y el nombre quedan solo para lectores de pantalla: el botón es el círculo.
    await expect(block.getByText('Servicio de ejemplo')).toHaveCount(1);
    await expect(block.getByText('Ana García')).toHaveCount(1);
    expect((await block.locator('> span').first().boundingBox())?.width ?? 0).toBeLessThanOrEqual(
      1,
    );
    expect((await block.boundingBox())?.width ?? 0).toBeLessThanOrEqual(48);
    await expect(block).toHaveAccessibleName(/Servicio de ejemplo/);
    await expect(block).toHaveAccessibleName(/Ana García/);
  });

  // (j)
  test('las pestañas de una ficha van en una línea que se desplaza hasta «Equidad», sin desplazamiento horizontal de la página', async ({
    page,
  }) => {
    await page.goto(`/${EJ}/plantilla/7/datos`);
    const tabs = page.getByRole('navigation', { name: 'Pestañas de Trabajador' });
    const links = tabs.getByRole('link');
    await expect(links).toHaveCount(4);

    // Una sola línea: las cuatro a la misma altura.
    const tops = await Promise.all(
      (await links.all()).map(async (link) => Math.round((await link.boundingBox())?.y ?? -1)),
    );
    expect(new Set(tops).size).toBe(1);
    // No caben: la última queda fuera de la vista hasta desplazar las pestañas.
    const equity = tabs.getByRole('link', { name: 'Equidad', exact: true });
    await expect(equity).not.toBeInViewport({ ratio: 1 });

    await tabs.hover();
    await page.mouse.wheel(600, 0);
    await expect(equity).toBeInViewport({ ratio: 1 });
    await equity.click();

    await expect(page).toHaveURL(`/${EJ}/plantilla/7/equidad`);
    await expect(equity).toHaveAttribute('aria-current', 'page');
    for (const route of [`/${EJ}/plantilla/7/equidad`, `/${EJ}/servicio/perfiles`]) {
      await page.goto(route);
      await expect(inProgress(page)).toBeVisible();
      const overflow = await page.evaluate<{ scrollWidth: number; clientWidth: number }>(
        '({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth })',
      );
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);
      expect(overflow.clientWidth).toBe(MOBILE.width);
    }
  });

  test('en la ficha caben el botón del menú, la vuelta, el título y el bloque de usuario', async ({
    page,
  }) => {
    await page.goto(`/${EJ}/plantilla/7/contrato`);

    for (const element of [
      banner(page).getByRole('button', { name: 'Abrir menú' }),
      banner(page).getByRole('link', { name: 'Volver a Plantilla' }),
      title(page, 'Trabajador'),
      userBlock(page),
    ]) {
      await expect(element).toBeInViewport({ ratio: 1 });
    }
    expect((await banner(page).boundingBox())?.height).toBe(64);
  });

  // (m) móvil
  test('no tiene violaciones de axe con el panel abierto', async ({ page }) => {
    await page.goto(`/${EJ}/servicio/perfiles`);
    await expect(userBlock(page)).toHaveAccessibleName(/Ana García/);
    await banner(page).getByRole('button', { name: 'Abrir menú' }).click();
    await expect(mobilePanel(page)).toBeVisible();
    await expect.poll(async () => (await mobilePanel(page).boundingBox())?.x).toBe(0);

    await expectNoAxeViolations(page);
  });
});
