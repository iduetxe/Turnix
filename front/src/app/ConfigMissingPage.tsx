import { useTranslation } from 'react-i18next';

/** Aviso cuando el build no trae la configuración de Firebase: nunca una pantalla en blanco. */
export function ConfigMissingPage() {
  const { t } = useTranslation();

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center text-abyss">
      <h1 className="text-2xl font-bold tracking-tight">{t('auth.notConfigured.title')}</h1>
      <p className="max-w-md text-muted-ink">{t('auth.notConfigured.description')}</p>
    </main>
  );
}
