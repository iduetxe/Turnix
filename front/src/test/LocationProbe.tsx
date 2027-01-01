import { screen } from '@testing-library/react';
import { useLocation } from 'react-router';

/**
 * Testigo de la ruta actual: se monta junto a lo que se prueba (`<><AppRoutes /><LocationProbe /></>`)
 * para leer con `currentPath()` a qué URL se ha llegado tras una redirección o una navegación.
 */
export function LocationProbe() {
  const location = useLocation();
  return <span data-testid="location">{location.pathname}</span>;
}

/** Ruta en la que está el router (la que pinta `LocationProbe`). */
export function currentPath(): string | null {
  return screen.getByTestId('location').textContent;
}
