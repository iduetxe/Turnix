import { useTranslation } from 'react-i18next';
import { useSession } from '@/auth/useSession';
import { Button } from '@/components/Button';
import { AuthCard } from './AuthCard';

/** El back ha respondido `403`: la cuenta no tiene acceso. Solo ofrece cerrar sesión. */
export function AccessDeniedPage() {
  const { t } = useTranslation();
  const { signOut } = useSession();

  return (
    <AuthCard title={t('auth.accessDenied.title')}>
      <p className="text-base">{t('auth.accessDenied.description')}</p>
      <Button variant="outline" onClick={() => void signOut()}>
        {t('auth.accessDenied.signOut')}
      </Button>
    </AuthCard>
  );
}
