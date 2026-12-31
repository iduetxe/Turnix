import { BrowserRouter } from 'react-router';
import { AppRoutes } from './AppRoutes';

/** Router del navegador (Firebase Hosting reescribe cualquier ruta a `index.html`). */
export function AppRouter() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
