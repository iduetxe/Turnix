import { useMe } from '@/api/me';
import { useSession } from '@/auth/useSession';

/**
 * Datos de `GET /api/v1/me` atados a la sesión: solo se piden con sesión iniciada y sin `403`
 * (design D4). `active` indica si hay que mostrar la zona de usuario.
 */
export function useSessionMe() {
  const { session } = useSession();
  const active = session.status === 'signedIn' && !session.forbidden;
  const me = useMe({ enabled: active });
  return { active, me };
}
