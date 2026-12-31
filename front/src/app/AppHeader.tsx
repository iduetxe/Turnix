import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import logoSymbolUrl from './assets/logo-symbol.svg';
import logoWordmarkUrl from './assets/logo-wordmark.svg';

/**
 * Cabecera común: estrecha (56 px), fija arriba y con el logo de Turnix centrado, que enlaza a la
 * portada. El símbolo es decorativo; la palabra da al enlace el nombre accesible «Turnix».
 */
export function AppHeader() {
  const { t } = useTranslation();

  return (
    <header className="sticky top-0 z-10 flex h-14 items-center justify-center border-b border-turnix-blue-border bg-white/90 backdrop-blur">
      <Link
        to="/"
        className="flex items-center gap-2 rounded-xl px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-abyss focus-visible:ring-offset-2"
      >
        <img src={logoSymbolUrl} alt="" className="h-8 w-8" />
        <img src={logoWordmarkUrl} alt={t('layout.logoAlt')} className="h-6 w-auto" />
      </Link>
    </header>
  );
}
