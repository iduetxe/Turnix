import type { ParseKeys } from 'i18next';
import { CalendarDays, Scale, Settings, Users, type LucideIcon } from 'lucide-react';

/**
 * Modelo declarativo de la navegación dentro de un Servicio (`/<uuid del servicio>/<área>/…`).
 * De él salen el menú lateral, las pestañas, el título, el modo ficha y las rutas, para que no
 * puedan desincronizarse. Añadir un área, una pestaña o una ficha es añadirla aquí.
 *
 * Los identificadores son de interfaz, no entidades del dominio: se habla de área (*area*) y de
 * ficha (*record*).
 */

/** Clave de traducción de `es.json`. */
type TranslationKey = ParseKeys;

/** Entradas del menú lateral. */
export type NavigationAreaId = 'rosters' | 'staff' | 'equity' | 'service';

/** Fichas: vistas de un elemento concreto de un área (un trabajador, un periodo). */
export type NavigationRecordId = 'worker' | 'period';

/** Pestaña declarada en el modelo. Su `id` es también su tramo de la URL. */
type TabDefinition = {
  id: string;
  labelKey: TranslationKey;
};

/** Ficha de un área: `<tramo del área>/<identificador>/<pestaña>`. */
type RecordDefinition = {
  id: NavigationRecordId;
  /** Nombre del parámetro de ruta con el identificador del elemento (un texto opaco). */
  param: string;
  /** Título genérico mientras no existan los datos del elemento. */
  titleKey: TranslationKey;
  tabs: readonly TabDefinition[];
};

export type NavigationArea = {
  id: NavigationAreaId;
  /** Tramo de la URL, tras el del Servicio. */
  segment: string;
  titleKey: TranslationKey;
  icon: LucideIcon;
  /** Pestañas del área (segundo y último nivel); vacío si no tiene. */
  tabs: readonly TabDefinition[];
  record?: RecordDefinition;
};

const AREAS: Record<NavigationAreaId, NavigationArea> = {
  rosters: {
    id: 'rosters',
    segment: 'cuadrantes',
    titleKey: 'navigation.areas.rosters',
    icon: CalendarDays,
    tabs: [],
    record: {
      id: 'period',
      param: 'periodId',
      titleKey: 'navigation.records.period',
      tabs: [
        { id: 'peticiones', labelKey: 'navigation.tabs.period.requests' },
        { id: 'cuadrante', labelKey: 'navigation.tabs.period.roster' },
      ],
    },
  },
  staff: {
    id: 'staff',
    segment: 'plantilla',
    titleKey: 'navigation.areas.staff',
    icon: Users,
    tabs: [],
    record: {
      id: 'worker',
      param: 'workerId',
      titleKey: 'navigation.records.worker',
      tabs: [
        { id: 'datos', labelKey: 'navigation.tabs.worker.profiles' },
        { id: 'contrato', labelKey: 'navigation.tabs.worker.contract' },
        { id: 'actividades', labelKey: 'navigation.tabs.worker.fixedActivities' },
        { id: 'equidad', labelKey: 'navigation.tabs.worker.equity' },
      ],
    },
  },
  equity: {
    id: 'equity',
    segment: 'equidad',
    titleKey: 'navigation.areas.equity',
    icon: Scale,
    tabs: [
      { id: 'anual', labelKey: 'navigation.tabs.equity.annual' },
      { id: 'periodo', labelKey: 'navigation.tabs.equity.period' },
    ],
  },
  service: {
    id: 'service',
    segment: 'servicio',
    titleKey: 'navigation.areas.service',
    icon: Settings,
    tabs: [
      { id: 'perfiles', labelKey: 'navigation.tabs.service.profiles' },
      { id: 'mananas', labelKey: 'navigation.tabs.service.mornings' },
      { id: 'guardias', labelKey: 'navigation.tabs.service.onCallShifts' },
      { id: 'calendario', labelKey: 'navigation.tabs.service.calendar' },
    ],
  },
};

/** Las entradas del menú lateral, en su orden. La primera es el inicio de un servicio. */
export const NAVIGATION_AREAS: readonly NavigationArea[] = [
  AREAS.rosters,
  AREAS.staff,
  AREAS.equity,
  AREAS.service,
];

/** Área de inicio de un servicio: a la que lleva `/<uuid>` y el logo del menú. */
const HOME_AREA: NavigationAreaId = 'rosters';

/** Pestaña ya resuelta para una ruta: su `to` incluye el servicio y, en una ficha, su identificador. */
export type NavigationTab = {
  id: string;
  labelKey: TranslationKey;
  to: string;
};

/** Lo que el layout necesita saber de una ruta: en qué área o ficha está y qué pestañas pintar. */
export type ResolvedNavigation =
  | {
      kind: 'area';
      serviceId: string;
      area: NavigationAreaId;
      titleKey: TranslationKey;
      tabs: NavigationTab[];
    }
  | {
      kind: 'record';
      serviceId: string;
      area: NavigationAreaId;
      record: NavigationRecordId;
      titleKey: TranslationKey;
      back: { to: string; areaTitleKey: TranslationKey };
      tabs: NavigationTab[];
    }
  /** Cualquier otra ruta del servicio: no es una vista del modelo. */
  | { kind: 'other'; serviceId: string };

