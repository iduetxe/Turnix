import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { useSession } from '@/auth/useSession';
import { Button } from '@/components/Button';
import logoSymbolUrl from './assets/logo-symbol.svg';
import logoWordmarkUrl from './assets/logo-wordmark.svg';
import { useSessionMe } from './useSessionMe';

/**
 * Cabecera común: estrecha (56 px), fija arriba y con el logo de Turnix centrado, que enlaza a la
 * portada. El símbolo es decorativo; la palabra da al enlace el nombre accesible «Turnix».
 * Con sesión, «Hola, <nombre>» y «Cerrar sesión» sin mover el logo: en móvil el saludo va a la
 * izquierda (truncado, con `title`) y el botón a la derecha solo con icono.
 */
export function AppHeader() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { signOut } = useSession();
  const { active, me } = useSessionMe();

  const handleSignOut = () => {
    // Al inicio de sesión sin ruta pedida: quien entre después no vuelve a la última vista.
    void navigate('/login', { replace: true });
    void signOut();
  };

  const greeting = me.status === 'success' ? t('layout.greeting', { name: me.data.name }) : null;

  return (
    <header className="sticky top-0 z-10 flex h-14 items-center justify-center border-b border-turnix-blue-border bg-white/90 backdrop-blur">
      <Link
        to="/"
        className="flex items-center gap-2 rounded-xl px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-abyss focus-visible:ring-offset-2"
      >
        <img src={logoSymbolUrl} alt="" className="h-8 w-8" />
        <img src={logoWordmarkUrl} alt={t('layout.logoAlt')} className="h-6 w-auto" />
      </Link>
      {active ? (
        <div className="pointer-events-none absolute inset-x-3 top-0 flex h-14 items-center justify-between gap-3 sm:justify-end">
          {greeting === null ? (
            <span />
          ) : (
            <span
              title={greeting}
              className="pointer-events-auto max-w-[calc(50%-5rem)] truncate text-sm text-abyss sm:max-w-xs"
            >
              {greeting}
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            className="pointer-events-auto shrink-0"
            onClick={handleSignOut}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4 sm:hidden"
            >
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <path d="M16 17l5-5-5-5" />
              <path d="M21 12H9" />
            </svg>
            <span className="sr-only sm:not-sr-only">{t('layout.signOut')}</span>
          </Button>
        </div>
      ) : null}
    </header>
  );
}
