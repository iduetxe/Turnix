import { createContext, useContext } from 'react';
import type { AuthResult } from './authGateway';

/** Estado de la sesión (design D2). `forbidden`: el back ha respondido `403`. */
export type Session =
  | { status: 'loading' }
  | { status: 'signedOut'; reason?: 'expired' }
  | { status: 'signedIn'; forbidden: boolean };

export type SessionContextValue = {
  session: Session;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  sendPasswordReset: (email: string) => Promise<AuthResult>;
  /** Cierra la sesión y descarta los datos del servidor guardados en memoria. */
  signOut: () => Promise<void>;
};

export const SessionContext = createContext<SessionContextValue | null>(null);

/** Sesión actual y sus acciones. Solo dentro de `AuthProvider`. */
export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (value === null) {
    throw new Error('useSession must be used inside AuthProvider');
  }
  return value;
}