function splitPath(pathname: string): string[] {
  return pathname.split('/').filter((segment) => segment !== '');
}

function joinPath(...segments: string[]): string {
  return `/${segments.join('/')}`;
}

function resolveTabs(tabs: readonly TabDefinition[], base: string): NavigationTab[] {
  return tabs.map((tab) => ({ id: tab.id, labelKey: tab.labelKey, to: `${base}/${tab.id}` }));
}

/**
 * Resuelve una ruta (`location.pathname`) contra el modelo. El primer tramo es el Servicio; los
 * identificadores de ficha son textos opacos y se conservan tal cual. Una barra final no cambia el
 * resultado.
 */
export function resolveNavigation(pathname: string): ResolvedNavigation {
  const [serviceId = '', areaSegment, second, third, ...rest] = splitPath(pathname);
  const other: ResolvedNavigation = { kind: 'other', serviceId };

  const area = NAVIGATION_AREAS.find((candidate) => candidate.segment === areaSegment);
  if (area === undefined || rest.length > 0) {
    return other;
  }

  const isAreaTab = area.tabs.some((tab) => tab.id === second);
  if (third === undefined && (second === undefined || isAreaTab)) {
    return {
      kind: 'area',
      serviceId,
      area: area.id,
      titleKey: area.titleKey,
      tabs: resolveTabs(area.tabs, joinPath(serviceId, area.segment)),
    };
  }

  const record = area.record;
  if (record === undefined || second === undefined || isAreaTab) {
    return other;
  }
  if (third !== undefined && !record.tabs.some((tab) => tab.id === third)) {
    return other;
  }
  return {
    kind: 'record',
    serviceId,
    area: area.id,
    record: record.id,
    titleKey: record.titleKey,
    back: { to: areaPath(serviceId, area.id), areaTitleKey: area.titleKey },
    tabs: resolveTabs(record.tabs, joinPath(serviceId, area.segment, second)),
  };
}

/** Ruta de entrada de un área en un servicio: su primera pestaña si la tiene. */
export function areaPath(serviceId: string, areaId: NavigationAreaId): string {
  return joinPath(serviceId, ...areaEntrySegments(AREAS[areaId]));
}

/**
 * Ruta equivalente en otro servicio. Conserva el área y la pestaña; desde una ficha va a su área
 * (el trabajador o el periodo no existen en el otro servicio) y, desde cualquier otra ruta, a
 * Cuadrantes.
 */
export function switchServicePath(pathname: string, targetServiceId: string): string {
  const navigation = resolveNavigation(pathname);
  switch (navigation.kind) {
    case 'area': {
      const [, ...areaSegments] = splitPath(pathname);
      return joinPath(targetServiceId, ...areaSegments);
    }
    case 'record':
      return areaPath(targetServiceId, navigation.area);
    case 'other':
      return serviceHomePath(targetServiceId);
  }
}

/** Inicio de un servicio: sus Cuadrantes. */
export function serviceHomePath(serviceId: string): string {
  return areaPath(serviceId, HOME_AREA);
}

/** Tramos de la ruta de entrada de un área, relativos al servicio. */
function areaEntrySegments(area: NavigationArea): string[] {
  const [firstTab] = area.tabs;
  return firstTab === undefined ? [area.segment] : [area.segment, firstTab.id];
}

/** Inicio de un servicio como ruta relativa a `/<uuid>` (para redirigir desde su ruta índice). */
export const SERVICE_HOME_ROUTE = areaEntrySegments(AREAS[HOME_AREA]).join('/');

/**
 * Ruta hija de `:serviceId`, relativa a él: una vista, o una redirección a la primera pestaña
 * (`to` es relativo a `path`).
 */
export type ServiceRoute =
  { kind: 'view'; path: string } | { kind: 'redirect'; path: string; to: string };

/** Una ruta con pestañas redirige a la primera y tiene una vista por pestaña; sin pestañas, es la vista. */
function routesWithTabs(path: string, tabs: readonly TabDefinition[]): ServiceRoute[] {
  const [firstTab] = tabs;
  if (firstTab === undefined) {
    return [{ kind: 'view', path }];
  }
  return [
    { kind: 'redirect', path, to: firstTab.id },
    ...tabs.map((tab): ServiceRoute => ({ kind: 'view', path: `${path}/${tab.id}` })),
  ];
}

/** Las rutas de dentro de un servicio, generadas del modelo: las monta `AppRoutes`. */
export function serviceRoutes(): ServiceRoute[] {
  return NAVIGATION_AREAS.flatMap((area) => [
    ...routesWithTabs(area.segment, area.tabs),
    ...(area.record === undefined
      ? []
      : routesWithTabs(`${area.segment}/:${area.record.param}`, area.record.tabs)),
  ]);
}
