import { Route, Routes } from 'react-router';
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { HomePage } from '@/features/home/HomePage';
import { UiCatalogPage } from '@/features/ui-catalog/UiCatalogPage';
import { isUiCatalogEnabled } from '@/lib/config';
import { App } from './App';
import { NotFoundPage } from './NotFoundPage';
import { RequireSession } from './RequireSession';

/**
 * Tabla de rutas de la aplicación. Se monta con el router del navegador o, en tests, con
 * `MemoryRouter`. Todo exige sesión salvo el inicio de sesión y la recuperación de contraseña.
 */
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<App />}>
        <Route path="login" element={<LoginPage />} />
        <Route path="recuperar-contrasena" element={<ForgotPasswordPage />} />
        <Route element={<RequireSession />}>
          <Route index element={<HomePage />} />
          {isUiCatalogEnabled() ? <Route path="catalogo-ui" element={<UiCatalogPage />} /> : null}
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
