import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { Logo } from './Logo';
import { PrimaryNav } from './PrimaryNav';
import { resolveNavigation, serviceHomePath } from './navigation';
import { useSidebarCollapsed } from './useSidebarCollapsed';

/**
 * Menú lateral de un servicio (de 768 px en adelante; por debajo lo sustituye el panel móvil): el
 * logo, que lleva al inicio del servicio, la navegación principal y el botón que lo pliega a solo
 * iconos. El estado plegado se recuerda entre visitas.
 */
export function Sidebar() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { collapsed, toggle } = useSidebarCollapsed();
  const { serviceId } = resolveNavigation(pathname);

  return (
    <aside
      className={[
        'hidden shrink-0 flex-col border-r border-turnix-blue-border bg-white transition-[width] duration-200 motion-reduce:transition-none md:flex',
        collapsed ? 'w-16' : 'w-60',
      ].join(' ')}
    >
      <div
        className={[
          'flex h-16 shrink-0 items-center border-b border-turnix-blue-border',
          collapsed ? 'justify-center' : 'px-3',
        ].join(' ')}
      >
        <Link
          to={serviceHomePath(serviceId)}
          className="rounded-xl p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-abyss focus-visible:ring-offset-2"
        >
          <Logo variant={collapsed ? 'symbol' : 'full'} />
        </Link>
      </div>
      <div className="flex-1 overflow-y-auto p-2">
        <PrimaryNav collapsed={collapsed} />
      </div>
      <div className="shrink-0 border-t border-turnix-blue-border p-2">
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={toggle}
          className={[
            'flex h-11 w-full items-center gap-3 rounded-xl text-base text-abyss transition-colors hover:bg-neutral-gray focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-abyss',
            collapsed ? 'justify-center' : 'px-3',
          ].join(' ')}
        >
          {collapsed ? (
            <PanelLeftOpen aria-hidden="true" className="h-5 w-5 shrink-0" />
          ) : (
            <PanelLeftClose aria-hidden="true" className="h-5 w-5 shrink-0" />
          )}
          <span className={collapsed ? 'sr-only' : 'truncate'}>
            {collapsed ? t('layout.expandMenu') : t('layout.collapseMenu')}
          </span>
        </button>
      </div>
    </aside>
  );
}
