module "hosting" {
  source = "../../modules/hosting"

  providers = {
    google-beta = google-beta
  }

  project_id = var.project_id
  site_id    = var.site_id
}

# Identidad de despliegue sin claves para GitHub Actions (spec continuous-delivery,
# design D4): solo main del repositorio autorizado obtiene credenciales.
module "ci_identity" {
  source = "../../modules/ci-identity"

  providers = {
    google = google
  }

  project_id           = var.project_id
  environment          = "dev"
  github_repository_id = var.github_repository_id
  allowed_ref          = "refs/heads/main"
}

# Repositorio de imágenes del entorno (spec api-deployment, design D8 de
# back-skeleton). Las imágenes las sube back/scripts/deploy-back.sh.
module "registry" {
  source = "../../modules/registry"

  providers = {
    google = google
  }

  project_id  = var.project_id
  region      = var.region
  environment = "dev"
}

# API del back en Cloud Run (spec api-deployment, design D8 de back-skeleton).
# Público porque lo llama el front desde el navegador; la autenticación la hace la
# aplicación. El primer apply usa la imagen hello por defecto; las versiones se
# publican con back/scripts/deploy-back.sh.
module "back" {
  source = "../../modules/run-service"

  providers = {
    google = google
  }

  project_id          = var.project_id
  region              = var.region
  environment         = "dev"
  component           = "back"
  public              = true
  ingress             = "INGRESS_TRAFFIC_ALL"
  liveness_path       = "/health"
  deletion_protection = false

  env = {
    CORS_ALLOWED_ORIGINS = "https://${var.site_id}.web.app,https://${var.site_id}.firebaseapp.com"
  }
}

# Permisos mínimos de la SA de despliegue del back (spec continuous-delivery, design
# D3 de back-deploy-pipeline): solo roles de recurso, ninguno de proyecto. Se
# conceden aquí porque el entorno compone los módulos propietarios de cada recurso.
# Subir imágenes al repositorio del entorno.
resource "google_artifact_registry_repository_iam_member" "back_deploy_writer" {
  project    = var.project_id
  location   = var.region
  repository = module.registry.repository_id
  role       = "roles/artifactregistry.writer"
  member     = "serviceAccount:${module.ci_identity.back_deploy_service_account_email}"
}

# Publicar nuevas revisiones del servicio del back (gcloud run services update).
resource "google_cloud_run_v2_service_iam_member" "back_deploy_developer" {
  project  = var.project_id
  location = var.region
  name     = module.back.service_name
  role     = "roles/run.developer"
  member   = "serviceAccount:${module.ci_identity.back_deploy_service_account_email}"
}

# gcloud run services update despliega la revisión como la SA de ejecución del back.
resource "google_service_account_iam_member" "back_deploy_act_as" {
  service_account_id = "projects/${var.project_id}/serviceAccounts/${module.back.service_account_email}"
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${module.ci_identity.back_deploy_service_account_email}"
}
