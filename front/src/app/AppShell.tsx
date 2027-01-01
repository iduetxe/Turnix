import { useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { MeErrorNotice } from './MeErrorNotice';
import { MobileMenu } from './MobileMenu';
import { NavigationTabs } from './NavigationTabs';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

/**
 * Layout común dentro de un servicio: menú lateral, barra superior, pestañas y un único `main`
 * con la ruta activa. Solo lo pinta `ServiceScope`, porque los enlaces del menú necesitan un
 * servicio. El desplazamiento vertical ocurre dentro del `main`: la barra y las pestañas quedan
 * fuera de la zona que se desplaza y por eso siguen visibles. Por debajo de 768 px el menú fijo se
 * oculta y la barra ofrece «Abrir menú», que abre el panel móvil.
 */
export function AppShell() {
  const { pathname } = useLocation();
  // El panel se abre para la ruta en la que se está: al cambiar la ruta (un enlace del panel, el
  // botón atrás) queda cerrado sin más estado que sincronizar.
  const [menuOpenAt, setMenuOpenAt] = useState<string | null>(null);

  return (
    <div className="flex h-dvh overflow-hidden">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          onOpenMenu={() => {
            setMenuOpenAt(pathname);
          }}
        />
        <NavigationTabs />
        {/* La zona que se desplaza admite el foco para poder desplazarla solo con el teclado. */}
        <main
          tabIndex={0}
          className="flex min-h-0 flex-1 flex-col overflow-y-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-abyss"
        >
          <MeErrorNotice />
          <Outlet />
        </main>
      </div>
      <MobileMenu
        open={menuOpenAt === pathname}
        onOpenChange={(open) => {
          setMenuOpenAt(open ? pathname : null);
        }}
      />
    </div>
  );
}
