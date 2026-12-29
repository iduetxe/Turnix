import { useTranslation } from 'react-i18next';
import { getAppEnv } from '../lib/config';
import { ApiStatus } from './ApiStatus';

export function HomePage() {
  const { t } = useTranslation();

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-white p-6 text-center text-slate-900">
      <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">{t('app.title')}</h1>
      <p className="text-lg text-slate-700">{t('app.tagline')}</p>
      <p className="rounded-md border border-slate-300 px-3 py-1 text-sm text-slate-800">
        {t('app.environment', { env: getAppEnv() })}
      </p>
      <ApiStatus />
    </main>
  );
}
