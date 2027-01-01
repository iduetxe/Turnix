# bootstrap

Raíz de Terraform que prepara **una sola vez** un proyecto GCP de Turnix para gestionar el resto de la infraestructura con Terraform (spec `infrastructure-bootstrap`).

## Qué crea

| Recurso | Detalle |
|---|---|
| `google_storage_bucket.tfstate` | Bucket `turnix-<entorno>-tfstate` del estado remoto: ubicación UE, versionado, acceso uniforme, `public_access_prevention = "enforced"`, `force_destroy = false`, `prevent_destroy = true` y etiquetas `app/env/component=tfstate/managed-by`. |
| `google_project_service.base` | APIs `serviceusage`, `cloudresourcemanager`, `storage`, `firebase` y `firebasehosting` (estado y Hosting), e `iam`, `iamcredentials` y `sts` (Workload Identity Federation del despliegue continuo, módulo [`ci-identity`](../modules/ci-identity/)), `run` y `artifactregistry` (servicio Cloud Run del back y su repositorio de imágenes, módulos [`run-service`](../modules/run-service/) y [`registry`](../modules/registry/)), e `identitytoolkit`, `sqladmin`, `servicenetworking` y `compute` (Firebase Auth / Identity Platform, Cloud SQL y red privada, módulos [`identity`](../modules/identity/), [`database`](../modules/database/) y [`network`](../modules/network/)), con `disable_on_destroy = false`. |

No crea el proyecto, la organización ni la facturación: el proyecto ya existe y se recibe su ID.

## Estado local

Este bootstrap crea el bucket del estado remoto, por lo que **guarda su propio estado en local** (`terraform.tfstate`, ignorado por git; design D1). Si se pierde, los recursos son idempotentes: se pueden volver a importar (solo con aprobación explícita del humano). El bucket nunca se destruye desde aquí (`prevent_destroy`).

## Variables

| Nombre | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `project_id` | `string` | — (obligatoria) | ID del proyecto GCP existente. |
| `environment` | `string` | — (obligatoria) | `dev` o `prod`. |
| `region` | `string` | `europe-southwest1` | Región del bucket; debe ser una región de un país de la UE: `europe-southwest1`, `europe-west1`, `europe-west3`, `europe-west4`, `europe-west8`, `europe-west9`, `europe-west10`, `europe-west12`, `europe-north1` o `europe-central2` (se rechazan, p. ej., `europe-west2` Londres y `europe-west6` Zúrich). |

## Salidas

| Nombre | Descripción |
|---|---|
| `state_bucket_name` | Nombre del bucket de estado (valor de `bucket` en `envs/<entorno>/backend.hcl`). |

## Uso (una sola vez, a mano, con aprobación del humano)

```bash
cd arch/bootstrap
cp terraform.tfvars.example terraform.tfvars   # editar project_id (no se versiona)
terraform init
terraform plan -out=tfplan
terraform apply tfplan                         # solo con aprobación explícita
```

### Re-aplicar al añadir APIs

Si se amplía la lista de APIs (p. ej. `iam`, `iamcredentials` y `sts` para el despliegue continuo, o `run` y `artifactregistry` para el back), basta con repetir `terraform plan` y `terraform apply` con el mismo estado local: es idempotente y el plan solo debe mostrar altas de `google_project_service.base[...]`, sin cambios en el bucket de estado.

> **Cambio `back-skeleton`:** antes del `apply` de `envs/dev` que crea el repositorio de imágenes y el servicio Cloud Run del back hay que re-aplicar este bootstrap para habilitar `run.googleapis.com` y `artifactregistry.googleapis.com` (plan esperado: 2 altas de `google_project_service.base[...]`, 0 cambios, 0 destrucciones).

> **Cambio `auth-database-infra`:** antes del `apply` de `envs/dev` que crea Identity Platform, la red privada y Cloud SQL hay que re-aplicar este bootstrap para habilitar `identitytoolkit.googleapis.com`, `sqladmin.googleapis.com`, `servicenetworking.googleapis.com` y `compute.googleapis.com` (plan esperado: 4 altas de `google_project_service.base[...]`, 0 cambios, 0 destrucciones). Pasos completos en [`docs/guides/deploy-dev.md`](../../docs/guides/deploy-dev.md).

## Tests

```bash
terraform -chdir=arch/bootstrap init -backend=false
terraform -chdir=arch/bootstrap test       # mock_provider, command = plan, sin credenciales
```

`.terraform.lock.hcl` se versiona para fijar las versiones exactas del provider también en esta raíz.
