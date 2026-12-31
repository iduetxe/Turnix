# web-architecture Specification

## Purpose

Define la estructura por capas del código del front, sus reglas no negociables y cómo se validan automáticamente, para que cualquier persona o agente que programe en `front/` reciba un fallo en cuanto incumpla una regla.

## Requirements

### Requirement: Estructura por capas de front/src
El código de `front/src/` SHALL organizarse solo en las capas `app/`, `api/`, `auth/`, `features/<funcionalidad>/`, `components/`, `i18n/`, `lib/` y `test/`, más `main.tsx` y los ficheros de declaración de tipos. `pnpm lint` MUST fallar si existe un fichero de código fuera de esas capas.

#### Scenario: Fichero fuera de las capas
- **GIVEN** un fichero `front/src/utils/format.ts`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error señalando que el fichero no pertenece a ninguna capa conocida

#### Scenario: Fichero dentro de una funcionalidad
- **GIVEN** un fichero `front/src/features/home/HomePage.tsx`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** no se reporta ningún error de estructura para ese fichero

### Requirement: Fronteras entre capas
Cada capa SHALL importar solo de las capas permitidas: `app` de todas menos `test`; `features/X` de su propia funcionalidad, `api`, `auth`, `components`, `i18n` y `lib`; `auth` de `auth`, `api`, `i18n` y `lib`; `components` de `components`, `i18n` y `lib`; `api` de `api` y `lib`; `i18n` de `i18n`; `lib` de `lib`. Solo los tests y `test/` MAY importar de `test/`. Cualquier otra importación MUST hacer fallar `pnpm lint`.

#### Scenario: Una funcionalidad importa de otra
- **GIVEN** `features/requests/RequestForm.tsx` importa de `features/roster-editor/RosterGrid.tsx`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error de frontera entre capas en `RequestForm.tsx`

#### Scenario: Un componente reutilizable importa del API
- **GIVEN** `components/Button.tsx` importa de `api/client.ts`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error de frontera entre capas

#### Scenario: lib importa de una funcionalidad
- **GIVEN** `lib/dates.ts` importa de `features/home/HomePage.tsx`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error de frontera entre capas

#### Scenario: Código de producción importa helpers de test
- **GIVEN** `features/home/HomePage.tsx` importa de `test/renderWithProviders.tsx`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error de frontera entre capas

#### Scenario: Importación permitida
- **GIVEN** `features/home/HomePage.tsx` importa de `components/` y de `lib/config.ts`, y `features/home/HomePage.test.tsx` importa de `test/renderWithProviders.tsx`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** no se reporta ningún error de frontera

### Requirement: Textos visibles solo desde i18n
Los componentes MUST NOT contener textos visibles literales, ni como texto JSX ni en los atributos `aria-label`, `title`, `placeholder` y `alt`; deben obtenerse de los ficheros de `i18n/`. `pnpm lint` MUST fallar ante un literal y `pnpm typecheck` MUST fallar si se usa una clave de traducción que no existe en `es.json`.

#### Scenario: Texto literal en JSX
- **GIVEN** un componente que renderiza `<p>Guardar cambios</p>`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error de texto literal en ese componente

#### Scenario: Atributo accesible literal
- **GIVEN** un componente con `<button aria-label="Cerrar">`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error de texto literal

#### Scenario: Clave de traducción inexistente
- **GIVEN** un componente que llama a `t('app.titel')` y `es.json` no contiene esa clave
- **WHEN** se ejecuta `pnpm typecheck`
- **THEN** termina con error de tipos en esa llamada

#### Scenario: Los tests pueden usar literales
- **GIVEN** un test `HomePage.test.tsx` que busca `screen.getByText('Entorno: dev')`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** no se reporta error de texto literal en el test

### Requirement: APIs y construcciones prohibidas
El código de producción de `front/src/` MUST NOT usar `localStorage` ni `sessionStorage`, `console`, `dangerouslySetInnerHTML`, `export default` ni comentarios `@ts-ignore`. `fetch` solo MAY usarse en `api/`, los módulos de Firebase solo en `auth/` y `new Date`/`Date.now` solo en `lib/`. `pnpm lint` MUST fallar ante cada incumplimiento.

#### Scenario: Token guardado a mano
- **GIVEN** `features/home/HomePage.tsx` llama a `localStorage.setItem('token', value)`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error de API prohibida

#### Scenario: Traza en consola
- **GIVEN** un componente con `console.log(user)`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error de `console`

