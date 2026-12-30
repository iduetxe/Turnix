# Módulo `registry`

Repositorio Docker de Artifact Registry del entorno (spec `api-deployment`, design D8 del cambio `back-skeleton`). Guarda las imágenes de los servicios Cloud Run (hoy, `back`). No contiene valores de entorno: todo llega por variables desde `envs/<entorno>`.

## Recursos

| Recurso | Detalle |
|---|---|
| `google_artifact_registry_repository.this` | Repositorio `turnix-<entorno>-images`, `format = "DOCKER"`, en la región del entorno (UE), con etiquetas `app=turnix`, `env`, `component=images`, `managed-by=terraform`. |

La API `artifactregistry.googleapis.com` se habilita en [`arch/bootstrap/`](../../bootstrap/), no en el módulo.

## Entradas

| Nombre | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `project_id` | `string` | — (obligatoria) | ID del proyecto GCP existente. |
| `region` | `string` | — (obligatoria) | Región del repositorio; solo regiones de países de la UE (misma lista cerrada que `envs/<entorno>`). |
| `environment` | `string` | — (obligatoria) | `dev` o `prod`; forma parte del nombre y de las etiquetas. |

## Salidas

| Nombre | Descripción |
|---|---|
| `repository_id` | Id del repositorio (`turnix-<entorno>-images`). |
| `repository_url` | Prefijo de las imágenes: `<region>-docker.pkg.dev/<proyecto>/turnix-<entorno>-images` (p. ej. `.../back:<versión>`). |

## Ejemplo de uso

```hcl
module "registry" {
  source = "../../modules/registry"

  project_id  = "turnix-dev-example"
  region      = "europe-southwest1"
  environment = "dev"
}
```

Para subir imágenes desde una máquina local hace falta `gcloud auth configure-docker <region>-docker.pkg.dev` (lo usa [`back/scripts/deploy-back.sh`](../../../back/scripts/deploy-back.sh)).

## Tests

```bash
terraform -chdir=arch/modules/registry init -backend=false
terraform -chdir=arch/modules/registry validate
terraform -chdir=arch/modules/registry test   # mock_provider, command = plan, sin credenciales
```

- `tests/registry.tftest.hcl`: formato, nombre, región, proyecto, etiquetas y salidas.
- `tests/variables.tftest.hcl`: se rechazan entornos distintos de `dev`/`prod` y regiones fuera de la UE.
