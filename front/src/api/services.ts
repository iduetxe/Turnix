import { useQuery } from '@tanstack/react-query';

/**
 * Servicio al que el usuario tiene acceso. PROVISIONAL: se declara a mano solo mientras el
 * contrato no exponga los servicios del usuario; cuando exista el endpoint se importará de
 * `schema.gen.ts` (única excepción a «los tipos de la API no se redefinen»).
 */
export type ServiceSummary = {
  /** UUID del Servicio: el primer tramo de las rutas de trabajo (`/<id>/…`). */
  id: string;
  name: string;
};

/** Clave de la query de los servicios del usuario. */
export const MY_SERVICES_QUERY_KEY = ['services'] as const;

/** Fuente provisional: todo usuario con sesión tiene acceso a este único servicio ficticio. */
const PROVISIONAL_SERVICES: readonly ServiceSummary[] = [
  { id: '00000000-0000-4000-8000-000000000001', name: 'Servicio de ejemplo' },
];

/**
 * Servicios del usuario. PROVISIONAL: no hace ninguna petición; cuando exista el endpoint, esta
 * función pasará a llamarlo con el cliente de `api/` y nada más cambia para quien usa el hook.
 */
export function fetchMyServices(): Promise<ServiceSummary[]> {
  return Promise.resolve(PROVISIONAL_SERVICES.map((service) => ({ ...service })));
}

type UseMyServicesOptions = {
  /** Solo se pide con sesión iniciada (por defecto `true`). */
  enabled?: boolean;
};

/** Servicios a los que el usuario tiene acceso. Se descarta al cerrar sesión con el resto de queries. */
export function useMyServices({ enabled = true }: UseMyServicesOptions = {}) {
  return useQuery({
    queryKey: MY_SERVICES_QUERY_KEY,
    queryFn: fetchMyServices,
    enabled,
  });
}
