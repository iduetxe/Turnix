import { useTranslation } from 'react-i18next';
import { Input } from '@/components/Input';
import { Select } from '@/components/Select';
import { Textarea } from '@/components/Textarea';
import { ButtonShowcase } from './ButtonShowcase';
import { ColorPalette } from './ColorPalette';
import { ControlStates } from './ControlStates';
import { InProgressShowcase } from './InProgressShowcase';

/** Catálogo de la paleta y los componentes base para revisarlos fuera de producción. */
export function UiCatalogPage() {
  const { t } = useTranslation();

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 p-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight">{t('uiCatalog.title')}</h1>
        <p className="text-muted-ink">{t('uiCatalog.intro')}</p>
      </div>
      <ColorPalette />
      <ControlStates
        labels={t('uiCatalog.input', { returnObjects: true })}
        renderControl={(control) => (
          <Input
            {...control}
            defaultValue={control.disabled ? t('uiCatalog.input.disabledValue') : undefined}
          />
        )}
      />
      <ControlStates
        labels={t('uiCatalog.select', { returnObjects: true })}
        renderControl={(control) => (
          <Select {...control} defaultValue="normal">
            <option value="normal">{t('uiCatalog.select.normalActivity')}</option>
            <option value="low">{t('uiCatalog.select.lowActivity')}</option>
          </Select>
        )}
      />
      <ControlStates
        labels={t('uiCatalog.textarea', { returnObjects: true })}
        renderControl={(control) => <Textarea {...control} />}
      />
      <ButtonShowcase />
      <InProgressShowcase />
    </div>
  );
}
