import * as Tooltip from '@radix-ui/react-tooltip';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { NAVIGATION_AREAS, areaPath, resolveNavigation } from './navigation';

type PrimaryNavProps = {
  /**
   * Solo iconos: el texto de cada entrada queda para los lectores de pantalla y se muestra en un
   * tooltip al pasar el ratón o al recibir el foco. Desplegado no hay tooltips.
   */
  collapsed?: boolean;
  /** Se llama al pulsar cualquier entrada, también la del área en la que ya se está. */
  onNavigate?: () => void;
};

const LINK_CLASS =
  'flex h-11 items-center gap-3 rounded-xl text-base text-abyss transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-abyss';

/**
 * Navegación principal: las áreas del modelo como enlaces del Servicio de la URL. El área activa
 * se decide con `resolveNavigation`, para que valga igual en una pestaña y con una ficha abierta,
 * y se marca con `aria-current="page"`, fondo y peso de letra (no solo con color).
 */
export function PrimaryNav({ collapsed = false, onNavigate }: PrimaryNavProps) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigation = resolveNavigation(pathname);
  const activeArea = navigation.kind === 'other' ? null : navigation.area;

  const list = (
    <ul className="flex flex-col gap-1">
      {NAVIGATION_AREAS.map((area) => {
        const Icon = area.icon;
        const title = t(area.titleKey);
        const active = area.id === activeArea;
        const link = (
          <Link
            to={areaPath(navigation.serviceId, area.id)}
            aria-current={active ? 'page' : undefined}
            onClick={onNavigate}
            className={[
              LINK_CLASS,
              collapsed ? 'justify-center' : 'px-3',
              active
                ? 'bg-turnix-blue font-semibold hover:bg-turnix-blue-hover'
                : 'hover:bg-neutral-gray',
            ].join(' ')}
          >
            <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
            <span className={collapsed ? 'sr-only' : 'truncate'}>{title}</span>
          </Link>
        );
        return (
          <li key={area.id}>
            {collapsed ? (
              <Tooltip.Root>
                <Tooltip.Trigger asChild>{link}</Tooltip.Trigger>
                {/* Sin portal: el nombre se pinta dentro de la navegación, en su región. */}
                <Tooltip.Content
                  side="right"
                  sideOffset={8}
                  className="z-50 rounded-md bg-abyss px-2 py-1 text-sm text-white shadow-sm"
                >
                  {title}
                </Tooltip.Content>
              </Tooltip.Root>
            ) : (
              link
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <nav aria-label={t('navigation.primaryLabel')}>
      {collapsed ? <Tooltip.Provider delayDuration={200}>{list}</Tooltip.Provider> : list}
    </nav>
  );
}
