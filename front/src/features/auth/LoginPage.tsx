import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation } from 'react-router';
import type { AuthErrorCode } from '@/auth/authGateway';
import { useSession } from '@/auth/useSession';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Input } from '@/components/Input';
import { isValidEmail } from '@/lib/email';
import { AuthCard } from './AuthCard';
import { isExpiredFrom, redirectTargetFrom } from './authNavigation';
import { AUTH_ALERT_CLASS, AUTH_LINK_CLASS, AUTH_NOTICE_CLASS } from './authStyles';

type SubmitState =
  { status: 'idle' } | { status: 'submitting' } | { status: 'error'; error: AuthErrorCode };

type FieldErrors = { email?: string; password?: string };

const ERROR_KEYS = {
  'invalid-credentials': 'auth.login.errors.invalidCredentials',
  'too-many-requests': 'auth.login.errors.tooManyRequests',
  network: 'auth.login.errors.network',
  'user-disabled': 'auth.login.errors.userDisabled',
  unknown: 'auth.login.errors.unknown',
} as const satisfies Record<AuthErrorCode, string>;

/** Inicio de sesión con email y contraseña (sin registro). Con sesión, vuelve a la ruta pedida. */
export function LoginPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const { session, signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submit, setSubmit] = useState<SubmitState>({ status: 'idle' });

  if (session.status === 'signedIn') {
    return <Navigate to={redirectTargetFrom(location.state)} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submit.status === 'submitting') {
      return;
    }
    const errors: FieldErrors = {};
    if (email.trim() === '') {
      errors.email = t('auth.login.errors.emailRequired');
    } else if (!isValidEmail(email)) {
      errors.email = t('auth.login.errors.emailInvalid');
    }
    if (password === '') {
      errors.password = t('auth.login.errors.passwordRequired');
    }
    setFieldErrors(errors);
    if (errors.email !== undefined || errors.password !== undefined) {
      setSubmit({ status: 'idle' });
      return;
    }

    setSubmit({ status: 'submitting' });
    const result = await signIn(email, password);
    // Con éxito, la sesión cambia a `signedIn` y la página redirige.
    setSubmit(
      result.status === 'error' ? { status: 'error', error: result.error } : { status: 'idle' },
    );
  };

  const submitting = submit.status === 'submitting';

  return (
    <AuthCard title={t('auth.login.title')}>
      {isExpiredFrom(location.state) ? (
        <p role="status" className={AUTH_NOTICE_CLASS}>
          {t('auth.login.expired')}
        </p>
      ) : null}
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => void handleSubmit(event)}
      >
        <Field label={t('auth.login.email')} error={fieldErrors.email}>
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
        <Field label={t('auth.login.password')} error={fieldErrors.password}>
          {(control) => (
            <Input
              {...control}
              type="password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
              }}
            />
          )}
        </Field>
        {submit.status === 'error' ? (
          <p role="alert" className={AUTH_ALERT_CLASS}>
            {t(ERROR_KEYS[submit.error])}
          </p>
        ) : null}
        <Button type="submit" disabled={submitting}>
          {submitting ? t('auth.login.submitting') : t('auth.login.submit')}
        </Button>
      </form>
      <Link to="/recuperar-contrasena" className={AUTH_LINK_CLASS}>
        {t('auth.login.forgotPassword')}
      </Link>
    </AuthCard>
  );
}
