import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from './authGateway';
import { createFirebaseAuthGateway } from './firebaseAuthGateway';
import gatewaySource from './firebaseAuthGateway.ts?raw';

type FakeFirebaseUser = { uid: string; getIdToken: () => Promise<string> };
type FakeAuth = {
  currentUser: FakeFirebaseUser | null;
  languageCode: string | null;
  emulatorConfig: { host: string } | null;
};

const firebase = vi.hoisted(() => {
  const auth: FakeAuth = { currentUser: null, languageCode: null, emulatorConfig: null };
  return {
    auth,
    app: { name: '[DEFAULT]' },
    initializeApp: vi.fn(),
    getAuth: vi.fn(),
    connectAuthEmulator: vi.fn(),
    signInWithEmailAndPassword: vi.fn(),
    sendPasswordResetEmail: vi.fn(),
    onIdTokenChanged: vi.fn(),
    signOut: vi.fn(),
    createUserWithEmailAndPassword: vi.fn(),
  };
});

vi.mock('firebase/app', () => ({ initializeApp: firebase.initializeApp }));
vi.mock('firebase/auth', () => ({
  getAuth: firebase.getAuth,
  connectAuthEmulator: firebase.connectAuthEmulator,
  signInWithEmailAndPassword: firebase.signInWithEmailAndPassword,
  sendPasswordResetEmail: firebase.sendPasswordResetEmail,
  onIdTokenChanged: firebase.onIdTokenChanged,
  signOut: firebase.signOut,
  createUserWithEmailAndPassword: firebase.createUserWithEmailAndPassword,
}));

const CONFIG = {
  apiKey: 'clave-web-ficticia',
  authDomain: 'turnix-dev-example.firebaseapp.com',
  projectId: 'turnix-dev-example',
};

