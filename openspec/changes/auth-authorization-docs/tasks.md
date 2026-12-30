# Tasks

> Solo `docs/`, en un único grupo. El contrato va primero (1.1). Las tareas de documentación no llevan test unitario; su verificación se indica en cada tarea.
> No se edita `docs/contracts/openapi.yaml` (design D1); lo regenera #27.

## 1. docs — Contrato, ADR, arquitectura y guía — spec `api-auth`

- [x] 1.1 Contrato (primero, design D1/D2): en `docs/contracts/README.md`:
  - añadir la sección «Autenticación (`bearerAuth`)»: HTTP bearer con ID token de Firebase en `Authorization: Bearer`; `401` sin token o con token inválido/caducado; `403` si el uid no existe o está desactivado en la BD; `404`/`403` en `/api/v1/services/{service_id}/...`;
  - añadir la fila `GET /api/v1/me` → `getMe` → `{"name","email","is_super_admin"}` marcada *Pendiente (#27)*;
  - actualizar la nota de «hoy ambas son públicas»;
  - crear `docs/contracts/examples/me-response.json` con datos ficticios (`Ana Pérez Ficticia`, `ana.perez@example.com`, `true`).

  Verificación: `python3 -m json.tool docs/contracts/examples/me-response.json` válido; los enlaces relativos resuelven; `git diff --exit-code docs/contracts/openapi.yaml` (sin cambios). — verificado: json.tool OK, enlaces OK, openapi.yaml sin cambios (docs/contracts/README.md, docs/contracts/examples/me-response.json)
- [x] 1.2 ADR `docs/adr/0002-autorizacion-bd-servicio-en-ruta.md` (design D3), formato de ADR 0001, Estado «Aceptado», con origen en el cambio `auth-authorization-docs` (#25/#24):
  - contexto;
  - decisión: Firebase solo identifica; autorización en BD en cada petición con verificación local del token; Servicio en la ruta con 404/403; rutas sin tenant (`/api/v1/me`, alta de servicios, `/internal/*`); sin autorregistro (cuentas creadas con el Admin SDK);
  - alternativa descartada: custom claims (revocación con hasta 1 h de retraso, dos fuentes de verdad sin transacción común, límite de 1000 bytes);
  - consecuencias: una consulta a BD por petición, revocación inmediata, impacto multi-tenant.

  Verificación: tiene las 5 secciones y cubre los escenarios «ADR completo» de la spec. — verificado: 5 secciones, Estado Aceptado, 3 motivos de custom claims (docs/adr/0002-autorizacion-bd-servicio-en-ruta.md)
- [x] 1.3 `docs/architecture.md`:
  - §4 Seguridad: describir Firebase solo como identidad, la autorización en BD en cada petición, el Servicio en la ruta (404/403), las rutas sin tenant y la ausencia de autorregistro, con enlace al ADR 0002;
  - eliminar la frase *Pendiente* sobre el mecanismo del Servicio activo;
  - ajustar la fila «Autenticación» de §2 si hace falta.

  Verificación: `grep -n "Servicio activo está \*Pendiente\*" docs/architecture.md` sin resultados; el enlace al ADR resuelve. — verificado: grep sin resultados, enlace al ADR resuelve (docs/architecture.md)
- [x] 1.4 Guía `docs/guides/first-superadmin.md` (design D4), con aviso *Pendiente* hasta #27:
  - prerrequisitos: entorno desplegado (#26), acceso a la BD y credenciales de operador, sin secretos en el repo;
  - comando `uv run python -m turnix_back.cli create-superadmin --email … --name …`;
  - idempotencia;
  - obtención del enlace para fijar la contraseña (o «¿Has olvidado tu contraseña?»);
  - nunca contraseñas en argumentos ni logs;
  - verificación con login y `GET /api/v1/me` (`is_super_admin: true`).

  Usar solo datos ficticios y enlazar la guía desde `docs/guides/deploy-dev.md`. Verificación: los enlaces relativos resuelven en ambas direcciones. — verificado: enlaces en ambas direcciones (docs/guides/first-superadmin.md, docs/guides/deploy-dev.md)
- [x] 1.5 Verificación del grupo:
  - `npx @redocly/cli lint docs/contracts/openapi.yaml` sigue sin errores (fichero sin cambios);
  - todos los enlaces relativos nuevos resuelven;
  - sin datos reales ni identificadores de proyectos GCP;
  - `openspec validate auth-authorization-docs --strict` en verde.  — verificado: redocly lint sin errores (3 avisos previos), 0 enlaces rotos, openspec validate --strict OK

## Workflow follow-up

- #27 regenera `openapi.yaml` con `bearerAuth` y `getMe`, modifica la spec `api-contract` y quita las marcas *Pendiente* del README y de la guía.
- Tras el merge de la PR por el humano: `openspec archive auth-authorization-docs`.
