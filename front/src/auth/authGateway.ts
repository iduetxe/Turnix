/** Usuario de Firebase Auth visto por la aplicación: solo lo necesario para saber que hay sesión. */
export type AuthUser = { uid: string };

/** Errores de dominio de Firebase Auth (sin revelar si la cuenta existe). */
export type AuthErrorCode =
  'invalid-credentials' | 'too-many-requests' | 'network' | 'user-disabled' | 'unknown';

/** Resultado de una operación de Firebase Auth. */
export type AuthResult = { status: 'success' } | { status: 'error'; error: AuthErrorCode };

/**
 * Interfaz propia sobre el proveedor de identidad (design D2). La implementación real es
 * `firebaseAuthGateway.ts`; los tests usan un doble (`src/test/FakeAuthGateway.ts`).
 */
export type AuthGateway = {
  /** Escucha los cambios de sesión (usuario o `null`). Devuelve la función de baja. */
  subscribe: (listener: (user: AuthUser | null) => void) => () => void;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  /** Pide el correo de restablecimiento; responde igual exista o no la cuenta. */
  sendPasswordReset: (email: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  /** ID token vigente (el SDK lo refresca) o `null` sin sesión. */
  getIdToken: () => Promise<string | null>;
};
