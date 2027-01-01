import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { Logo } from './Logo';
import { PrimaryNav } from './PrimaryNav';
import { resolveNavigation, serviceHomePath } from './navigation';

type MobileMenuProps = {
  open: boolean;
  /** Pide abrir o cerrar el panel: al navegar, con Escape, al pulsar fuera o con «Cerrar menú». */
  onOpenChange: (open: boolean) => void;
};

/**
 * Menú de un servicio por debajo de 768 px: un panel modal que entra desde la izquierda con el
 * logo y la navegación principal, siempre desplegada. Radix atrapa el foco, bloquea el
 * desplazamiento y oculta el resto a los lectores de pantalla; al cerrarse, el foco vuelve al
 * botón que lo abrió.
 */
export function MobileMenu({ open, onOpenChange }: MobileMenuProps) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { serviceId } = resolveNavigation(pathname);
  // El botón que abre el panel vive fuera de él (en la barra superior): se recuerda al abrir.
  const openerRef = useRef<HTMLElement | null>(null);

  const close = () => {
    onOpenChange(false);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-abyss/40" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={() => {
            openerRef.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            openerRef.current?.focus();
          }}
          className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl focus:outline-none data-[state=open]:animate-slide-in-left motion-reduce:animate-none"
        >
          <Dialog.Title className="sr-only">{t('layout.mobileMenuTitle')}</Dialog.Title>
          <div className="flex h-16 shrink-0 items-center justify-between border-b border-turnix-blue-border px-3">
            <Link
              to={serviceHomePath(serviceId)}
              onClick={close}
              className="rounded-xl p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-abyss focus-visible:ring-offset-2"
            >
              <Logo variant="full" />
            </Link>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={t('layout.closeMenu')}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-abyss hover:bg-neutral-gray focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-abyss focus-visible:ring-offset-2"
              >
                <X aria-hidden="true" className="h-6 w-6" />
              </button>
            </Dialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto p-2">
            <PrimaryNav onNavigate={close} />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