#### Scenario: HTML sin escapar
- **GIVEN** un componente con `dangerouslySetInnerHTML`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error de construcción prohibida

#### Scenario: Llamada HTTP fuera de la capa api
- **GIVEN** `features/home/useStatus.ts` llama a `fetch('/api/v1/ping')`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error que indica que las llamadas HTTP van por el cliente de `api/`

#### Scenario: Firebase fuera de auth
- **GIVEN** `features/home/HomePage.tsx` importa de `firebase/auth`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error de importación restringida

#### Scenario: Fechas fuera de lib
- **GIVEN** `features/home/HomePage.tsx` contiene `new Date()`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error que indica que las fechas se manejan con las utilidades de `lib/`

#### Scenario: Exportación por defecto
- **GIVEN** `components/Button.tsx` contiene `export default function Button`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error de exportación por defecto

#### Scenario: Silenciar el compilador
- **GIVEN** un fichero con un comentario `// @ts-ignore`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error

### Requirement: Desactivar reglas exige justificación
Un comentario `eslint-disable*` MUST incluir una justificación tras `--`, y las reglas de fronteras, de estructura y de textos literales MUST NOT poder desactivarse con comentarios. Un `eslint-disable` que no desactiva nada también MUST hacer fallar `pnpm lint`.

#### Scenario: Desactivar sin justificar
- **GIVEN** un fichero con `// eslint-disable-next-line @typescript-eslint/no-floating-promises` sin `-- <motivo>`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error que exige una justificación

#### Scenario: Desactivar una regla de arquitectura
- **GIVEN** un fichero con `// eslint-disable-next-line boundaries/dependencies -- lo necesito` delante de una importación entre funcionalidades
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error que indica que esa regla no puede desactivarse

### Requirement: Cliente de API generado desde el contrato
Los tipos y el cliente de API del front SHALL generarse desde `docs/contracts/openapi.yaml` con `pnpm generate:api` y versionarse en `front/src/api/`. `pnpm lint` MUST fallar si el cliente generado no coincide con el que produce el contrato actual, e indicar el comando para regenerarlo.

#### Scenario: Contrato cambiado sin regenerar
- **GIVEN** `docs/contracts/openapi.yaml` añade un campo a `PingResponse` y no se ha ejecutado `pnpm generate:api`
- **WHEN** se ejecuta `pnpm lint` en `front/`
- **THEN** termina con error y el mensaje contiene `pnpm generate:api`

#### Scenario: Cliente generado editado a mano
- **GIVEN** se edita a mano el fichero generado en `front/src/api/`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error de cliente desactualizado

#### Scenario: Cliente al día
- **GIVEN** el cliente generado coincide con el contrato
- **WHEN** se ejecuta `pnpm lint`
- **THEN** la comprobación del cliente termina con éxito

### Requirement: Formato uniforme
Todo el código y la configuración de `front/` SHALL respetar el formato de Prettier del proyecto; `pnpm lint` MUST fallar si algún fichero no lo respeta, salvo los excluidos en `.prettierignore`.

#### Scenario: Fichero sin formatear
- **GIVEN** un fichero `.tsx` con la indentación alterada
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error que indica el fichero y que se corrige con `pnpm format`

### Requirement: Tests unitarios aislados de la red
Los tests unitarios MUST ejecutarse sin red real. Cualquier petición HTTP que no esté simulada en un test MUST hacer fallar ese test.

#### Scenario: Petición no simulada
- **GIVEN** un test unitario que monta un componente que llama a un endpoint sin simulación definida
- **WHEN** se ejecuta `pnpm test`
- **THEN** el test falla indicando la petición no simulada

#### Scenario: Petición simulada
- **GIVEN** un test que define la respuesta simulada de `GET /api/v1/ping`
- **WHEN** se ejecuta `pnpm test`
- **THEN** el componente recibe la respuesta simulada y el test pasa

### Requirement: Cobertura mínima de tests
`pnpm test` SHALL medir la cobertura de `front/src/` y MUST fallar si las líneas, ramas, funciones o sentencias cubiertas bajan del 80 %. Quedan excluidos el cliente generado, `main.tsx`, `test/` y los ficheros de declaración de tipos.

#### Scenario: Cobertura insuficiente
- **GIVEN** un módulo nuevo en `lib/` sin tests que deja la cobertura de líneas en el 72 %
- **WHEN** se ejecuta `pnpm test`
- **THEN** termina con error que indica el umbral no alcanzado

