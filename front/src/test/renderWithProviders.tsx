import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { render, renderHook } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { MemoryRouter, type InitialEntry } from 'react-router';
import { MY_SERVICES_QUERY_KEY, type ServiceSummary } from '@/api/services';
import { createQueryClient } from '@/app/createQueryClient';
import { AuthProvider } from '@/auth/AuthProvider';
import { FakeAuthGateway, TEST_USER } from './FakeAuthGateway';
import '@/i18n';

/** Sesión inicial del doble de Firebase, o un doble ya preparado por el test. */
export type AuthOption =
  | { status: 'signedIn'; token?: string }
  | { status: 'signedOut' }
  | { status: 'loading' }
  | { gateway: FakeAuthGateway };

type ProviderOptions = {
  /** Ruta inicial del router (por defecto `/`); admite `{ pathname, state }`. */
  route?: InitialEntry;
  /** `QueryClient` propio (por defecto, uno nuevo sin reintentos). */
  queryClient?: QueryClient;
  /** Sesión (por defecto, iniciada con el token `token-de-prueba`). */
  auth?: AuthOption;
  /**
   * Servicios del usuario: `useMyServices()` los entrega desde el primer render. Sin esta opción
   * se resuelve la lista real (hoy, el servicio de ejemplo), que pasa antes por `pending`.
   */
  services?: ServiceSummary[];
};

function createTestQueryClient(): QueryClient {
  return createQueryClient({ retry: false });
}

/**
 * Fija la lista de servicios del usuario como dato inicial de su query. Va en los valores por
 * defecto de la query y no en la caché para que sobreviva al `queryClient.clear()` del cierre de
 * sesión.
 */
function seedServices(queryClient: QueryClient, services: ServiceSummary[] | undefined): void {
  if (services !== undefined) {
    queryClient.setQueryDefaults(MY_SERVICES_QUERY_KEY, {
      initialData: services,
      staleTime: Infinity,
    });
  }
}

function createGateway(auth: AuthOption): FakeAuthGateway {
  if ('gateway' in auth) {
    return auth.gateway;
  }
  switch (auth.status) {
    case 'signedIn':
      return new FakeAuthGateway(
        auth.token === undefined ? { user: TEST_USER } : { user: TEST_USER, token: auth.token },
      );
    case 'signedOut':
      return new FakeAuthGateway({ user: null });
    case 'loading':
      return new FakeAuthGateway();
  }
}

function createWrapper(queryClient: QueryClient, gateway: FakeAuthGateway, route: InitialEntry) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <AuthProvider gateway={gateway}>
          <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );
  };
}

/**
 * Renderiza con router (`MemoryRouter`), un `QueryClient` nuevo sin reintentos, i18n, la sesión
 * de un `FakeAuthGateway` (devuelto como `gateway`) y, con `services`, los servicios del usuario.
 */
export function renderWithProviders(
  ui: ReactElement,
  {
    route = '/',
    queryClient = createTestQueryClient(),
    auth = { status: 'signedIn' },
    services,
  }: ProviderOptions = {},
) {
  const gateway = createGateway(auth);
  seedServices(queryClient, services);
  return {
    ...render(ui, { wrapper: createWrapper(queryClient, gateway, route) }),
    queryClient,
    gateway,
  };
}

/** Igual que `renderWithProviders`, para hooks. */
export function renderHookWithProviders<Result>(
  hook: () => Result,
  {
    route = '/',
    queryClient = createTestQueryClient(),
    auth = { status: 'signedIn' },
    services,
  }: ProviderOptions = {},
) {
  const gateway = createGateway(auth);
  seedServices(queryClient, services);
  return {
    ...renderHook(hook, { wrapper: createWrapper(queryClient, gateway, route) }),
    queryClient,
    gateway,
  };
}
