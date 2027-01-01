import type { ReactNode } from 'react';
import { useParams } from 'react-router';
import { useMyServices } from '@/api/services';
import { CurrentServiceContext } from '@/app/useCurrentService';

/**
 * Publica como servicio actual el de la URL, como hace `ServiceScope`, pero sin pintar el layout:
 * para probar por separado las piezas que usan `useCurrentService()`. Va como elemento de una ruta
 * `/:serviceId/*` y necesita la opción `services` de `renderWithProviders`.
 */
export function CurrentServiceFromUrl({ children }: { children: ReactNode }) {
  const { serviceId } = useParams();
  const services = useMyServices().data ?? [];
  const service = services.find((item) => item.id === serviceId);
  if (service === undefined) {
    return null;
  }
  return (
    <CurrentServiceContext.Provider value={{ service, services }}>
      {children}
    </CurrentServiceContext.Provider>
  );
}
