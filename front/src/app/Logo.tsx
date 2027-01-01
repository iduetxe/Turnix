import { useTranslation } from 'react-i18next';
import logoSymbolUrl from './assets/logo-symbol.svg';
import logoWordmarkUrl from './assets/logo-wordmark.svg';

type LogoProps = {
  /** `full`: símbolo y nombre. `symbol`: solo el símbolo (menú plegado). */
  variant: 'full' | 'symbol';
};

/**
 * Logo de Turnix, con el nombre accesible «Turnix» una sola vez: en `full` lo da el nombre y el
 * símbolo es decorativo; en `symbol` lo da el símbolo. No incluye el enlace: lo pone quien lo usa.
 */
export function Logo({ variant }: LogoProps) {
  const { t } = useTranslation();
  const name = t('layout.logoAlt');

  return (
    <span className="flex items-center gap-2">
      <img
        src={logoSymbolUrl}
        alt={variant === 'symbol' ? name : ''}
        className="h-8 w-8 shrink-0"
      />
      {variant === 'full' ? <img src={logoWordmarkUrl} alt={name} className="h-6 w-auto" /> : null}
    </span>
  );
}
