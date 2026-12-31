import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

/** Página para cualquier ruta que no existe. */
export function NotFoundPage() {
  const { t } = useTranslation();

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-white p-6 text-center text-slate-900">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t('notFound.title')}</h1>
      <p className="text-lg text-slate-700">{t('notFound.description')}</p>
      <Link
        to="/"
        className="rounded-md text-blue-800 underline underline-offset-4 hover:text-blue-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800"
      >
        {t('notFound.backHome')}
      </Link>
    </main>
  );
}
