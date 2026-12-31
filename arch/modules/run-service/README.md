# Módulo `run-service`

Servicio Cloud Run genérico con identidad propia (spec `api-deployment`, design D8 del cambio `back-skeleton`). Lo usa hoy el `back` y lo reutilizará el `solver`. Es **privado por defecto** (ingress interno y sin `allUsers`). No contiene valores de entorno: todo llega por variables desde `envs/<entorno>`.

## Recursos

| Recurso | Detalle |
|---|---|
| `google_service_account.this` | Service account `turnix-<entorno>-<componente>`, una por componente. El módulo **no** le concede roles: los permisos de cada componente (Cloud SQL, secretos, Cloud Tasks...) se añaden fuera, con mínimo privilegio. |
| `google_cloud_run_v2_service.this` | Servicio `turnix-<entorno>-<componente>` ejecutado por esa SA; `min_instance_count = 0` (escala a cero), `max_instance_count` configurable (2 por defecto), `ingress` configurable (interno por defecto), variables de entorno del mapa `env`, sonda de vida HTTP opcional en `liveness_path`, salida opcional a la VPC con Direct VPC egress (`vpc_egress`), `deletion_protection` configurable (true por defecto) y etiquetas `app=turnix`, `env`, `component`, `managed-by=terraform` en el servicio y en sus revisiones. |
| `google_cloud_run_v2_service_iam_member.public` | Solo si `public = true`: `roles/run.invoker` para `allUsers` sobre el servicio. Omisión de checkov `CKV_GCP_102` justificada en línea (el back es público por diseño y autentica en la aplicación). |

### Imagen y publicaciones

La imagen inicial por defecto es `us-docker.pkg.dev/cloudrun/container/hello`, para que el primer `apply` no dependa de una imagen todavía inexistente (su servidor responde `200` en cualquier ruta, así que la sonda de vida pasa hasta la primera publicación). Después, las versiones se publican con `gcloud run services update` ([`back/scripts/deploy-back.sh`](../../../back/scripts/deploy-back.sh)), por lo que el servicio tiene `lifecycle.ignore_changes` sobre `template[0].containers[0].image`, `client` y `client_version`: Terraform no revierte la imagen publicada. Cualquier otra deriva aparece en `plan`.

La API `run.googleapis.com` se habilita en [`arch/bootstrap/`](../../bootstrap/), no en el módulo.

## Entradas

| Nombre | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `project_id` | `string` | — (obligatoria) | ID del proyecto GCP existente. |
| `region` | `string` | — (obligatoria) | Región del servicio; solo regiones de países de la UE. |
| `environment` | `string` | — (obligatoria) | `dev` o `prod`. |
| `component` | `string` | — (obligatoria) | `back`, `solver`...; minúsculas, dígitos y guiones (2–16 caracteres). |
| `image` | `string` | `us-docker.pkg.dev/cloudrun/container/hello` | Imagen inicial (ignorada tras el primer `apply`). |
| `env` | `map(string)` | `{}` | Variables de entorno **no secretas** del contenedor. |
| `liveness_path` | `string` | `null` | Ruta de la sonda de vida HTTP (debe empezar por `/`); `null` = sin sonda. |
| `public` | `bool` | `false` | Concede `roles/run.invoker` a `allUsers`. Prohibido para el `solver`. |
| `ingress` | `string` | `INGRESS_TRAFFIC_INTERNAL_ONLY` | `INGRESS_TRAFFIC_ALL`, `INGRESS_TRAFFIC_INTERNAL_ONLY` o `INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER`. |
| `max_instance_count` | `number` | `2` | Máximo de instancias (entero ≥ 1). |
| `deletion_protection` | `bool` | `true` | Protección contra borrado desde Terraform. |
| `vpc_egress` | `object({ network, subnetwork, egress })` | `null` | Salida a la VPC con **Direct VPC egress** (`template.vpc_access.network_interfaces`), sin conector de VPC. `egress`: `PRIVATE_RANGES_ONLY` (solo IPs privadas, p. ej. Cloud SQL) o `ALL_TRAFFIC`. Con `null` no hay bloque `vpc_access` (design D2 y D7 de `auth-database-infra`). |

## Salidas

| Nombre | Descripción |
|---|---|
| `service_name` | Nombre del servicio (`turnix-<entorno>-<componente>`). |
| `url` | URL `*.run.app` del servicio. |
| `service_account_email` | Email de la SA del servicio. |

## Ejemplo de uso

```hcl
module "back" {
  source = "../../modules/run-service"

  project_id          = "turnix-dev-example"
  region              = "europe-southwest1"
  environment         = "dev"
  component           = "back"
  public              = true
  ingress             = "INGRESS_TRAFFIC_ALL"
  liveness_path       = "/health"
  deletion_protection = false
  env = {
    CORS_ALLOWED_ORIGINS = "https://turnix-dev-web.web.app,https://turnix-dev-web.firebaseapp.com"
  }
  vpc_egress = {
    network    = "turnix-dev-vpc"
    subnetwork = "turnix-dev-run"
    egress     = "PRIVATE_RANGES_ONLY"
  }
}
```

## Tests

```bash
terraform -chdir=arch/modules/run-service init -backend=false
terraform -chdir=arch/modules/run-service validate
terraform -chdir=arch/modules/run-service test   # mock_provider, command = plan, sin credenciales
```

- `tests/service.tftest.hcl`: SA y servicio `turnix-dev-back`, SA del servicio, escalado, variables de entorno, sonda de vida (con y sin `liveness_path`), imagen por defecto, ingress interno por defecto, etiquetas, salidas y validaciones de entrada.
- `tests/access.tftest.hcl`: sin `public` no hay binding para `allUsers`; con `public = true`, `roles/run.invoker` para `allUsers` sobre el servicio.
- `tests/network.tftest.hcl`: sin `vpc_egress` no hay `vpc_access` (escenario *Módulo sin red por defecto*); con él, `vpc_access` con la red, la subred y `PRIVATE_RANGES_ONLY`, sin conector; `egress` inválido rechazado.
