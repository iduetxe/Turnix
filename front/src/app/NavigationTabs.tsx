import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { resolveNavigation } from './navigation';

/**
 * Pestañas del área o de la ficha en la que se está: segundo y último nivel de la navegación.
 * Son enlaces con URL propia dentro de una navegación con nombre, no un `tablist`: ese patrón es
 * para paneles que cambian sin navegar. Si no caben, se desplazan en horizontal sin mover la página.
 */
export function NavigationTabs() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigation = resolveNavigation(pathname);

  if (navigation.kind === 'other' || navigation.tabs.length === 0) {
    return null;
  }

  const currentPath = pathname.replace(/\/+$/, '');

  return (
    <nav
      aria-label={t('navigation.tabsLabel', { title: t(navigation.titleKey) })}
      className="shrink-0 overflow-x-auto border-b border-turnix-blue-border bg-white"
    >
      <ul className="flex min-w-max gap-1 px-2 sm:px-4">
        {navigation.tabs.map((tab) => {
          const active = tab.to === currentPath;
          return (
            <li key={tab.id}>
              <Link
                to={tab.to}
                aria-current={active ? 'page' : undefined}
                className={[
                  'flex h-11 items-center border-b-2 px-3 text-sm whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-abyss',
                  active
                    ? 'border-abyss font-semibold text-abyss'
                    : 'border-transparent text-muted-ink hover:border-control-border hover:text-abyss',
                ].join(' ')}
              >
                {t(tab.labelKey)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
