import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { useMyServices, type ServiceSummary } from '@/api/services';
import { Button } from '@/components/Button';
import { AppShell } from './AppShell';
import { NotFoundPage } from './NotFoundPage';
import { PlainLayout } from './PlainLayout';
import { CurrentServiceContext, type CurrentService } from './useCurrentService';

/** Los UUID no distinguen mayúsculas de minúsculas. */
function findService(services: ServiceSummary[], serviceId: string): ServiceSummary | undefined {
  const wanted = serviceId.toLowerCase();
  return services.find((service) => service.id.toLowerCase() === wanted);
}

/**
 * Ámbito de un Servicio: elemento de la ruta `/:serviceId`. Comprueba que el primer tramo de la
 * URL es un servicio del usuario, lo publica con `useCurrentService()` y pinta el layout con menú
 * (`AppShell`). Si no lo es, muestra «Página no encontrada» sin distinguir «no existe» de «sin
 * acceso», igual que el `404` del back. La carga, el error y «Página no encontrada» van sin menú
 * (`PlainLayout`). Es solo UX: quien autoriza es el back en cada petición.
 */
export function ServiceScope() {
  const { t } = useTranslation();
  const { serviceId = '' } = useParams();
  const services = useMyServices();

  const current = useMemo<CurrentService | null>(() => {
    if (services.data === undefined) {
      return null;
    }
    const service = findService(services.data, serviceId);
    return service === undefined ? null : { service, services: services.data };
  }, [services.data, serviceId]);

  switch (services.status) {
    case 'pending':
      return (
        <PlainLayout>
          <div className="flex flex-1 items-center justify-center p-6">
            <p role="status" className="text-abyss">
              {t('services.loading')}
            </p>
          </div>
        </PlainLayout>
      );
    case 'error':
      return (
        <PlainLayout>
          <div className="mx-4 mt-4 flex max-w-xl flex-wrap items-center justify-between gap-3 rounded-xl border border-coral-border bg-coral px-4 py-3 sm:mx-auto sm:w-full">
            <p role="alert" className="text-sm text-coral-ink">
              {t('services.error')}
            </p>
            <Button variant="outline" size="sm" onClick={() => void services.refetch()}>
              {t('services.retry')}
            </Button>
          </div>
        </PlainLayout>
      );
    case 'success':
      return current === null ? (
        <PlainLayout>
          <NotFoundPage />
        </PlainLayout>
      ) : (
        <CurrentServiceContext.Provider value={current}>
          <AppShell />
        </CurrentServiceContext.Provider>
      );
  }
}
