import { Navigate } from 'react-router';
import { useMyServices } from '@/api/services';
import { ChooseServicePage } from '@/features/services/ChooseServicePage';
import { serviceHomePath } from './navigation';

/**
 * Inicio (`/`): con acceso a un solo servicio lleva a sus Cuadrantes; con varios o con ninguno,
 * a «Elige un servicio», que también pinta la carga y el error de la lista.
 */
export function HomeRoute() {
  const services = useMyServices();
  const [onlyService, ...otherServices] = services.data ?? [];

  if (onlyService !== undefined && otherServices.length === 0) {
    return <Navigate replace to={serviceHomePath(onlyService.id)} />;
  }
  return <ChooseServicePage servicePath={serviceHomePath} />;
}
