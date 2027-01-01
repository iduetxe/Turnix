import { createContext, useContext } from 'react';
import type { ServiceSummary } from '@/api/services';

/** El Servicio de la URL (`/<uuid>/…`) y los servicios a los que el usuario tiene acceso. */
export type CurrentService = {
  service: ServiceSummary;
  services: ServiceSummary[];
};

export const CurrentServiceContext = createContext<CurrentService | null>(null);

/**
 * Servicio sobre el que se trabaja. Solo dentro de `ServiceScope` (las rutas `/<uuid>/…`). Toda
 * consulta con datos de un Servicio lleva su `service.id` en la clave de la query.
 */
export function useCurrentService(): CurrentService {
  const value = useContext(CurrentServiceContext);
  if (value === null) {
    throw new Error('useCurrentService must be used inside ServiceScope');
  }
  return value;
}
