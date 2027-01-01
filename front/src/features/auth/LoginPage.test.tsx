import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { AuthErrorCode } from '@/auth/authGateway';
import { FakeAuthGateway } from '@/test/FakeAuthGateway';
import { renderWithProviders } from '@/test/renderWithProviders';
import { LoginPage } from './LoginPage';

function renderLogin({
  state,
  gateway = new FakeAuthGateway({ user: null }),
}: { state?: unknown; gateway?: FakeAuthGateway } = {}) {
  const view = renderWithProviders(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<p>portada</p>} />
      <Route path="/catalogo-ui" element={<p>catálogo</p>} />
      <Route path="/recuperar-contrasena" element={<p>recuperar</p>} />
    </Routes>,
    { route: { pathname: '/login', state }, auth: { gateway } },
  );
  return { ...view, user: userEvent.setup() };
}

async function fillAndSubmit(
  user: ReturnType<typeof userEvent.setup>,
  email: string,
  password: string,
): Promise<void> {
  if (email !== '') {
    await user.type(screen.getByLabelText('Email'), email);
  }
  if (password !== '') {
    await user.type(screen.getByLabelText('Contraseña'), password);
  }
  await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
}

describe('LoginPage', () => {
  it('muestra los campos Email y Contraseña y el botón «Iniciar sesión»', () => {
    renderLogin();

    expect(screen.getByRole('heading', { level: 1, name: 'Accede a Turnix' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeEnabled();
  });

  it.each([
    ['el email vacío', '', 'secreto', 'Email', 'Escribe tu email'],
    [
      'un email mal formado',
      'ana.garcia@',
      'secreto',
      'Email',
      'Escribe un email válido, por ejemplo nombre@ejemplo.com',
    ],
    ['la contraseña vacía', 'ana.garcia@example.com', '', 'Contraseña', 'Escribe tu contraseña'],
  ])(
    'no llama a Firebase y marca el campo cuando se envía con %s',
    async (_case, email, password, label, message) => {
      const { user, gateway } = renderLogin();

      await fillAndSubmit(user, email, password);

      expect(gateway.signIn).not.toHaveBeenCalled();
      const field = screen.getByLabelText(label);
      expect(field).toHaveAttribute('aria-invalid', 'true');
      expect(field).toHaveAccessibleDescription(message);
    },
  );

  it('quita el error del campo cuando se corrige y se envía de nuevo', async () => {
    const gateway = new FakeAuthGateway({ user: null });
    gateway.signInResult = { status: 'error', error: 'invalid-credentials' };
    const { user } = renderLogin({ gateway });
    await fillAndSubmit(user, 'ana.garcia@', 'secreto');

    await user.type(screen.getByLabelText('Email'), 'example.com');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(gateway.signIn).toHaveBeenCalledWith('ana.garcia@example.com', 'secreto');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).not.toHaveAttribute('aria-invalid');
  });

  it.each<[AuthErrorCode, string]>([
    ['invalid-credentials', 'El email o la contraseña no son correctos'],
    [
      'too-many-requests',
      'Has hecho demasiados intentos. Espera unos minutos antes de volver a intentarlo.',
    ],
    ['network', 'No se ha podido conectar. Revisa tu conexión y vuelve a intentarlo.'],
    ['user-disabled', 'Tu cuenta está desactivada. Contacta con tu administrador.'],
    ['unknown', 'No se ha podido iniciar sesión. Vuelve a intentarlo.'],
  ])('muestra un aviso en role="alert" cuando Firebase responde %s', async (error, message) => {
    const gateway = new FakeAuthGateway({ user: null });
    gateway.signInResult = { status: 'error', error };
    const { user } = renderLogin({ gateway });

    await fillAndSubmit(user, 'ana.garcia@example.com', 'secreto');

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('heading', { name: 'Accede a Turnix' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeEnabled();
  });

  it('deshabilita el botón con «Entrando…» y no repite el envío mientras Firebase responde', async () => {
    const gateway = new FakeAuthGateway({ user: null });
    const release = gateway.holdSignIn();
    const { user } = renderLogin({ gateway });

    await fillAndSubmit(user, 'ana.garcia@example.com', 'secreto');
    const button = screen.getByRole('button', { name: 'Entrando…' });
    expect(button).toBeDisabled();
    await user.click(button);
    await user.type(screen.getByLabelText('Contraseña'), '{Enter}');

    expect(gateway.signIn).toHaveBeenCalledTimes(1);
    release();
    expect(await screen.findByText('portada')).toBeInTheDocument();
  });

  it('lleva a la ruta pedida (state.from) cuando inicia sesión correctamente', async () => {
    const { user } = renderLogin({ state: { from: { pathname: '/catalogo-ui' } } });

    await fillAndSubmit(user, 'ana.garcia@example.com', 'secreto');

    expect(await screen.findByText('catálogo')).toBeInTheDocument();
  });

  it('lleva a la portada cuando inicia sesión sin ruta pedida', async () => {
    const { user } = renderLogin();

    await fillAndSubmit(user, 'ana.garcia@example.com', 'secreto');

    expect(await screen.findByText('portada')).toBeInTheDocument();
  });

  it('lleva a la portada cuando ya hay sesión iniciada', () => {
    renderLogin({ gateway: new FakeAuthGateway({ user: { uid: 'uid-ana' } }) });

    expect(screen.getByText('portada')).toBeInTheDocument();
  });

  it('muestra el aviso de sesión caducada cuando state.reason es expired', () => {
    renderLogin({ state: { reason: 'expired' } });

    expect(screen.getByRole('status')).toHaveTextContent(
      'Tu sesión ha caducado. Vuelve a iniciar sesión.',
    );
  });

  it('no muestra el aviso de sesión caducada sin motivo', () => {
    renderLogin();

    expect(screen.queryByText(/sesión ha caducado/)).not.toBeInTheDocument();
  });

  it('enlaza a la recuperación de contraseña y no ofrece registro', async () => {
    const { user } = renderLogin();

    expect(screen.queryByText(/regist|crear cuenta/i)).toBeNull();
    expect(screen.queryByRole('link', { name: /regist|crear cuenta/i })).toBeNull();
    await user.click(screen.getByRole('link', { name: '¿Has olvidado tu contraseña?' }));

    expect(screen.getByText('recuperar')).toBeInTheDocument();
  });
});
