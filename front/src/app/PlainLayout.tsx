import type { ReactNode } from 'react';
import { Link, Outlet } from 'react-router';
import { Logo } from './Logo';
import { MeErrorNotice } from './MeErrorNotice';

type PlainLayoutProps = {
  /** Contenido de la pantalla; sin él, pinta la ruta hija (uso como ruta de layout). */
  children?: ReactNode;
};

/**
 * Layout de las pantallas que no pertenecen a un servicio (acceso, comprobación de la sesión,
 * «Acceso no autorizado», «Elige un servicio», `/estado`, `/catalogo-ui` y «Página no
 * encontrada»): sin menú lateral ni barra superior, con el logo arriba, como enlace al inicio, y
 * un único `main`. El logo va dentro del `main` para que todo el contenido quede en una región.
 */
export function PlainLayout({ children }: PlainLayoutProps) {
  return (
    <main className="flex min-h-dvh flex-col">
      <div className="flex h-16 shrink-0 items-center justify-center">
        <Link
          to="/"
          className="rounded-xl px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-abyss focus-visible:ring-offset-2"
        >
          <Logo variant="full" />
        </Link>
      </div>
      <MeErrorNotice />
      {children ?? <Outlet />}
    </main>
  );
}
