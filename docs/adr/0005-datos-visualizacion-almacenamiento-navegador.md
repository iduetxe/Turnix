# ADR 0005 — Datos de visualización en el almacenamiento del navegador

## Estado

Aceptado (enero 2027). Cambio de OpenSpec `navigation-layout` (issue #43).

Enmienda la fila «Sin `localStorage` ni `sessionStorage`» del punto 2 del [ADR 0004](0004-arquitectura-front.md). El resto del ADR 0004 sigue vigente.

## Contexto

- El [ADR 0004](0004-arquitectura-front.md) (punto 2) prohíbe `localStorage` y `sessionStorage` en todo el código del front, sin excepciones, y lo valida con `no-restricted-globals` y `no-restricted-properties` en [`front/eslint.config.ts`](../../front/eslint.config.ts). El motivo es de seguridad: que nadie guarde a mano un token o un dato personal. La sesión la conserva el SDK de Firebase con su propia persistencia ([arquitectura §8.1](../architecture.md#81-sesión-y-acceso-en-el-front)) y el estado del servidor, TanStack Query.
- La issue #43 introduce el layout de navegación, con un menú lateral que se pliega a solo iconos. El menú debe aparecer desplegado la primera vez y **conservar el último estado elegido entre visitas** en el mismo navegador.
- Ese dato es de presentación: no identifica a nadie, no pertenece a ningún Servicio y no da acceso a nada. Con la prohibición absoluta no hay dónde guardarlo en el navegador.
- Se esperan más datos de este tipo a medida que lleguen las pantallas del MVP. Conviene fijar el criterio ahora, con una barrera automática, en lugar de abrir una excepción distinta cada vez.
- El aislamiento entre Servicios (PRD §6) y la decisión de que el Servicio vaya en la ruta ([ADR 0002](0002-autorizacion-bd-servicio-en-ruta.md)) no admiten que el navegador guarde datos de un Servicio ni un «Servicio activo».

## Decisión

1. **Se permiten `localStorage` y `sessionStorage` para datos de visualización**, y solo para eso.
   - `localStorage`: lo que se recuerda entre visitas.
   - `sessionStorage`: lo que solo dura la sesión de la pestaña.
   - Un dato de visualización describe cómo se presenta la interfaz en ese navegador. El primero, y el único hoy, es «menú lateral plegado o desplegado».
2. **Solo desde un módulo de `lib/`:** `front/src/lib/displayStorage.ts`. El resto del código usa sus funciones y nunca toca el almacenamiento directamente.
3. **El lint sigue siendo la barrera.** Las reglas `no-restricted-globals` y `no-restricted-properties` de [`front/eslint.config.ts`](../../front/eslint.config.ts):
   - permiten los globales `localStorage` y `sessionStorage` solo en ese módulo y en su test unitario (`displayStorage.test.ts`), que necesita preparar e inspeccionar el almacenamiento;
   - los siguen rechazando en cualquier otro fichero, incluidos el resto de `lib/`, los demás tests y `tests/`;
   - siguen rechazando `window.localStorage` y `window.sessionStorage` en todos los ficheros, también en el módulo, que usa los globales;
   - muestran un mensaje que nombra las dos alternativas: la sesión la gestiona Firebase y los datos de visualización van por `lib/displayStorage`.
4. **Lista cerrada de datos.** El tipo `DisplayPreferences` del módulo enumera todo lo que se guarda; hoy, `{ sidebarCollapsed: boolean }`, con el menú desplegado como valor por defecto. Añadir un dato es añadir un campo a ese tipo, a la vista en la revisión.
5. **Una sola clave.** Las preferencias se guardan en `localStorage` bajo la clave `turnix.displayPreferences`, como un objeto JSON.
6. **Lectura validada y tolerante a fallos.**
   - Al leer se valida campo a campo: un valor que no es del tipo esperado vuelve a su valor por defecto y las claves desconocidas se descartan, de modo que desaparecen al volver a guardar.
   - Si el almacenamiento está bloqueado (modo privado, cuota, política del navegador) o su contenido no es válido, la lectura devuelve los valores por defecto y guardar no hace nada. La aplicación sigue funcionando y no muestra ningún error.
7. **Nunca tokens, datos personales ni datos de un Servicio.** La sesión sigue gestionándola el SDK de Firebase; el código propio no guarda tokens. Lo guardado tampoco contiene identificadores de usuario ni de Servicio: es una preferencia del navegador, no de una persona ni de un tenant.
8. **`sessionStorage` queda permitido en el módulo, sin uso todavía.** Hoy el módulo solo ofrece preferencias persistentes. El primer dato que solo deba durar la sesión de la pestaña añadirá ahí su función.

Los requisitos verificables están en la spec `web-architecture` del cambio («APIs y construcciones prohibidas» y «Datos de visualización en el navegador»); las reglas de trabajo, en [`front/AGENTS.md`](../../front/AGENTS.md).

## Alternativas consideradas

- **Permitir `localStorage` y `sessionStorage` en cualquier fichero y dejar el criterio a la revisión humana.** Se pierde la barrera automática contra guardar un token por descuido, que es justo lo que protegía el ADR 0004. Descartada.
- **Guardar la preferencia en el back.** Exige contrato, tabla y endpoint para un dato de presentación, y una petición antes de saber cómo pintar el menú. Descartada.
- **Una cookie.** Viaja al servidor en cada petición al origen del front sin que nadie la necesite allí, y `document.cookie` sería otra API de almacenamiento que acotar con el lint, con el mismo riesgo y peor ergonomía. Descartada.
- **No recordarlo.** El menú volvería a aparecer desplegado en cada visita y en cada recarga, y la issue #43 pide que conserve el estado. Descartada.

## Consecuencias

- **Positivas**
  - El menú recuerda su estado sin contrato, sin back y sin ninguna petición.
  - La protección del ADR 0004 se mantiene: fuera de un único fichero, usar el almacenamiento del navegador sigue haciendo fallar `pnpm lint` al editar, al hacer commit y en la PR.
  - Todo lo que el front guarda en el navegador se lee en un solo fichero y en un solo tipo; ampliarlo es un cambio visible en la revisión.
  - Un almacenamiento bloqueado o con contenido no válido no rompe la aplicación.
- **Negativas / a vigilar**
  - **La regla deja de ser absoluta.** «Nunca» pasa a ser «solo en este módulo y solo datos de visualización». El lint comprueba *dónde* se usa el almacenamiento, no *qué* se guarda: que un campo nuevo de `DisplayPreferences` sea de verdad un dato de visualización queda a la revisión humana.
  - La preferencia es del navegador: no se sincroniza entre pestañas ni entre dispositivos, y no distingue entre personas que usen el mismo navegador.
  - Un dato que deba seguir al usuario entre dispositivos, o que dependa del Servicio, no cabe en esta regla: necesita contrato y back, y otra decisión.
  - Los tests que no son el del módulo no pueden tocar el almacenamiento: comprueban la persistencia volviendo a montar o recargando.
  - Si se revierte el cambio, la clave `turnix.displayPreferences` que quede en algún navegador es inofensiva: el código anterior no la lee.
