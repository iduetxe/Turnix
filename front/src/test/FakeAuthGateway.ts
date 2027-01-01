import { vi } from 'vitest';
import type { AuthGateway, AuthResult, AuthUser } from '@/auth/authGateway';

type Listener = (user: AuthUser | null) => void;

type FakeAuthGatewayOptions = {
  /** Usuario inicial; `undefined` = Firebase aún no ha resuelto la sesión (estado `loading`). */
  user?: AuthUser | null;
  /** ID token que entrega mientras hay usuario. */
  token?: string;
};

const SUCCESS: AuthResult = { status: 'success' };

/** Usuario ficticio por defecto de los tests. */
export const TEST_USER: AuthUser = { uid: 'uid-ana-garcia' };

/** ID token ficticio por defecto de los tests. */
export const TEST_TOKEN = 'token-de-prueba';

/** Promesa que se resuelve desde fuera (envíos en curso). */
function gate(): { promise: Promise<void>; release: () => void } {
  let release: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

/**
 * Doble controlable de `AuthGateway` (design D10): sin Firebase. Emite usuario o `null` como
 * `onIdTokenChanged`, entrega el token fijado y permite forzar errores o retener envíos.
 */
export class FakeAuthGateway implements AuthGateway {
  private readonly listeners = new Set<Listener>();
  private currentUser: AuthUser | null | undefined;
  private signInGate: Promise<void> | undefined;
  private resetGate: Promise<void> | undefined;

  /** ID token que entrega `getIdToken` mientras hay usuario. */
  token: string;
  /** Resultado del próximo `signIn` (por defecto, éxito: emite el usuario). */
  signInResult: AuthResult = SUCCESS;
  /** Usuario que emite un `signIn` correcto. */
  signInUser: AuthUser = TEST_USER;
  /** Resultado de `sendPasswordReset`. */
  passwordResetResult: AuthResult = SUCCESS;

  constructor({ user, token = TEST_TOKEN }: FakeAuthGatewayOptions = {}) {
    this.currentUser = user;
    this.token = token;
  }

  readonly subscribe = vi.fn((listener: Listener) => {
    this.listeners.add(listener);
    if (this.currentUser !== undefined) {
      listener(this.currentUser);
    }
    return () => {
      this.listeners.delete(listener);
    };
  });

  readonly signIn = vi.fn<AuthGateway['signIn']>(async () => {
    await this.signInGate;
    const result = this.signInResult;
    if (result.status === 'success') {
      this.emit(this.signInUser);
    }
    return result;
  });

  readonly sendPasswordReset = vi.fn<AuthGateway['sendPasswordReset']>(async () => {
    await this.resetGate;
    return this.passwordResetResult;
  });

  readonly signOut = vi.fn((): Promise<void> => {
    this.emit(null);
    return Promise.resolve();
  });

  readonly getIdToken = vi.fn((): Promise<string | null> =>
    Promise.resolve(this.currentUser ? this.token : null),
  );

  /** Emite un cambio de sesión a los suscriptores (usuario o `null`). */
  emit(user: AuthUser | null): void {
    this.currentUser = user;
    for (const listener of this.listeners) {
      listener(user);
    }
  }

  /** Retiene el próximo `signIn` hasta llamar a la función devuelta. */
  holdSignIn(): () => void {
    const { promise, release } = gate();
    this.signInGate = promise;
    return () => {
      this.signInGate = undefined;
      release();
    };
  }

  /** Retiene el próximo `sendPasswordReset` hasta llamar a la función devuelta. */
  holdPasswordReset(): () => void {
    const { promise, release } = gate();
    this.resetGate = promise;
    return () => {
      this.resetGate = undefined;
      release();
    };
  }
}
