import { useState } from 'react';
import { readDisplayPreferences, writeDisplayPreferences } from '@/lib/displayStorage';

/**
 * Estado plegado del menú lateral. Es una preferencia del navegador (vale para todos los
 * servicios): el valor inicial se lee de forma síncrona, para que el menú no «salte» al cargar, y
 * cada cambio se guarda. Si no se puede guardar, el menú se pliega igual y no se recuerda.
 */
export function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(() => readDisplayPreferences().sidebarCollapsed);

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    writeDisplayPreferences({ sidebarCollapsed: next });
  };

  return { collapsed, toggle };
}
