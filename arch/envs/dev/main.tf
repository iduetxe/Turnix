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
