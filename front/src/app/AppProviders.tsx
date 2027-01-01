import { QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import type { AuthGateway } from '@/auth/authGateway';
import { AuthProvider } from '@/auth/AuthProvider';
import { createFirebaseAuthGateway } from '@/auth/firebaseAuthGateway';
import { getFirebaseConfig } from '@/lib/config';
import { ConfigMissingPage } from './ConfigMissingPage';
import { createQueryClient } from './createQueryClient';

type AppProvidersProps = {
  children: ReactNode;
};

/** Crea el adaptador de Firebase si la configuración está completa (design D7). */
function createGateway(): AuthGateway | null {
  const config = getFirebaseConfig();
  if (config.status === 'missing') {
    return null;
  }
  const { apiKey, authDomain, projectId, emulatorUrl } = config;
  return createFirebaseAuthGateway(
    emulatorUrl === undefined
      ? { apiKey, authDomain, projectId }
      : { apiKey, authDomain, projectId, emulatorUrl },
  );
}

/**
 * Providers globales: estado del servidor (TanStack Query) y sesión con Firebase Auth. Sin
 * configuración de Firebase muestra un aviso en lugar de arrancar.
 */
export function AppProviders({ children }: AppProvidersProps) {
  const [queryClient] = useState(() => createQueryClient());
  const [gateway] = useState(createGateway);

  if (gateway === null) {
    return <ConfigMissingPage />;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider gateway={gateway}>{children}</AuthProvider>
    </QueryClientProvider>
  );
}
