import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, type ButtonSize } from '@/components/Button';

/** Botones en sus cuatro variantes, en los dos tamaños, y uno deshabilitado. */
export function ButtonShowcase() {
  const { t } = useTranslation();
  const titleId = useId();
  const rows: { size: ButtonSize; title: string }[] = [
    { size: 'md', title: t('uiCatalog.buttons.medium') },
    { size: 'sm', title: t('uiCatalog.buttons.small') },
  ];

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4">
      <h2 id={titleId} className="text-xl font-semibold">
        {t('uiCatalog.buttons.title')}
      </h2>
      <div className="flex flex-col gap-4 rounded-xl border border-control-border bg-white p-4">
        {rows.map((row) => (
          <div key={row.size} className="flex flex-col gap-2">
            <h3 className="text-sm font-medium text-muted-ink">{row.title}</h3>
            <div className="flex flex-wrap gap-3">
              <Button variant="primary" size={row.size}>
                {t('uiCatalog.buttons.primary')}
              </Button>
              <Button variant="secondary" size={row.size}>
                {t('uiCatalog.buttons.secondary')}
              </Button>
              <Button variant="outline" size={row.size}>
                {t('uiCatalog.buttons.outline')}
              </Button>
              <Button variant="danger" size={row.size}>
                {t('uiCatalog.buttons.danger')}
              </Button>
            </div>
          </div>
        ))}
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium text-muted-ink">
            {t('uiCatalog.buttons.disabledTitle')}
          </h3>
          <div className="flex flex-wrap gap-3">
            <Button disabled>{t('uiCatalog.buttons.disabled')}</Button>
          </div>
        </div>
      </div>
    </section>
  );
}
