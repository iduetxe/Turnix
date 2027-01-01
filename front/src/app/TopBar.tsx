import { ArrowLeft, Menu } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { UserMenu } from './UserMenu';
import { resolveNavigation } from './navigation';

type TopBarProps = {
  /** Abre el panel con el menú (el botón solo se ve por debajo de 768 px). */
  onOpenMenu: () => void;
};

const ICON_BUTTON_CLASS =
  'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-abyss hover:bg-neutral-gray focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-abyss focus-visible:ring-offset-2';

/**
 * Barra superior de un servicio: el botón del menú (en móvil), el enlace de vuelta al área (en una
 * ficha), el título del área o de la ficha como `<h1>` y el bloque de usuario. En una ruta que no
 * es una vista no pinta `<h1>`: lo pone la página, para que haya uno solo.
 */
export function TopBar({ onOpenMenu }: TopBarProps) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigation = resolveNavigation(pathname);

  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b border-turnix-blue-border bg-white px-2 sm:px-4">
      <button
        type="button"
        aria-label={t('layout.openMenu')}
        aria-haspopup="dialog"
        onClick={onOpenMenu}
        className={`${ICON_BUTTON_CLASS} md:hidden`}
      >
        <Menu aria-hidden="true" className="h-6 w-6" />
      </button>
      {navigation.kind === 'record' ? (
        <Link
          to={navigation.back.to}
          aria-label={t('navigation.back', { area: t(navigation.back.areaTitleKey) })}
          className="flex h-11 shrink-0 items-center gap-1 rounded-xl px-2 text-sm text-abyss underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-abyss focus-visible:ring-offset-2"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4 shrink-0" />
          {t(navigation.back.areaTitleKey)}
        </Link>
      ) : null}
      {navigation.kind === 'other' ? null : (
        <h1 className="min-w-0 truncate text-lg font-semibold text-abyss sm:text-xl">
          {t(navigation.titleKey)}
        </h1>
      )}
      <div className="ml-auto flex min-w-0 shrink-0 items-center">
        <UserMenu />
      </div>
    </header>
  );
}
