import { useTranslation } from 'react-i18next';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useSession } from '@/auth/useSession';
import { AccessDeniedPage } from '@/features/auth/AccessDeniedPage';
import type { LoginLocationState } from '@/features/auth/authNavigation';

/**
 * Ruta de layout que exige sesión (design D5). Es solo UX: el back es quien autoriza. Sin sesión
 * lleva al inicio de sesión con la ruta pedida en el `state` del router (no en la URL).
 */
export function RequireSession() {
  const { t } = useTranslation();
  const location = useLocation();
  const { session } = useSession();

  switch (session.status) {
    case 'loading':
      return (
        <div className="flex flex-1 items-center justify-center p-6">
          <p role="status" className="text-abyss">
            {t('auth.loading')}
          </p>
        </div>
      );
    case 'signedOut': {
      const state: LoginLocationState =
        session.reason === undefined
          ? { from: location }
          : { from: location, reason: session.reason };
      return <Navigate to="/login" replace state={state} />;
    }
    case 'signedIn':
      return session.forbidden ? <AccessDeniedPage /> : <Outlet />;
  }
}
