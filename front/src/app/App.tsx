import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';
import { AppHeader } from './AppHeader';

/** Layout raíz: fija el título del documento y pinta la cabecera y la ruta activa en el `main`. */
export function App() {
  const { t } = useTranslation();

  useEffect(() => {
    document.title = t('app.title');
  }, [t]);

  return (
    <>
      <AppHeader />
      <main className="flex min-h-[calc(100dvh-3.5rem)] flex-col">
        <Outlet />
      </main>
    </>
  );
}
