import { t } from 'i18next';
import { describe, expect, it } from 'vitest';
import '@/i18n';
import { S1, S2 } from '@/test/services';
import {
  NAVIGATION_AREAS,
  SERVICE_HOME_ROUTE,
  areaPath,
  resolveNavigation,
  serviceHomePath,
  serviceRoutes,
  switchServicePath,
} from './navigation';

describe('NAVIGATION_AREAS', () => {
  it('declara, en orden, Cuadrantes, Plantilla, Equidad y Servicio con su tramo de ruta', () => {
    expect(NAVIGATION_AREAS.map((area) => [area.id, area.segment])).toEqual([
      ['rosters', 'cuadrantes'],
      ['staff', 'plantilla'],
      ['equity', 'equidad'],
      ['service', 'servicio'],
    ]);
  });

  it('da a cada área su título desde i18n y un icono', () => {
    expect(NAVIGATION_AREAS.map((area) => t(area.titleKey))).toEqual([
      'Cuadrantes',
      'Plantilla',
      'Equidad',
      'Servicio',
    ]);
    for (const area of NAVIGATION_AREAS) {
      expect(area.icon).toBeDefined();
    }
  });
});

describe('resolveNavigation', () => {
  it.each([
    { pathname: `/${S1}/cuadrantes`, area: 'rosters', title: 'Cuadrantes' },
    { pathname: `/${S1}/plantilla`, area: 'staff', title: 'Plantilla' },
  ])('resuelve $pathname como el área $area, sin pestañas', ({ pathname, area, title }) => {
    const navigation = resolveNavigation(pathname);

    expect(navigation).toEqual({
      kind: 'area',
      serviceId: S1,
      area,
      titleKey: expect.any(String) as string,
      tabs: [],
    });
    expect(navigation.kind === 'area' && t(navigation.titleKey)).toBe(title);
  });

  it('resuelve una pestaña de Servicio como el área service con sus cuatro pestañas y sus rutas', () => {
    const navigation = resolveNavigation(`/${S1}/servicio/guardias`);

    expect(navigation).toMatchObject({ kind: 'area', serviceId: S1, area: 'service' });
    if (navigation.kind !== 'area') {
      throw new Error('Se esperaba un área');
    }
    expect(t(navigation.titleKey)).toBe('Servicio');
    expect(navigation.tabs.map((tab) => [tab.id, t(tab.labelKey), tab.to])).toEqual([
      ['perfiles', 'Perfiles', `/${S1}/servicio/perfiles`],
      ['mananas', 'Mañanas', `/${S1}/servicio/mananas`],
      ['guardias', 'Guardias', `/${S1}/servicio/guardias`],
      ['calendario', 'Calendario', `/${S1}/servicio/calendario`],
    ]);
  });

  it('resuelve una pestaña de Equidad como el área equity con «Acumulado anual» y «Periodo actual»', () => {
    const navigation = resolveNavigation(`/${S1}/equidad/periodo`);

    expect(navigation).toMatchObject({ kind: 'area', serviceId: S1, area: 'equity' });
    if (navigation.kind !== 'area') {
      throw new Error('Se esperaba un área');
    }
    expect(t(navigation.titleKey)).toBe('Equidad');
    expect(navigation.tabs.map((tab) => [tab.id, t(tab.labelKey), tab.to])).toEqual([
      ['anual', 'Acumulado anual', `/${S1}/equidad/anual`],
      ['periodo', 'Periodo actual', `/${S1}/equidad/periodo`],
    ]);
  });

  it('resuelve la ficha de un trabajador con la vuelta a Plantilla y sus cuatro pestañas', () => {
    const navigation = resolveNavigation(`/${S1}/plantilla/7/contrato`);

    expect(navigation).toMatchObject({
      kind: 'record',
      serviceId: S1,
      area: 'staff',
      record: 'worker',
      back: { to: `/${S1}/plantilla` },
    });
    if (navigation.kind !== 'record') {
      throw new Error('Se esperaba una ficha');
    }
    expect(t(navigation.titleKey)).toBe('Trabajador');
    expect(t(navigation.back.areaTitleKey)).toBe('Plantilla');
    expect(navigation.tabs.map((tab) => [tab.id, t(tab.labelKey), tab.to])).toEqual([
      ['datos', 'Datos y perfiles', `/${S1}/plantilla/7/datos`],
      ['contrato', 'Contrato y cuotas', `/${S1}/plantilla/7/contrato`],
      ['actividades', 'Actividades fijas', `/${S1}/plantilla/7/actividades`],
      ['equidad', 'Equidad', `/${S1}/plantilla/7/equidad`],
    ]);
  });

  it('resuelve la ficha de un periodo con la vuelta a Cuadrantes y sus dos pestañas', () => {
    const navigation = resolveNavigation(`/${S1}/cuadrantes/12/cuadrante`);

    expect(navigation).toMatchObject({
      kind: 'record',
      serviceId: S1,
      area: 'rosters',
      record: 'period',
      back: { to: `/${S1}/cuadrantes` },
    });
    if (navigation.kind !== 'record') {
      throw new Error('Se esperaba una ficha');
    }
    expect(t(navigation.titleKey)).toBe('Periodo');
    expect(t(navigation.back.areaTitleKey)).toBe('Cuadrantes');
    expect(navigation.tabs.map((tab) => [tab.id, t(tab.labelKey), tab.to])).toEqual([
      ['peticiones', 'Peticiones', `/${S1}/cuadrantes/12/peticiones`],
      ['cuadrante', 'Cuadrante', `/${S1}/cuadrantes/12/cuadrante`],
    ]);
  });

  it.each([
    `/${S1}/otra-cosa`,
    `/${S1}/servicio/turnos`,
    `/${S1}/plantilla/7/nominas`,
    `/${S1}/servicio/guardias/extra`,
    `/${S1}/plantilla/7/contrato/extra`,
    `/${S1}`,
  ])('resuelve %s como «other» con el servicio, porque no es una vista', (pathname) => {
    expect(resolveNavigation(pathname)).toEqual({ kind: 'other', serviceId: S1 });
  });

  it('resuelve la raíz como «other» sin servicio', () => {
    expect(resolveNavigation('/')).toEqual({ kind: 'other', serviceId: '' });
  });

  it.each([
    `/${S1}/servicio/guardias`,
    `/${S1}/cuadrantes`,
    `/${S1}/plantilla/7/contrato`,
    `/${S1}/otra-cosa`,
  ])('resuelve %s igual con una barra final', (pathname) => {
    expect(resolveNavigation(`${pathname}/`)).toEqual(resolveNavigation(pathname));
  });

  it.each([
    { pathname: `/${S1}/equidad`, expected: { kind: 'area', area: 'equity' } },
    { pathname: `/${S1}/servicio`, expected: { kind: 'area', area: 'service' } },
    { pathname: `/${S1}/plantilla/7`, expected: { kind: 'record', record: 'worker' } },
    { pathname: `/${S1}/cuadrantes/12`, expected: { kind: 'record', record: 'period' } },
  ])(
    'resuelve $pathname (que redirige a su primera pestaña) con su área o su ficha',
    ({ pathname, expected }) => {
      expect(resolveNavigation(pathname)).toMatchObject({ ...expected, serviceId: S1 });
    },
  );

  it('conserva el identificador de la ficha tal cual en las rutas de sus pestañas', () => {
    const navigation = resolveNavigation(`/${S1}/plantilla/ana%20g/datos`);

    expect(navigation).toMatchObject({ kind: 'record', record: 'worker' });
    expect(navigation.kind === 'record' && navigation.tabs[1]?.to).toBe(
      `/${S1}/plantilla/ana%20g/contrato`,
    );
  });
});

