import { Navigate, Route, Routes } from 'react-router';
import { InProgress } from '@/components/InProgress';
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { StatusPage } from '@/features/status/StatusPage';
import { UiCatalogPage } from '@/features/ui-catalog/UiCatalogPage';
import { isUiCatalogEnabled } from '@/lib/config';
import { App } from './App';
import { HomeRoute } from './HomeRoute';
import { NotFoundPage } from './NotFoundPage';
import { PlainLayout } from './PlainLayout';
import { RequireSession } from './RequireSession';
import { ServiceScope } from './ServiceScope';
import { SERVICE_HOME_ROUTE, serviceRoutes } from './navigation';

/**
 * Tabla de rutas de la aplicación. Se monta con el router del navegador o, en tests, con
 * `MemoryRouter`. Todo exige sesión salvo el inicio de sesión y la recuperación de contraseña.
 *
 * Las rutas de trabajo empiezan por el UUID del Servicio (`/:serviceId/…`) y se generan del
 * modelo de navegación; las rutas fijas ganan por ser estáticas. Cualquier otro primer tramo cae
 * en `ServiceScope`, que muestra «Página no encontrada» si no es un servicio del usuario.
 *
 * Dos layouts: `ServiceScope` pinta `AppShell` (menú lateral y barra superior) dentro de un
 * servicio; el resto de pantallas van en `PlainLayout`, sin menú.
 */
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<App />}>
        <Route element={<PlainLayout />}>
          <Route path="login" element={<LoginPage />} />
          <Route path="recuperar-contrasena" element={<ForgotPasswordPage />} />
        </Route>
        <Route element={<RequireSession />}>
          <Route element={<PlainLayout />}>
            <Route index element={<HomeRoute />} />
            <Route path="estado" element={<StatusPage />} />
            {isUiCatalogEnabled() ? <Route path="catalogo-ui" element={<UiCatalogPage />} /> : null}
          </Route>
          <Route path=":serviceId" element={<ServiceScope />}>
            <Route index element={<Navigate replace to={SERVICE_HOME_ROUTE} />} />
            {serviceRoutes().map((route) => (
              <Route
                key={route.path}
                path={route.path}
                element={
                  route.kind === 'view' ? <InProgress /> : <Navigate replace to={route.to} />
                }
              />
            ))}
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Route>
    </Routes>
  );
}
