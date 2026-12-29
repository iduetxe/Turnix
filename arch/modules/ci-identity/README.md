# Módulo `ci-identity`

Identidad de despliegue **sin claves** para GitHub Actions mediante Workload Identity Federation (spec `continuous-delivery`, design D4 del cambio `front-deploy-pipeline`). No contiene valores de entorno: todo llega por variables desde `envs/<entorno>`.

El pipeline obtiene un token OIDC de GitHub, lo intercambia en STS por credenciales federadas y suplanta la service account de despliegue del front, que publica en Firebase Hosting. No existe ninguna clave de service account.

## Recursos

| Recurso | Detalle |
|---|---|
| `google_iam_workload_identity_pool.github` | Pool `turnix-<entorno>-github`. |
| `google_iam_workload_identity_pool_provider.github` | Proveedor OIDC `github` con issuer `https://token.actions.githubusercontent.com`. `attribute_mapping` de `google.subject`, `attribute.repository`, `attribute.repository_id` y `attribute.ref`; `attribute_condition` = `assertion.repository_id == "<github_repository_id>" && assertion.ref == "<allowed_ref>"`: cualquier token de otro repositorio (o fork) o de otra rama se rechaza. |
| `google_service_account.front_deploy` | Service account `turnix-<entorno>-front-deploy`. |
| `google_service_account_iam_member.workload_identity_user` | `roles/iam.workloadIdentityUser` sobre la SA para `principalSet://iam.googleapis.com/<pool>/attribute.repository_id/<github_repository_id>`. |
| `google_project_iam_member.front_deploy` | `roles/firebasehosting.admin` y `roles/serviceusage.serviceUsageConsumer` (la Firebase CLI factura sus llamadas al proyecto) en el proyecto. Firebase Hosting no admite IAM por site, así que el alcance mínimo es el proyecto. Ningún rol primitivo. |

Se usa el **id numérico** del repositorio y no `owner/repo`: si el nombre se libera y otra cuenta lo reutiliza, el id cambia y la federación la rechaza.

Estos recursos no admiten etiquetas. Las APIs `iam`, `iamcredentials` y `sts` se habilitan en [`arch/bootstrap/`](../../bootstrap/), no en el módulo.

## Entradas

| Nombre | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `project_id` | `string` | — (obligatoria) | ID del proyecto GCP existente. |
| `environment` | `string` | — (obligatoria) | `dev` o `prod`; forma parte de los nombres. |
| `github_repository_id` | `string` | — (obligatoria) | Id numérico del repositorio de GitHub autorizado (`^[0-9]+$`). Se obtiene con `gh api repos/<owner>/<repo> --jq .id`. |
| `allowed_ref` | `string` | `refs/heads/main` | Única rama, como ref completa (debe empezar por `refs/heads/`), desde la que se pueden obtener credenciales. |

## Salidas

| Nombre | Descripción |
|---|---|
| `workload_identity_provider` | Nombre completo del proveedor (`projects/<número>/locations/global/workloadIdentityPools/turnix-<entorno>-github/providers/github`): parámetro `workload_identity_provider` de `google-github-actions/auth`. |
| `service_account_email` | Email de la SA de despliegue del front: parámetro `service_account` de `google-github-actions/auth`. |

## Ejemplo de uso

```hcl
module "ci_identity" {
  source = "../../modules/ci-identity"

  project_id           = "turnix-dev-example"
  environment          = "dev"
  github_repository_id = "123456789"
  allowed_ref          = "refs/heads/main"
}
```

## Aviso: *soft delete* del pool

Un pool (o proveedor) de Workload Identity borrado queda **30 días en *soft delete*** y su id no se puede reutilizar mientras tanto: volver a crear `turnix-<entorno>-github` fallaría con "already exists". No destruyas este módulo salvo necesidad; si hace falta recuperarlo, se restaura (`gcloud iam workload-identity-pools undelete`) y se importa, siempre con aprobación explícita del humano.

## Tests

```bash
terraform -chdir=arch/modules/ci-identity init -backend=false
terraform -chdir=arch/modules/ci-identity validate
terraform -chdir=arch/modules/ci-identity test   # mock_provider, command = plan, sin credenciales
```

- `tests/identity.tftest.hcl`: pool, proveedor, condición de repositorio y rama, SA, binding `workloadIdentityUser` y salidas.
- `tests/roles.tftest.hcl`: la SA recibe exactamente los dos roles mínimos y ningún rol primitivo.
- `tests/variables.tftest.hcl`: se rechazan `owner/repo` como id, entornos distintos de `dev`/`prod` y refs que no sean ramas `refs/heads/...`.