#### Scenario: Cobertura suficiente
- **GIVEN** todos los tests pasan y la cobertura es del 80 % o más en las cuatro métricas
- **WHEN** se ejecuta `pnpm test`
- **THEN** termina con éxito

### Requirement: Presupuesto de bundle inicial
`pnpm build` MUST fallar si el JavaScript que se carga al abrir la aplicación (el punto de entrada y sus importaciones estáticas) supera 250 kB comprimido con gzip, e informar del tamaño medido y del límite.

#### Scenario: Bundle por encima del límite
- **GIVEN** un build cuyo JavaScript inicial ocupa 262 kB gzip
- **WHEN** se ejecuta `pnpm build`
- **THEN** termina con error y el mensaje muestra `262` kB medidos frente a `250` kB permitidos

#### Scenario: Bundle dentro del límite
- **GIVEN** un build cuyo JavaScript inicial ocupa 120 kB gzip
- **WHEN** se ejecuta `pnpm build`
- **THEN** termina con éxito e informa del tamaño medido

### Requirement: Página no encontrada
Una ruta de la aplicación que no existe SHALL mostrar una página «Página no encontrada», con un encabezado de nivel 1 y un enlace «Volver al inicio» que lleva a `/`, en español, desde i18n y sin violaciones de accesibilidad detectables por axe.

#### Scenario: Ruta desconocida
- **WHEN** una persona abre `/cualquier/ruta`
- **THEN** ve un encabezado de nivel 1 «Página no encontrada» y un enlace «Volver al inicio»

#### Scenario: Volver al inicio
- **GIVEN** una persona en la página no encontrada
- **WHEN** pulsa «Volver al inicio»
- **THEN** ve la página inicial con el encabezado `Turnix`

### Requirement: Validación local antes del commit
El hook `pre-commit` del repositorio MUST ejecutar `pnpm lint` y `pnpm typecheck` de `front/` cuando el commit toque algún fichero de `front/`, y rechazar el commit si fallan o si `pnpm` no está disponible. Los commits que no tocan `front/` MUST NOT ejecutar estas comprobaciones.

#### Scenario: Commit en front con lint fallido
- **GIVEN** un commit que toca `front/src/features/home/HomePage.tsx` y `pnpm lint` falla
- **WHEN** se ejecuta `git commit`
- **THEN** el commit se rechaza y el mensaje indica qué comprobación del front ha fallado

#### Scenario: Commit en front sin pnpm
- **GIVEN** un commit que toca `front/` y `pnpm` no está en el `PATH`
- **WHEN** se ejecuta `git commit`
- **THEN** el commit se rechaza con un mensaje que pide instalar `pnpm`

#### Scenario: Commit en front con comprobaciones correctas
- **GIVEN** un commit que toca `front/` y `pnpm lint` y `pnpm typecheck` pasan
- **WHEN** se ejecuta `git commit`
- **THEN** el commit se acepta

#### Scenario: Commit que no toca front
- **GIVEN** un commit que solo toca `docs/adr/`
- **WHEN** se ejecuta `git commit`
- **THEN** no se ejecuta ninguna comprobación del front

### Requirement: Validación inmediata en las ediciones de agentes
Cuando un agente de Claude Code crea o edita un fichero `.ts` o `.tsx` de `front/`, un hook SHALL ejecutar ESLint sobre ese fichero y, si hay errores, MUST devolvérselos al agente como bloqueo para que los corrija. Los ficheros fuera de `front/`, los que no son TypeScript y el cliente generado MUST ignorarse. Si las dependencias del front no están instaladas, el hook MUST avisar sin bloquear.

#### Scenario: Edición con errores
- **GIVEN** un agente escribe en `front/src/features/home/HomePage.tsx` un `<p>Hola</p>` literal
- **WHEN** termina la edición
- **THEN** el hook devuelve al agente el error de ESLint con la regla y la línea, como bloqueo

#### Scenario: Edición correcta
- **GIVEN** un agente edita un fichero de `front/src/` que pasa ESLint
- **WHEN** termina la edición
- **THEN** el hook termina sin errores ni salida de bloqueo

#### Scenario: Fichero fuera de front
- **GIVEN** un agente edita `back/src/turnix_back/main.py`
- **WHEN** termina la edición
- **THEN** el hook no ejecuta ESLint

#### Scenario: Dependencias sin instalar
- **GIVEN** `front/node_modules` no existe
- **WHEN** un agente edita un fichero `.tsx` de `front/`
- **THEN** el hook muestra un aviso para ejecutar `pnpm install` y no bloquea la edición
