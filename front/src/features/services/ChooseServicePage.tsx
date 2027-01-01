import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { useMyServices } from '@/api/services';
import { useSession } from '@/auth/useSession';
import { Button } from '@/components/Button';

type ChooseServicePageProps = {
  /** Ruta de inicio de un servicio (la decide el modelo de navegación de `app/`). */
  servicePath: (serviceId: string) => string;
};

/**
 * Inicio de quien tiene acceso a varios servicios o a ninguno: la lista de sus servicios como
 * enlaces, o un aviso si no tiene ninguno, y siempre «Cerrar sesión». No se recuerda el último
 * servicio usado: la elección es la URL a la que lleva cada enlace.
 */
export function ChooseServicePage({ servicePath }: ChooseServicePageProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const navigate = useNavigate();
  const { signOut } = useSession();
  const services = useMyServices();

  const handleSignOut = () => {
    // Al inicio de sesión sin ruta pedida: quien entre después empieza por su propio inicio.
    void navigate('/login', { replace: true });
    void signOut();
  };

  let content;
  switch (services.status) {
    case 'pending':
      // Solo el indicador: quien tiene un único servicio pasa por aquí camino de sus Cuadrantes
      // y no debe llegar a ver «Elige un servicio».
      return (
        <div className="flex flex-1 items-center justify-center p-6">
          <p role="status" className="text-abyss">
            {t('services.loading')}
          </p>
        </div>
      );
    case 'error':
      content = (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-coral-border bg-coral px-3 py-2">
          <p role="alert" className="text-sm text-coral-ink">
            {t('services.error')}
          </p>
          <Button variant="outline" size="sm" onClick={() => void services.refetch()}>
            {t('services.retry')}
          </Button>
        </div>
      );
      break;
    case 'success':
      content =
        services.data.length === 0 ? (
          <p className="rounded-xl border border-cream-border bg-cream px-3 py-2 text-sm">
            {t('services.choose.empty')}
          </p>
        ) : (
          <ul aria-labelledby={titleId} className="flex flex-col gap-2">
            {services.data.map((service) => (
              <li key={service.id}>
                <Link
                  to={servicePath(service.id)}
                  className="flex min-h-11 items-center rounded-xl border border-control-border bg-white px-4 py-2 font-medium text-abyss hover:bg-neutral-gray focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-abyss focus-visible:ring-offset-2"
                >
                  {service.name}
                </Link>
              </li>
            ))}
          </ul>
        );
      break;
  }

  return (
    <div className="flex flex-1 items-start justify-center p-4 sm:items-center sm:p-6">
      <section className="flex w-full max-w-sm flex-col gap-5 rounded-xl border border-turnix-blue-border bg-white p-6 text-abyss shadow-sm">
        <h1 id={titleId} className="text-2xl font-bold tracking-tight">
          {t('services.choose.title')}
        </h1>
        {content}
        <Button variant="outline" onClick={handleSignOut}>
          {t('services.signOut')}
        </Button>
      </section>
    </div>
  );
}
