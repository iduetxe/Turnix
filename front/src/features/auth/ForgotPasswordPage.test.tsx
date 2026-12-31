import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { FakeAuthGateway } from '@/test/FakeAuthGateway';
import { renderWithProviders } from '@/test/renderWithProviders';
import { ForgotPasswordPage } from './ForgotPasswordPage';

const CONFIRMATION =
  'Si existe una cuenta con ese email, recibirás un enlace para elegir una contraseña nueva';

function renderPage(gateway = new FakeAuthGateway({ user: null })) {
  const view = renderWithProviders(
    <Routes>
      <Route path="/recuperar-contrasena" element={<ForgotPasswordPage />} />
      <Route path="/login" element={<p>inicio de sesión</p>} />
    </Routes>,
    { route: '/recuperar-contrasena', auth: { gateway } },
  );
  return { ...view, user: userEvent.setup() };
}

async function requestLink(user: ReturnType<typeof userEvent.setup>, email: string) {
  if (email !== '') {
    await user.type(screen.getByLabelText('Email'), email);
  }
  await user.click(screen.getByRole('button', { name: 'Enviar enlace' }));
}

describe('ForgotPasswordPage', () => {
  it('pide el enlace para el email y muestra la confirmación neutra con vuelta al inicio de sesión', async () => {
    const { user, gateway } = renderPage();
    expect(
      screen.getByRole('heading', { level: 1, name: '¿Has olvidado tu contraseña?' }),
    ).toBeInTheDocument();

    await requestLink(user, 'ana.garcia@example.com');

    expect(gateway.sendPasswordReset).toHaveBeenCalledWith('ana.garcia@example.com');
    expect(await screen.findByRole('status')).toHaveTextContent(CONFIRMATION);
    await user.click(screen.getByRole('link', { name: 'Volver al inicio de sesión' }));
    expect(screen.getByText('inicio de sesión')).toBeInTheDocument();
  });

  it('muestra la misma confirmación cuando la cuenta no existe', async () => {
    // El gateway trata «cuenta inexistente» como éxito: la página no puede distinguirlo.
    const gateway = new FakeAuthGateway({ user: null });
    gateway.passwordResetResult = { status: 'success' };
    const { user } = renderPage(gateway);

    await requestLink(user, 'nadie@example.com');

    expect(await screen.findByRole('status')).toHaveTextContent(CONFIRMATION);
  });

  it.each([
    ['vacío', '', 'Escribe tu email'],
    ['mal formado', 'ana.garcia@', 'Escribe un email válido, por ejemplo nombre@ejemplo.com'],
  ])('no llama a Firebase y marca el campo cuando el email está %s', async (_c, email, message) => {
    const { user, gateway } = renderPage();

    await requestLink(user, email);

    expect(gateway.sendPasswordReset).not.toHaveBeenCalled();
    const field = screen.getByLabelText('Email');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(message);
  });

  it.each([
    ['network', 'No se ha podido conectar. Revisa tu conexión y vuelve a intentarlo.'],
    [
      'too-many-requests',
      'Has hecho demasiadas solicitudes. Espera unos minutos antes de volver a intentarlo.',
    ],
    ['unknown', 'No se ha podido enviar el enlace. Vuelve a intentarlo.'],
  ] as const)(
    'muestra un aviso en role="alert" y deja el formulario disponible cuando falla con %s',
    async (error, message) => {
      const gateway = new FakeAuthGateway({ user: null });
      gateway.passwordResetResult = { status: 'error', error };
      const { user } = renderPage(gateway);

      await requestLink(user, 'ana.garcia@example.com');

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(screen.queryByText(CONFIRMATION)).not.toBeInTheDocument();
      expect(screen.getByLabelText('Email')).toHaveValue('ana.garcia@example.com');
      expect(screen.getByRole('button', { name: 'Enviar enlace' })).toBeEnabled();
    },
  );

  it('deshabilita el botón y no repite la solicitud mientras se envía', async () => {
    const gateway = new FakeAuthGateway({ user: null });
    const release = gateway.holdPasswordReset();
    const { user } = renderPage(gateway);

    await requestLink(user, 'ana.garcia@example.com');
    const button = screen.getByRole('button', { name: 'Enviando…' });
    expect(button).toBeDisabled();
    await user.click(button);

    expect(gateway.sendPasswordReset).toHaveBeenCalledTimes(1);
    release();
    expect(await screen.findByRole('status')).toHaveTextContent(CONFIRMATION);
  });
});
