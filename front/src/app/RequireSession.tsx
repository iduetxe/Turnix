import { useTranslation } from 'react-i18next';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useSession } from '@/auth/useSession';
import { AccessDeniedPage } from '@/features/auth/AccessDeniedPage';
import type { LoginLocationState } from '@/features/auth/authNavigation';
import { PlainLayout } from './PlainLayout';
import { useSessionMe } from './useSessionMe';

/**
 * Ruta de layout que exige sesión (design D5). Es solo UX: el back es quien autoriza. Sin sesión
 * lleva al inicio de sesión con la ruta pedida en el `state` del router (no en la URL).
 *
 * Con sesión pide `GET /api/v1/me` en todas las rutas, dentro o fuera de un servicio: es lo que
 * detecta el `403` que lleva a «Acceso no autorizado». La comprobación de la sesión y el acceso no
 * autorizado se pintan sin menú, en `PlainLayout`.
 */
export function RequireSession() {
  const { t } = useTranslation();
  const location = useLocation();
  const { session } = useSession();
  useSessionMe();

  switch (session.status) {
    case 'loading':
      return (
        <PlainLayout>
          <div className="flex flex-1 items-center justify-center p-6">
            <p role="status" className="text-abyss">
              {t('auth.loading')}
            </p>
          </div>
        </PlainLayout>
      );
    case 'signedOut': {
      const state: LoginLocationState =
        session.reason === undefined
          ? { from: location }
          : { from: location, reason: session.reason };
      return <Navigate to="/login" replace state={state} />;
    }
    case 'signedIn':
      return session.forbidden ? (
        <PlainLayout>
          <AccessDeniedPage />
        </PlainLayout>
      ) : (
        <Outlet />
      );
  }
}
