import { useQueryClient } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AppProviders } from './AppProviders';

function Probe() {
  const queryClient = useQueryClient();
  return <p>{`retry: ${String(queryClient.getDefaultOptions().queries?.retry)}`}</p>;
}

describe('AppProviders', () => {
  it('proporciona un QueryClient a sus hijos cuando se monta', () => {
    render(
      <AppProviders>
        <Probe />
      </AppProviders>,
    );

    expect(screen.getByText('retry: 1')).toBeInTheDocument();
  });
});
