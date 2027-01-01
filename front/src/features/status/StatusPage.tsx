import { useTranslation } from 'react-i18next';
import { getAppEnv } from '@/lib/config';
import { ApiStatus } from './ApiStatus';

/**
 * Página de estado (`/estado`): nombre, entorno y comprobación del API. Sirve para verificar un
 * despliegue; es la única página que llama a `GET /api/v1/ping`.
 */
export function StatusPage() {
  const { t } = useTranslation();

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center text-abyss">
      <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">{t('app.title')}</h1>
      <p className="text-lg text-muted-ink">{t('app.tagline')}</p>
      <p className="rounded-md border border-control-border px-3 py-1 text-sm text-abyss">
        {t('app.environment', { env: getAppEnv() })}
      </p>
      <ApiStatus />
    </div>
  );
}
