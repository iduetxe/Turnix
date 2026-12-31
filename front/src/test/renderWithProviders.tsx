import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { render, renderHook } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { createQueryClient } from '@/app/createQueryClient';
import '@/i18n';

type ProviderOptions = {
  /** Ruta inicial del router (por defecto `/`). */
  route?: string;
  /** `QueryClient` propio (por defecto, uno nuevo sin reintentos). */
  queryClient?: QueryClient;
};

function createTestQueryClient(): QueryClient {
  return createQueryClient({ retry: false });
}

function createWrapper(queryClient: QueryClient, route: string) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>
      </QueryClientProvider>
    );
  };
}

/** Renderiza con router (`MemoryRouter`), un `QueryClient` nuevo sin reintentos e i18n. */
export function renderWithProviders(
  ui: ReactElement,
  { route = '/', queryClient = createTestQueryClient() }: ProviderOptions = {},
) {
  return { ...render(ui, { wrapper: createWrapper(queryClient, route) }), queryClient };
}

/** Igual que `renderWithProviders`, para hooks. */
export function renderHookWithProviders<Result>(
  hook: () => Result,
  { route = '/', queryClient = createTestQueryClient() }: ProviderOptions = {},
) {
  return { ...renderHook(hook, { wrapper: createWrapper(queryClient, route) }), queryClient };
}
