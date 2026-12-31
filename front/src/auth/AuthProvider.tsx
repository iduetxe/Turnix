import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { configureApiAuth } from '@/api/client';
import type { AuthGateway } from './authGateway';
import { SessionContext, type Session, type SessionContextValue } from './useSession';

type AuthProviderProps = {
  /** Proveedor de identidad: el adaptador de Firebase en la aplicación, un doble en los tests. */
  gateway: AuthGateway;
  children: ReactNode;
};

/**
 * Sesión de la aplicación (design D2, D3). Escucha al gateway, registra el ID token y la reacción
 * a `401`/`403` en el cliente de API y, al quedar sin sesión, vacía el `QueryClient` para no
 * mostrar datos de otro usuario.
 */
export function AuthProvider({ gateway, children }: AuthProviderProps) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session>({ status: 'loading' });
  // Última sesión renderizada: la leen los avisos de 401 del cliente de API (fuera del render).
  const sessionRef = useRef(session);

  // Al salir de una sesión iniciada se vacía el `QueryClient`, tras el render sin sesión: las
  // queries de las vistas ya están desactivadas o desmontadas y no vuelven a pedirse sin token.
  useEffect(() => {
    if (sessionRef.current.status === 'signedIn' && session.status === 'signedOut') {
      queryClient.clear();
    }
    sessionRef.current = session;
  }, [session, queryClient]);

  useEffect(
    () =>
      gateway.subscribe((user) => {
        setSession((previous) => {
          if (user === null) {
            // Conserva el motivo (`expired`) si ya se había cerrado la sesión por un 401.
            return previous.status === 'signedOut' ? previous : { status: 'signedOut' };
          }
          // Un refresco del token del mismo usuario mantiene `forbidden`.
          return previous.status === 'signedIn'
            ? previous
            : { status: 'signedIn', forbidden: false };
        });
      }),
    [gateway],
  );

  useEffect(
    () =>
      configureApiAuth({
        getIdToken: () => gateway.getIdToken(),
        onUnauthorized: () => {
          if (sessionRef.current.status !== 'signedIn') {
            return;
          }
          setSession({ status: 'signedOut', reason: 'expired' });
          void gateway.signOut();
        },
        onForbidden: () => {
          setSession((previous) =>
            previous.status === 'signedIn' ? { status: 'signedIn', forbidden: true } : previous,
          );
        },
      }),
    [gateway],
  );

  const value = useMemo<SessionContextValue>(
    () => ({
      session,
      signIn: (email, password) => gateway.signIn(email, password),
      sendPasswordReset: (email) => gateway.sendPasswordReset(email),
      signOut: async () => {
        setSession({ status: 'signedOut' });
        await gateway.signOut();
      },
    }),
    [session, gateway],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
