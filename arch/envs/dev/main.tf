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
# back-skeleton). Las imágenes las sube arch/scripts/deploy-back.sh.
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
# publican con arch/scripts/deploy-back.sh.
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
