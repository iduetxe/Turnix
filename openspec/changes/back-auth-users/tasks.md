# Tasks

> **Orden**
> - El contrato de autenticación ya está definido en `docs/contracts/README.md` (#25); `openapi.yaml` lo genera el back, así que no hay tarea de contrato previa: el grupo 8 (`docs`) commitea el contrato regenerado.
> - Grupo 1 (norma de estructura) va primero; todo lo demás depende de él.
> - Grupo 2 depende de 1. Los grupos 3 (`repo`) y 4 (`arch`) dependen de 2 y pueden ir en paralelo con 5–7.
> - 5 → 6 → 7 en secuencia. 8 depende de 6 y 7. 9 depende de todo.
> - Ninguna tarea ejecuta `terraform apply`/`destroy` ni `gcloud` que modifique recursos; ninguna llama a Firebase ni a Cloud SQL reales.
>
> **Ciclo TDD** en cada unidad de `back`, desde `back/` y con `docker compose up -d db-test` para integración:
> 1. Escribir el test unitario (y el de integración si toca BD o endpoints).
> 2. Ejecutar `uv run pytest <ruta del test>` y ver **RED**.
> 3. Implementar.
> 4. Ejecutar el mismo comando y ver **GREEN**; al cerrar cada tarea, `uv run ruff check . && uv run ruff format --check . && uv run mypy src && uv run lint-imports` (este último a partir de 2.1).

## 1. back — Norma de estructura por módulos (primero) — spec `back-architecture`

- [ ] 1.1 Reescribir la sección Estructura de `back/AGENTS.md` según design D1–D3: árbol con `core/` y un módulo tipo; ficheros de nombre fijo y opcionales; responsabilidades y dirección de capas; reglas entre módulos; `_repository`/`_models` privados; módulos de plataforma (`users`, `services`) frente a módulos de tenant; tests espejo; cómo registrar un módulo nuevo en `[tool.importlinter]`; normalización con `core/normalization.py` y `core/types.py`. Actualizar también: driver `pg8000` (D5), comando `uv run lint-imports` en Comandos y en la definición de terminado, y corregir «Servicio activo elegido» por el Servicio en la ruta (ADR 0002). Verificación: la sección cubre todos los puntos del escenario «Norma completa» y no queda `services/` como capa técnica ni «Servicio activo» en `back/AGENTS.md` (`grep -n "Servicio activo\|psycopg" back/AGENTS.md` vacío).
- [ ] 1.2 Migrar el código existente a la estructura (sin cambios de comportamiento): `config.py` → `core/config.py`; `api/health.py`, `api/v1/ping.py`, `schemas/health.py`, `schemas/ping.py` → `health/router.py` y `health/schemas.py`; `api/dependencies.py` → `core/config.py` (`get_settings`); `api/openapi.py` y `api/v1/router.py` → `main.py` (registro de routers bajo `/api/v1`); borrar `api/` y `schemas/`. Mover los tests a espejo (`tests/unit/health/`, `tests/unit/core/`). Test unitario: los tests existentes de health, ping, CORS, config, dependencias del router `/api/v1` y `openapi_export`, movidos, pasan sin cambiar sus aserciones. Verificación: `uv run pytest` en verde y `uv run python -m turnix_back.openapi_export --check` en verde (contrato idéntico).

## 2. back — Arquitectura comprobada (depende de 1) — spec `back-architecture`

- [ ] 2.1 Añadir `import-linter` al grupo `dev` y la configuración `[tool.importlinter]` en `back/pyproject.toml` con los seis contratos de design D3. Verificación: `uv run lint-imports` → todos `KEPT`; después, para cada contrato, una importación temporal que lo viola (p. ej. `health/router.py` → `turnix_back.users._repository` con un módulo `users` mínimo, o `core/config.py` → `turnix_back.health`) da `BROKEN` y código ≠ 0, y se deshace sin commitear. Se anota en el informe la salida de cada contrato roto.

## 3. repo — Hook `pre-commit` y `AGENTS.md` raíz (depende de 2.1) — spec `back-architecture`

- [ ] 3.1 Test `.githooks/tests/pre-commit_test.sh` (mismo patrón: repos temporales, `uv` falso en `PATH` que registra sus invocaciones y permite fallar por subcomando): (a) commit en `back/` con `lint-imports` fallido → rechazado con el mensaje `cd back && uv run lint-imports`; (b) commit en `back/` con contrato y arquitectura correctos → aceptado; (c) commit solo en `front/` → aceptado y `uv` no invocado; (d) commit que solo toca `docs/contracts/openapi.yaml` → ejecuta el contrato y no `lint-imports`; (e) se mantienen los casos existentes (ramas protegidas, contrato, sin `uv`). RED con `sh .githooks/tests/pre-commit_test.sh` → ampliar `.githooks/pre-commit` (design D10) → GREEN y `shellcheck .githooks/pre-commit .githooks/tests/pre-commit_test.sh` limpio.
- [ ] 3.2 `AGENTS.md` raíz §5 (hooks): describir que el `pre-commit` ejecuta también `uv run --frozen lint-imports` desde `back/` cuando el commit toca `back/`. Verificación: el texto coincide con el comportamiento de 3.1.

## 4. arch — Arquitectura en CI (depende de 2.1) — spec `continuous-delivery`

- [ ] 4.1 Test: ampliar `.github/tests/test_workflows.py` para exigir en `back-checks.yml` un paso que ejecuta `uv run lint-imports`, después de `mypy` y antes de `pytest`. RED con `uv run --with pytest --with pyyaml pytest .github/tests/test_workflows.py` (o el comando que documente `arch/AGENTS.md`) → añadir el paso «Arquitectura (import-linter)» (design D10) → GREEN, y `actionlint` limpio si está disponible.

## 5. back — Persistencia y normalización (depende de 2.1) — specs `api-auth`

- [ ] 5.1 Dependencias `sqlalchemy`, `alembic`, `pg8000`, `cloud-sql-python-connector`, `firebase-admin`, `pydantic[email]` (design D12) y `uv lock`. Verificación: `uv sync --frozen` y `uv run pytest` en verde.
- [ ] 5.2 `core/normalization.py` (design D4). Test unitario `tests/unit/core/test_normalization.py`: todos los escenarios de «Normalización del email» y «Normalización del nombre» (mayúsculas y espacios; espacios internos y tabuladores; ` `; formato inválido `ana.perez@` y `"   "`; trim del nombre; espacios internos intactos; nombre vacío).
- [ ] 5.3 `core/errors.py` con las excepciones base y el handler `application/problem+json` registrado en `main.py`. Test unitario `tests/unit/core/test_errors.py`: una ruta de prueba que lanza cada excepción base responde con su código (401 con `WWW-Authenticate: Bearer`, 403, 404, 409, 422), `content-type` `application/problem+json` y `title` en español.
- [ ] 5.4 `core/types.py`: `Email`, `PersonName` (Pydantic) y `EmailType`, `PersonNameType` (SQLAlchemy). Test unitario `tests/unit/core/test_types.py`: un modelo Pydantic con `Email`/`PersonName` normaliza y rechaza los inválidos con error de validación; `process_bind_param` de los `TypeDecorator` normaliza el valor.
- [ ] 5.5 `core/config.py` (variables `DB_INSTANCE_CONNECTION_NAME`, `DB_NAME`, `DB_USER`, `DATABASE_URL`) y `core/database.py` (engine según D5, sesión por petición, `session_scope()`, Base, mixins UUID y timestamps). Test unitario `tests/unit/core/test_database.py`: con `DB_INSTANCE_CONNECTION_NAME` se construye el engine con el connector (falso) usando `ip_type=PRIVATE`, `enable_iam_auth=True`, `DB_USER` y `DB_NAME` y sin contraseña; sin él, con `DATABASE_URL`; sin ninguno, error de configuración claro.
- [ ] 5.6 `docker-compose.yml` con `db` y `db-test` (`postgres:17`), `.env.test` sin secretos reales, Alembic (`alembic.ini`, `alembic/env.py` que usa `core/database.py` e importa los `_models` de cada módulo) y fixture de integración que aplica las migraciones en `db-test`. Test de integración `tests/integration/core/test_database.py`: `SELECT 1` y `alembic upgrade head` → `downgrade base` → `upgrade head` sin errores.

## 6. back — Usuarios, autenticación y `GET /api/v1/me` (depende de 5) — specs `api-auth`, `api-contract`

- [ ] 6.1 `users/_models.py` (`User`, design D6) y migración Alembic revisada a mano. Test unitario `tests/unit/users/test_models.py`: valores por defecto (`is_active = true`, `is_super_admin = false`) y uso de `EmailType`/`PersonNameType`. Test de integración `tests/integration/users/test_models.py`: escenarios «Email repetido» y «Uid repetido» (la BD rechaza el duplicado); email guardado con mayúsculas y espacios queda normalizado.
- [ ] 6.2 `users/_repository.py`: `get_by_firebase_uid`, `get_by_email`, `add`. Test unitario `tests/unit/users/test_repository.py` limitado a lo que no necesita BD (si no hay lógica sin I/O, se justifica en el informe y cubre el de integración). Test de integración `tests/integration/users/test_repository.py`: busca por uid; busca por email con otra escritura (`ANA.PEREZ@example.com `) y lo encuentra; devuelve `None` si no existe.
- [ ] 6.3 `core/security.py`: `TokenVerifier` + implementación con `firebase_admin.auth.verify_id_token` (design D7). Test unitario `tests/unit/core/test_security.py` con `firebase_admin` simulado: token válido → `VerifiedToken(uid)`; token caducado, inválido o mal formado → `UnauthorizedError`; el token nunca aparece en logs ni en el mensaje de error.
- [ ] 6.4 `users/service.py` (`get_me`) y `auth/dependencies.py` (`get_current_user`, `HTTPBearer` con `scheme_name="bearerAuth"`). Test unitario `tests/unit/auth/test_dependencies.py` y `tests/unit/users/test_service.py` con verificador y repositorio falsos: sin cabecera → 401; token inválido → 401; uid inexistente → 403; usuario desactivado → 403; usuario activo → devuelve el usuario.
- [ ] 6.5 `users/schemas.py` (`MeResponse`), `users/dependencies.py` y `users/router.py` (`GET /api/v1/me`, `operationId` `getMe`, respuestas 401/403 declaradas) registrados en `main.py`; `API_CONTRACT_VERSION = "0.2.0"`. Test unitario `tests/unit/users/test_router.py` con `dependency_overrides`: 200 con `{name, email, is_super_admin}` igual a `docs/contracts/examples/me-response.json`; 401 y 403; el OpenAPI generado tiene `getMe`, `bearerAuth` (`http`/`bearer`/`JWT`) y `/health` y `/api/v1/ping` sin `security`. Test de integración `tests/integration/users/test_router.py` (BD real, verificador falso): escenarios de «Autorización resuelta en la base de datos» (uid inexistente, desactivado, retirada de permisos con el mismo token) y «Superadministrador autenticado»; `/health` y `/api/v1/ping` siguen respondiendo 200 sin token. Regenerar `docs/contracts/openapi.yaml` con `uv run python -m turnix_back.openapi_export` (lo commitea el grupo 8) y comprobar `--check` en verde.

## 7. back — Comando `create-superadmin` (depende de 6) — spec `api-auth`

- [ ] 7.1 `core/firebase.py`: `IdentityProvider` + implementación Admin SDK (`get_or_create_user(email, name)` sin contraseña, `generate_password_link(email)`). Test unitario `tests/unit/core/test_firebase.py` con `firebase_admin.auth` simulado: usuario existente → lo reutiliza sin crear; inexistente → lo crea sin contraseña; devuelve el enlace.
- [ ] 7.2 `users/service.create_superadmin` (design D8). Test unitario `tests/unit/users/test_service.py` con fakes: datos normalizados; email o nombre inválidos → error sin llamar al proveedor ni al repositorio; idempotencia (mismo email con otra escritura, cuenta en Firebase sin fila, usuario sin rol, usuario desactivado con aviso y estado intacto); fila con el mismo email y distinto uid → error sin cambios.
- [ ] 7.3 `users/cli.py`, `cli.py` raíz y script `turnix-back` en `[project.scripts]`. Test unitario `tests/unit/users/test_cli.py`: `--email`/`--name` obligatorios; `--password` no existe (código ≠ 0, nada creado); la salida contiene el enlace y ninguna contraseña ni token; datos inválidos → código ≠ 0 con mensaje en español. Test de integración `tests/integration/users/test_cli.py` (BD real, `IdentityProvider` falso): «Primer alta», «Repetición idempotente» y «Datos con mayúsculas y espacios».
- [ ] 7.4 Dockerfile: copiar `alembic.ini` y `alembic/` a `/app` para ejecutar migraciones y el CLI en el job. Verificación: `docker build --build-arg APP_VERSION=local-test -t turnix-back back/`; `docker run --rm turnix-back turnix-back --help` muestra `create-superadmin`; `docker run --rm turnix-back alembic --help` funciona; el escenario «Contenedor local» de `api-service` sigue respondiendo `pong`.

## 8. docs — Contrato y documentación (depende de 6 y 7)

- [ ] 8.1 Commitear `docs/contracts/openapi.yaml` regenerado (6.5) y actualizar `docs/contracts/README.md`: quitar *Pendiente (#27)*, versión `0.2.0`, cuerpo de error `application/problem+json`. Verificación: `npx @redocly/cli lint docs/contracts/openapi.yaml` sin errores y `cd back && uv run python -m turnix_back.openapi_export --check` en verde.
- [ ] 8.2 `docs/guides/first-superadmin.md`: quitar los *Pendiente (#27)*; argumentos finales (`--args="turnix-back,create-superadmin,--email,...,--name,..."`); normalización del email y nombre; migraciones previas (`--args="alembic,upgrade,head"`); comportamiento con usuario desactivado. `docs/guides/deploy-dev.md`: paso de migraciones en el job tras actualizar su imagen. Verificación: `grep -rn "Pendiente (#27)" docs/` vacío salvo lo que dependa de #28; enlaces relativos resuelven; solo datos ficticios.
- [ ] 8.3 `docs/architecture.md` §4: quitar *Pendiente (#27)* de la guía y mencionar la tabla `users` como fuente de verdad del usuario. `docs/glossary.md`: añadir `Usuario` → `User` con la definición confirmada por el humano: «Persona con cuenta para entrar en Turnix, identificada por Firebase Auth. Puede ser Superadministrador y pertenecer a uno o varios Servicios con un rol (administrador o trabajador). No es lo mismo que Trabajador: un trabajador de la plantilla puede no tener cuenta». Verificación: enlaces resuelven y el término coincide con el código.

## 9. Verificación integral (orquestador; depende de todo)

- [ ] 9.1 Desde `back/` con `db-test` levantado: `uv run ruff check . && uv run ruff format --check . && uv run mypy src && uv run lint-imports && uv run pytest && uv run python -m turnix_back.openapi_export --check` en verde. `sh .githooks/tests/pre-commit_test.sh` y los tests de `.github/tests/` en verde.
- [ ] 9.2 Hook real: con `core.hooksPath=.githooks`, preparar una importación prohibida en `back/` (p. ej. `health/router.py` → `turnix_back.users._repository`) y ejecutar `git commit` → rechazado con el mensaje de `lint-imports`; deshacer sin commitear y comprobar `git status` limpio.
- [ ] 9.3 Ningún fichero fuera de `back/`, `docs/`, `.githooks/`, `.github/`, `AGENTS.md` raíz y `openspec/changes/back-auth-users/` modificado (`git diff --stat origin/develop`); ningún secreto ni dato real; `openspec validate back-auth-users --strict` en verde.

## Workflow follow-up

- Abrir la PR contra `develop` con `Closes #27` y mover la tarea a **Review** (skill `commit-pr`).
- Tras el merge y el despliegue, el humano actualiza la imagen del job, aplica las migraciones y crea el primer superadministrador en `dev` siguiendo las guías.
- Archivar el cambio con `openspec archive back-auth-users` tras el merge.
