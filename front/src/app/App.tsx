import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';
import { Button } from '@/components/Button';
import { AppHeader } from './AppHeader';
import { useSessionMe } from './useSessionMe';

/**
 * Layout raíz: fija el título del documento y pinta la cabecera y la ruta activa en el `main`.
 * Si no se pueden cargar los datos del usuario, avisa con la opción de reintentar.
 */
export function App() {
  const { t } = useTranslation();
  const { active, me } = useSessionMe();

  useEffect(() => {
    document.title = t('app.title');
  }, [t]);

  return (
    <>
      <AppHeader />
      <main className="flex min-h-[calc(100dvh-3.5rem)] flex-col">
        {active && me.status === 'error' ? (
          <div className="mx-4 mt-4 flex max-w-xl flex-wrap items-center justify-between gap-3 rounded-xl border border-coral-border bg-coral px-4 py-3 sm:mx-auto sm:w-full">
            <p role="alert" className="text-sm text-coral-ink">
              {t('auth.me.error')}
            </p>
            <Button variant="outline" size="sm" onClick={() => void me.refetch()}>
              {t('auth.me.retry')}
            </Button>
          </div>
        ) : null}
        <Outlet />
      </main>
    </>
  );
}
