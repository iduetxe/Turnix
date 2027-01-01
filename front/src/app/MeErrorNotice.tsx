import { useTranslation } from 'react-i18next';
import { Button } from '@/components/Button';
import { useSessionMe } from './useSessionMe';

/**
 * Aviso de que no se han podido cargar los datos del usuario (`GET /api/v1/me`), con la opción de
 * reintentar. Lo pintan los dos layouts dentro de su `main`; sin sesión o sin error, nada.
 */
export function MeErrorNotice() {
  const { t } = useTranslation();
  const { active, me } = useSessionMe();

  if (!active || me.status !== 'error') {
    return null;
  }

  return (
    <div className="mx-4 mt-4 flex max-w-xl shrink-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-coral-border bg-coral px-4 py-3 sm:mx-auto sm:w-full">
      <p role="alert" className="text-sm text-coral-ink">
        {t('auth.me.error')}
      </p>
      <Button variant="outline" size="sm" onClick={() => void me.refetch()}>
        {t('auth.me.retry')}
      </Button>
    </div>
  );
}