describe('areaPath', () => {
  it.each([
    { area: 'rosters', path: `/${S1}/cuadrantes` },
    { area: 'staff', path: `/${S1}/plantilla` },
    { area: 'equity', path: `/${S1}/equidad/anual` },
    { area: 'service', path: `/${S1}/servicio/perfiles` },
  ] as const)('lleva el área $area a $path (su primera pestaña si la tiene)', ({ area, path }) => {
    expect(areaPath(S1, area)).toBe(path);
  });
});

describe('switchServicePath', () => {
  it.each([
    {
      from: `/${S1}/servicio/guardias`,
      to: `/${S2}/servicio/guardias`,
      why: 'conserva la pestaña',
    },
    { from: `/${S1}/cuadrantes`, to: `/${S2}/cuadrantes`, why: 'conserva el área' },
    { from: `/${S1}/servicio/guardias/`, to: `/${S2}/servicio/guardias`, why: 'sin barra final' },
    { from: `/${S1}/plantilla/7/contrato`, to: `/${S2}/plantilla`, why: 'sale de la ficha' },
    { from: `/${S1}/cuadrantes/12/cuadrante`, to: `/${S2}/cuadrantes`, why: 'sale de la ficha' },
    { from: `/${S1}/otra-cosa`, to: `/${S2}/cuadrantes`, why: 'va a Cuadrantes' },
    { from: `/${S1}`, to: `/${S2}/cuadrantes`, why: 'va a Cuadrantes' },
  ])('lleva de $from a $to ($why)', ({ from, to }) => {
    expect(switchServicePath(from, S2)).toBe(to);
  });
});

describe('serviceRoutes', () => {
  it('genera desde el modelo las catorce vistas y las redirecciones a la primera pestaña', () => {
    expect(serviceRoutes()).toEqual([
      { kind: 'view', path: 'cuadrantes' },
      { kind: 'redirect', path: 'cuadrantes/:periodId', to: 'peticiones' },
      { kind: 'view', path: 'cuadrantes/:periodId/peticiones' },
      { kind: 'view', path: 'cuadrantes/:periodId/cuadrante' },
      { kind: 'view', path: 'plantilla' },
      { kind: 'redirect', path: 'plantilla/:workerId', to: 'datos' },
      { kind: 'view', path: 'plantilla/:workerId/datos' },
      { kind: 'view', path: 'plantilla/:workerId/contrato' },
      { kind: 'view', path: 'plantilla/:workerId/actividades' },
      { kind: 'view', path: 'plantilla/:workerId/equidad' },
      { kind: 'redirect', path: 'equidad', to: 'anual' },
      { kind: 'view', path: 'equidad/anual' },
      { kind: 'view', path: 'equidad/periodo' },
      { kind: 'redirect', path: 'servicio', to: 'perfiles' },
      { kind: 'view', path: 'servicio/perfiles' },
      { kind: 'view', path: 'servicio/mananas' },
      { kind: 'view', path: 'servicio/guardias' },
      { kind: 'view', path: 'servicio/calendario' },
    ]);
    expect(serviceRoutes().filter((route) => route.kind === 'view')).toHaveLength(14);
  });

  it('resuelve cada vista generada como un área o una ficha del modelo', () => {
    for (const route of serviceRoutes()) {
      const pathname = `/${S1}/${route.path.replace(/:\w+/, '7')}`;

      expect(resolveNavigation(pathname).kind).not.toBe('other');
    }
  });
});

describe('inicio de un servicio', () => {
  it('es Cuadrantes, como ruta relativa al servicio y como ruta completa', () => {
    expect(SERVICE_HOME_ROUTE).toBe('cuadrantes');
    expect(serviceHomePath(S2)).toBe(`/${S2}/cuadrantes`);
  });
});
