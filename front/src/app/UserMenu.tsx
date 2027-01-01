import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown, LogOut, User } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { useSession } from '@/auth/useSession';
import { getInitials } from '@/lib/initials';
import { switchServicePath } from './navigation';
import { useCurrentService } from './useCurrentService';
import { useSessionMe } from './useSessionMe';

const ITEM_CLASS =
  'flex min-h-10 cursor-default items-center gap-2 rounded-lg px-3 py-2 text-sm text-abyss outline-none select-none data-[highlighted]:bg-turnix-blue';

/**
 * Bloque de la barra superior: el Servicio actual y, debajo, el nombre del usuario, con un círculo
 * con sus iniciales (por debajo de 768 px solo se ve el círculo; el Servicio y el nombre siguen en
 * el nombre accesible). Abre un menú con el cambio de servicio, si hay más de uno, y «Cerrar
 * sesión». Mientras `/me` carga o si falla no hay nombre, pero el menú funciona igual.
 */
export function UserMenu() {
  const { t } = useTranslation();
  const switchLabelId = useId();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { signOut } = useSession();
  const { service, services } = useCurrentService();
  const { me } = useSessionMe();

  const name = me.status === 'success' ? me.data.name : null;
  const initials = name === null ? '' : getInitials(name);
  const handleSwitchService = (serviceId: string) => {
    // No hay más estado que la URL: cambiar de servicio es navegar a su ruta equivalente.
    if (serviceId !== service.id) {
      void navigate(switchServicePath(pathname, serviceId));
    }
  };

  const handleSignOut = () => {
    // Al inicio de sesión sin ruta pedida: quien entre después no vuelve a la última vista.
    void navigate('/login', { replace: true });
    void signOut();
  };

  return (
    // No modal y sin portal: el menú se pinta dentro de la barra superior (su región) y el resto de
    // la página sigue visible para los lectores de pantalla mientras está abierto.
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="flex min-w-0 items-center gap-2 rounded-xl p-1 text-abyss hover:bg-neutral-gray focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-abyss focus-visible:ring-offset-2 md:pl-3"
        >
          {/*
            El nombre accesible es el texto del botón (sin aria-label), así que contiene siempre lo
            que se ve. Por debajo de 768 px el Servicio y el nombre quedan solo para lectores de
            pantalla; los espacios separan las partes en ese nombre.
          */}
          <span className="sr-only md:not-sr-only md:flex md:min-w-0 md:flex-col md:items-end">
            <span className="max-w-56 truncate text-sm font-semibold">{service.name}</span>{' '}
            {name === null ? null : (
              <span className="max-w-56 truncate text-xs text-muted-ink">{name}</span>
            )}
          </span>{' '}
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-turnix-blue text-sm font-semibold">
            {initials === '' ? <User aria-hidden="true" className="h-5 w-5" /> : initials}
          </span>
          <ChevronDown aria-hidden="true" className="hidden h-4 w-4 shrink-0 md:block" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        align="end"
        sideOffset={8}
        collisionPadding={8}
        className="z-50 flex max-h-(--radix-dropdown-menu-content-available-height) w-64 max-w-[calc(100vw-1rem)] flex-col rounded-xl border border-turnix-blue-border bg-white p-1 text-abyss shadow-lg"
      >
        <DropdownMenu.Label className="shrink-0 px-3 py-2">
          <span className="block truncate text-sm font-semibold">{service.name}</span>
          {name === null ? null : (
            <span className="block truncate text-sm text-muted-ink">{name}</span>
          )}
        </DropdownMenu.Label>
        {services.length > 1 ? (
          <>
            <DropdownMenu.Separator className="my-1 h-px shrink-0 bg-turnix-blue-border" />
            <DropdownMenu.RadioGroup
              aria-labelledby={switchLabelId}
              value={service.id}
              onValueChange={handleSwitchService}
              className="flex min-h-0 flex-col"
            >
              <DropdownMenu.Label
                id={switchLabelId}
                className="shrink-0 px-3 py-1 text-xs font-semibold text-muted-ink"
              >
                {t('layout.switchService')}
              </DropdownMenu.Label>
              <div className="max-h-60 min-h-0 overflow-y-auto">
                {services.map((item) => (
                  <DropdownMenu.RadioItem key={item.id} value={item.id} className={ITEM_CLASS}>
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                      <DropdownMenu.ItemIndicator>
                        <Check aria-hidden="true" className="h-4 w-4" />
                      </DropdownMenu.ItemIndicator>
                    </span>
                    <span className="truncate">{item.name}</span>
                  </DropdownMenu.RadioItem>
                ))}
              </div>
            </DropdownMenu.RadioGroup>
          </>
        ) : null}
        <DropdownMenu.Separator className="my-1 h-px shrink-0 bg-turnix-blue-border" />
        <DropdownMenu.Item onSelect={handleSignOut} className={`${ITEM_CLASS} shrink-0`}>
          <LogOut aria-hidden="true" className="h-4 w-4 shrink-0" />
          {t('layout.signOut')}
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}
