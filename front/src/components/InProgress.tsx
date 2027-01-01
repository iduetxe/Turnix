import { Construction } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/**
 * Marcador de una vista cuyo contenido todavía no existe. No pinta encabezado: el título de la
 * vista lo pone el layout.
 */
export function InProgress() {
  const { t } = useTranslation();

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-abyss">
      <Construction aria-hidden="true" className="h-12 w-12 text-muted-ink" strokeWidth={1.5} />
      <p className="text-xl font-semibold">{t('inProgress.title')}</p>
      <p className="text-base text-muted-ink">{t('inProgress.description')}</p>
    </div>
  );
}