/** Error con la forma de `FirebaseError` (solo importa `code`). */
function firebaseError(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

describe('createFirebaseAuthGateway', () => {
  beforeEach(() => {
    firebase.auth.currentUser = null;
    firebase.auth.languageCode = null;
    firebase.auth.emulatorConfig = null;
    firebase.initializeApp.mockReturnValue(firebase.app);
    firebase.getAuth.mockReturnValue(firebase.auth);
    firebase.signInWithEmailAndPassword.mockResolvedValue({});
    firebase.sendPasswordResetEmail.mockResolvedValue(undefined);
    firebase.signOut.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('inicializa Firebase con la configuración y los correos en español', () => {
    createFirebaseAuthGateway(CONFIG);

    expect(firebase.initializeApp).toHaveBeenCalledWith(CONFIG);
    expect(firebase.getAuth).toHaveBeenCalledWith(firebase.app);
    expect(firebase.auth.languageCode).toBe('es');
  });

  it('conecta con el emulador en la URL indicada cuando hay emulatorUrl', () => {
    createFirebaseAuthGateway({ ...CONFIG, emulatorUrl: 'http://127.0.0.1:9099' });

    expect(firebase.connectAuthEmulator).toHaveBeenCalledWith(
      firebase.auth,
      'http://127.0.0.1:9099',
    );
    expect(firebase.initializeApp).toHaveBeenCalledWith(CONFIG);
  });

  it('no vuelve a conectar con el emulador cuando la instancia ya está conectada', () => {
    firebase.auth.emulatorConfig = { host: '127.0.0.1' };

    createFirebaseAuthGateway({ ...CONFIG, emulatorUrl: 'http://127.0.0.1:9099' });

    expect(firebase.connectAuthEmulator).not.toHaveBeenCalled();
  });

  it('no conecta con el emulador cuando no hay emulatorUrl', () => {
    createFirebaseAuthGateway(CONFIG);

    expect(firebase.connectAuthEmulator).not.toHaveBeenCalled();
  });

  it('inicia sesión con el email sin espacios alrededor cuando las credenciales son correctas', async () => {
    const gateway = createFirebaseAuthGateway(CONFIG);

    const result = await gateway.signIn('  ana.garcia@example.com ', 'secreto-de-prueba');

    expect(result).toEqual({ status: 'success' });
    expect(firebase.signInWithEmailAndPassword).toHaveBeenCalledWith(
      firebase.auth,
      'ana.garcia@example.com',
      'secreto-de-prueba',
    );
  });

  it.each([
    ['auth/invalid-credential', 'invalid-credentials'],
    ['auth/wrong-password', 'invalid-credentials'],
    ['auth/user-not-found', 'invalid-credentials'],
    ['auth/too-many-requests', 'too-many-requests'],
    ['auth/network-request-failed', 'network'],
    ['auth/user-disabled', 'user-disabled'],
    ['auth/internal-error', 'unknown'],
  ])('traduce %s a %s cuando falla el inicio de sesión', async (code, error) => {
    firebase.signInWithEmailAndPassword.mockRejectedValue(firebaseError(code));
    const gateway = createFirebaseAuthGateway(CONFIG);

    const result = await gateway.signIn('ana.garcia@example.com', 'secreto-de-prueba');

    expect(result).toEqual({ status: 'error', error });
  });

  it('traduce a unknown un fallo que no es un error de Firebase', async () => {
    firebase.signInWithEmailAndPassword.mockRejectedValue('fallo raro');
    const gateway = createFirebaseAuthGateway(CONFIG);

    const result = await gateway.signIn('ana.garcia@example.com', 'secreto-de-prueba');

    expect(result).toEqual({ status: 'error', error: 'unknown' });
  });

  it('pide el correo de restablecimiento con vuelta a <origin>/login', async () => {
    const gateway = createFirebaseAuthGateway(CONFIG);

    const result = await gateway.sendPasswordReset(' ana.garcia@example.com ');

    expect(result).toEqual({ status: 'success' });
    expect(firebase.sendPasswordResetEmail).toHaveBeenCalledWith(
      firebase.auth,
      'ana.garcia@example.com',
      { url: `${window.location.origin}/login` },
    );
  });

  it('trata auth/user-not-found como éxito al pedir el restablecimiento', async () => {
    firebase.sendPasswordResetEmail.mockRejectedValue(firebaseError('auth/user-not-found'));
    const gateway = createFirebaseAuthGateway(CONFIG);

    const result = await gateway.sendPasswordReset('nadie@example.com');

    expect(result).toEqual({ status: 'success' });
  });

  it('devuelve network cuando el restablecimiento falla por la red', async () => {
    firebase.sendPasswordResetEmail.mockRejectedValue(firebaseError('auth/network-request-failed'));
    const gateway = createFirebaseAuthGateway(CONFIG);

    const result = await gateway.sendPasswordReset('ana.garcia@example.com');

    expect(result).toEqual({ status: 'error', error: 'network' });
  });

  it('entrega el usuario o null con onIdTokenChanged y devuelve la función de baja', () => {
    const unsubscribe = vi.fn();
    let emit: (user: FakeFirebaseUser | null) => void = () => undefined;
    firebase.onIdTokenChanged.mockImplementation(
      (_auth: unknown, next: (user: FakeFirebaseUser | null) => void) => {
        emit = next;
        return unsubscribe;
      },
    );
    const gateway = createFirebaseAuthGateway(CONFIG);
    const received: (AuthUser | null)[] = [];

    const stop = gateway.subscribe((user) => received.push(user));
    emit({ uid: 'uid-ana', getIdToken: () => Promise.resolve('t') });
    emit(null);
    stop();

    expect(firebase.onIdTokenChanged).toHaveBeenCalledWith(firebase.auth, expect.any(Function));
    expect(received).toEqual([{ uid: 'uid-ana' }, null]);
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('devuelve null como ID token cuando no hay usuario', async () => {
    const gateway = createFirebaseAuthGateway(CONFIG);

    await expect(gateway.getIdToken()).resolves.toBeNull();
  });

  it('devuelve el ID token del usuario actual cuando hay sesión', async () => {
    firebase.auth.currentUser = {
      uid: 'uid-ana',
      getIdToken: () => Promise.resolve('token-de-prueba'),
    };
    const gateway = createFirebaseAuthGateway(CONFIG);

    await expect(gateway.getIdToken()).resolves.toBe('token-de-prueba');
  });

  it('cierra la sesión de Firebase cuando se llama a signOut', async () => {
    const gateway = createFirebaseAuthGateway(CONFIG);

    await gateway.signOut();

    expect(firebase.signOut).toHaveBeenCalledWith(firebase.auth);
  });

  it('nunca crea cuentas (sin createUserWithEmailAndPassword)', async () => {
    const gateway = createFirebaseAuthGateway(CONFIG);
    await gateway.signIn('ana.garcia@example.com', 'secreto-de-prueba');
    await gateway.sendPasswordReset('ana.garcia@example.com');
    await gateway.signOut();

    expect(firebase.createUserWithEmailAndPassword).not.toHaveBeenCalled();
    expect(gatewaySource).not.toContain('createUserWithEmailAndPassword');
  });
});
