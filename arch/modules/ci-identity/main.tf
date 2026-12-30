locals {
  name_prefix = "turnix-${var.environment}"

  # Roles mínimos para publicar en Firebase Hosting con la Firebase CLI. Hosting no
  # admite IAM por site, así que el alcance mínimo es el proyecto (design D4).
  front_deploy_roles = toset([
    "roles/firebasehosting.admin",
    # La Firebase CLI factura sus llamadas a las APIs al proyecto.
    "roles/serviceusage.serviceUsageConsumer",
  ])
}

# Pool de identidades externas para los tokens OIDC de GitHub Actions (design D4).
# Al destruirse queda 30 días en soft delete y su id no se puede reutilizar.
resource "google_iam_workload_identity_pool" "github" {
  project                   = var.project_id
  workload_identity_pool_id = "${local.name_prefix}-github"
  display_name              = "${local.name_prefix}-github"
  description               = "Tokens OIDC de GitHub Actions para el despliegue continuo de Turnix (${var.environment})."
}

# Proveedor OIDC de GitHub: solo acepta tokens del repositorio autorizado (por id
# numérico, para evitar suplantación si el nombre se libera) y de la ref permitida.
resource "google_iam_workload_identity_pool_provider" "github" {
  #checkov:skip=CKV_GCP_125:La condición restringe por id numérico del repositorio (assertion.repository_id) y por ref exacta (assertion.ref), más estricto que un patrón de assertion.sub con owner/repo, que es suplantable si el nombre se libera; además, con environment en el job, sub pasa a ser repo:<owner>/<repo>:environment:<env> y no contiene la ref (design D4).
  #checkov:skip=CKV_GCP_118:El proveedor sí define attribute_condition (assertion.repository_id numérico y assertion.ref exacta). Checkov no resuelve la interpolación de variables del módulo al analizarlo desde envs/dev y la trata como ausente; analizado solo el módulo, la comprobación pasa.
  project                            = var.project_id
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github"
  display_name                       = "github"
  description                        = "GitHub Actions (OIDC), restringido a un repositorio y una ref."

  attribute_mapping = {
    "google.subject"          = "assertion.sub"
    "attribute.repository"    = "assertion.repository"
    "attribute.repository_id" = "assertion.repository_id"
    "attribute.ref"           = "assertion.ref"
  }

  attribute_condition = "assertion.repository_id == \"${var.github_repository_id}\" && assertion.ref == \"${var.allowed_ref}\""

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

# Service account que suplanta el pipeline para publicar el front.
resource "google_service_account" "front_deploy" {
  project      = var.project_id
  account_id   = "${local.name_prefix}-front-deploy"
  display_name = "${local.name_prefix}-front-deploy"
  description  = "Despliegue del front en Firebase Hosting desde GitHub Actions (Workload Identity Federation)."
}

# Solo las identidades federadas del repositorio autorizado pueden suplantar la SA;
# la ref ya la filtra attribute_condition en el proveedor.
resource "google_service_account_iam_member" "workload_identity_user" {
  service_account_id = google_service_account.front_deploy.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository_id/${var.github_repository_id}"
}

# Service account que suplanta el pipeline para publicar el back (design D3 de
# back-deploy-pipeline). Sin roles de proyecto: sus roles de recurso (Artifact
# Registry, servicio Cloud Run y SA de ejecución del back) los concede
# envs/<entorno>, que compone los módulos propietarios de esos recursos.
resource "google_service_account" "back_deploy" {
  project      = var.project_id
  account_id   = "${local.name_prefix}-back-deploy"
  display_name = "${local.name_prefix}-back-deploy"
  description  = "Despliegue del back en Cloud Run desde GitHub Actions (Workload Identity Federation)."
}

# Mismo principalSet que la SA del front; la ref ya la filtra el proveedor.
resource "google_service_account_iam_member" "back_deploy_workload_identity_user" {
  service_account_id = google_service_account.back_deploy.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository_id/${var.github_repository_id}"
}

resource "google_project_iam_member" "front_deploy" {
  for_each = local.front_deploy_roles

  project = var.project_id
  role    = each.value
  member  = "serviceAccount:${google_service_account.front_deploy.email}"
}
