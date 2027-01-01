import type { ReactNode } from 'react';

type AuthCardProps = {
  /** Encabezado de la pantalla (ya traducido). */
  title: string;
  children: ReactNode;
};

/** Tarjeta centrada de las pantallas de acceso (inicio de sesión, recuperación, acceso no autorizado). */
export function AuthCard({ title, children }: AuthCardProps) {
  return (
    <div className="flex flex-1 items-start justify-center p-4 sm:items-center sm:p-6">
      <section className="flex w-full max-w-sm flex-col gap-5 rounded-xl border border-turnix-blue-border bg-white p-6 text-abyss shadow-sm">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {children}
      </section>
    </div>
  );
}
