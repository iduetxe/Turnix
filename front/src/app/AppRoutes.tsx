import { Route, Routes } from 'react-router';
import { HomePage } from '@/features/home/HomePage';
import { UiCatalogPage } from '@/features/ui-catalog/UiCatalogPage';
import { isUiCatalogEnabled } from '@/lib/config';
import { App } from './App';
import { NotFoundPage } from './NotFoundPage';

/** Tabla de rutas de la aplicación. Se monta con el router del navegador o, en tests, con `MemoryRouter`. */
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<App />}>
        <Route index element={<HomePage />} />
        {isUiCatalogEnabled() ? <Route path="catalogo-ui" element={<UiCatalogPage />} /> : null}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
