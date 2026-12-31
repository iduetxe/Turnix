import { useTranslation } from 'react-i18next';
import { usePing } from '@/api/ping';

/** Comprueba al montarse que el API del back responde a `GET /api/v1/ping` y anuncia el resultado. */
export function ApiStatus() {
  const { t } = useTranslation();
  const ping = usePing();

  let message: string;
  switch (ping.status) {
    case 'pending':
      message = t('apiStatus.loading');
      break;
    case 'success':
      message = t('apiStatus.ok', { version: ping.data.version });
      break;
    case 'error':
      message = t('apiStatus.error');
      break;
  }

  return (
    <p role="status" className="text-sm text-slate-800">
      {message}
    </p>
  );
}
