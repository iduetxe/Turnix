import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';

/**
 * Ruta raíz: fija el título del documento y pinta la ruta activa. El layout lo pone cada rama:
 * `AppShell` dentro de un servicio y `PlainLayout` fuera.
 */
export function App() {
  const { t } = useTranslation();

  useEffect(() => {
    document.title = t('app.title');
  }, [t]);

  return <Outlet />;
}
