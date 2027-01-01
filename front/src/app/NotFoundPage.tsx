import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

/** Página para cualquier ruta que no existe. */
export function NotFoundPage() {
  const { t } = useTranslation();

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center text-abyss">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t('notFound.title')}</h1>
      <p className="text-lg text-muted-ink">{t('notFound.description')}</p>
      <Link
        to="/"
        className="rounded-md text-abyss underline underline-offset-4 hover:text-abyss/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-abyss"
      >
        {t('notFound.backHome')}
      </Link>
    </div>
  );
}
