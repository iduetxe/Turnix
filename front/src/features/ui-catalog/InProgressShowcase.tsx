import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { InProgress } from '@/components/InProgress';

/** Marcador «En progreso», tal y como se ve en una vista sin contenido. */
export function InProgressShowcase() {
  const { t } = useTranslation();
  const titleId = useId();

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4">
      <h2 id={titleId} className="text-xl font-semibold">
        {t('uiCatalog.inProgress.title')}
      </h2>
      <div className="flex min-h-48 flex-col rounded-xl border border-control-border bg-white p-4">
        <InProgress />
      </div>
    </section>
  );
}
