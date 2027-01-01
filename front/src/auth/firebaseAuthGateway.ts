import { initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  onIdTokenChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import type { AuthErrorCode, AuthGateway, AuthResult } from './authGateway';

/** Configuración pública de Firebase (la de `getFirebaseConfig()` cuando es `ok`). */
export type FirebaseGatewayConfig = {
  apiKey: string;
  authDomain: string;
  projectId: string;
  emulatorUrl?: string;
};

/** Idioma de los correos de Firebase (restablecimiento de contraseña). */
const EMAIL_LANGUAGE = 'es';

const ERROR_CODES: Record<string, AuthErrorCode> = {
  'auth/invalid-credential': 'invalid-credentials',
  'auth/wrong-password': 'invalid-credentials',
  'auth/user-not-found': 'invalid-credentials',
  'auth/too-many-requests': 'too-many-requests',
  'auth/network-request-failed': 'network',
  'auth/user-disabled': 'user-disabled',
};

function firebaseCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const { code } = error;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

function toError(error: unknown): AuthResult {
  const code = firebaseCode(error);
  return {
    status: 'error',
    error: (code !== undefined ? ERROR_CODES[code] : undefined) ?? 'unknown',
  };
}

/**
 * Adaptador de Firebase Auth: el único fichero de la aplicación que importa Firebase. Usa la
 * persistencia por defecto del SDK (IndexedDB); el código propio no guarda tokens.
 */
export function createFirebaseAuthGateway({
  emulatorUrl,
  ...options
}: FirebaseGatewayConfig): AuthGateway {
  const auth = getAuth(initializeApp(options));
  auth.languageCode = EMAIL_LANGUAGE;
  // `getAuth` devuelve la misma instancia si se crea dos veces (StrictMode): se conecta una vez.
  if (emulatorUrl !== undefined && auth.emulatorConfig === null) {
    connectAuthEmulator(auth, emulatorUrl);
  }

  return {
    subscribe: (listener) =>
      onIdTokenChanged(auth, (user) => {
        listener(user === null ? null : { uid: user.uid });
      }),

    signIn: async (email, password) => {
      try {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        return { status: 'success' };
      } catch (error) {
        return toError(error);
      }
    },

    sendPasswordReset: async (email) => {
      try {
        await sendPasswordResetEmail(auth, email.trim(), {
          url: `${window.location.origin}/login`,
        });
        return { status: 'success' };
      } catch (error) {
        // Misma confirmación exista o no la cuenta (design D9).
        return firebaseCode(error) === 'auth/user-not-found'
          ? { status: 'success' }
          : toError(error);
      }
    },

    signOut: () => signOut(auth),

    getIdToken: async () => (auth.currentUser === null ? null : auth.currentUser.getIdToken()),
  };
}
