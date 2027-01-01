import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { AuthErrorCode } from '@/auth/authGateway';
import { useSession } from '@/auth/useSession';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Input } from '@/components/Input';
import { isValidEmail } from '@/lib/email';
import { AuthCard } from './AuthCard';
import { AUTH_ALERT_CLASS, AUTH_LINK_CLASS, AUTH_NOTICE_CLASS } from './authStyles';

type RequestState =
  | { status: 'idle' }
  | { status: 'submitting' }
  | { status: 'sent' }
  | { status: 'error'; error: AuthErrorCode };

/** Errores que se pueden mostrar sin revelar si la cuenta existe; el resto, genérico. */
const ERROR_KEYS = {
  'invalid-credentials': 'auth.forgotPassword.errors.unknown',
  'too-many-requests': 'auth.forgotPassword.errors.tooManyRequests',
  network: 'auth.forgotPassword.errors.network',
  'user-disabled': 'auth.forgotPassword.errors.unknown',
  unknown: 'auth.forgotPassword.errors.unknown',
} as const satisfies Record<AuthErrorCode, string>;

/**
 * «¿Has olvidado tu contraseña?»: pide el correo de restablecimiento de Firebase y confirma con
 * el mismo mensaje exista o no la cuenta (design D9).
 */
export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const { sendPasswordReset } = useSession();
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | undefined>(undefined);
  const [request, setRequest] = useState<RequestState>({ status: 'idle' });

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (request.status === 'submitting') {
      return;
    }
    if (email.trim() === '') {
      setEmailError(t('auth.forgotPassword.errors.emailRequired'));
      return;
    }
    if (!isValidEmail(email)) {
      setEmailError(t('auth.forgotPassword.errors.emailInvalid'));
      return;
    }
    setEmailError(undefined);
    setRequest({ status: 'submitting' });
    const result = await sendPasswordReset(email);
    setRequest(
      result.status === 'success' ? { status: 'sent' } : { status: 'error', error: result.error },
    );
  };

  const backToLogin = (
    <Link to="/login" className={AUTH_LINK_CLASS}>
      {t('auth.forgotPassword.backToLogin')}
    </Link>
  );

  if (request.status === 'sent') {
    return (
      <AuthCard title={t('auth.forgotPassword.title')}>
        <p role="status" className={AUTH_NOTICE_CLASS}>
          {t('auth.forgotPassword.confirmation')}
        </p>
        {backToLogin}
      </AuthCard>
    );
  }

  const submitting = request.status === 'submitting';

  return (
    <AuthCard title={t('auth.forgotPassword.title')}>
      <p className="text-sm text-muted-ink">{t('auth.forgotPassword.intro')}</p>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => void handleSubmit(event)}
      >
        <Field label={t('auth.forgotPassword.email')} error={emailError}>
          {(control) => (
            <Input
              {...control}
              type="email"
              name="email"
              autoComplete="username"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
              }}
            />
          )}
        </Field>
        {request.status === 'error' ? (
          <p role="alert" className={AUTH_ALERT_CLASS}>
            {t(ERROR_KEYS[request.error])}
          </p>
        ) : null}
        <Button type="submit" disabled={submitting}>
          {submitting ? t('auth.forgotPassword.submitting') : t('auth.forgotPassword.submit')}
        </Button>
      </form>
      {backToLogin}
    </AuthCard>
  );
}
