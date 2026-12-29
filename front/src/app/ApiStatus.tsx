import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchPing } from '../lib/api';

type ApiStatusState = { kind: 'loading' } | { kind: 'ok'; version: string } | { kind: 'error' };

/** Comprueba al montarse que el API del back responde a `GET /api/v1/ping` y anuncia el resultado. */
export function ApiStatus() {
  const { t } = useTranslation();
  const [state, setState] = useState<ApiStatusState>({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    fetchPing(controller.signal).then(
      (ping) => {
        setState({ kind: 'ok', version: ping.version });
      },
      () => {
        if (!controller.signal.aborted) {
          setState({ kind: 'error' });
        }
      },
    );
    return () => {
      controller.abort();
    };
  }, []);

  let message: string;
  switch (state.kind) {
    case 'loading':
      message = t('apiStatus.loading');
      break;
    case 'ok':
      message = t('apiStatus.ok', { version: state.version });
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
