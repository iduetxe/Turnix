locals {
  labels = {
    app        = "turnix"
    env        = var.environment
    managed-by = "terraform"
  }

  # APIs base para gestionar el estado remoto y Firebase Hosting (design D2 de
  # gcp-static-deploy) y para la identidad de despliegue sin claves con Workload
  # Identity Federation (design D4 de front-deploy-pipeline). Cloud Run y Artifact
  # Registry para el back y sus imágenes (design D8 de back-skeleton). Identity
  # Toolkit, Cloud SQL Admin, Service Networking y Compute para Firebase Auth,
  # Cloud SQL y la red privada (design D11 de auth-database-infra).
  base_apis = toset([
    "serviceusage.googleapis.com",
    "cloudresourcemanager.googleapis.com",
    "storage.googleapis.com",
    "firebase.googleapis.com",
    "firebasehosting.googleapis.com",
    "iam.googleapis.com",
    "iamcredentials.googleapis.com",
    "sts.googleapis.com",
    "run.googleapis.com",
    "artifactregistry.googleapis.com",
    "identitytoolkit.googleapis.com",
    "sqladmin.googleapis.com",
    "servicenetworking.googleapis.com",
    "compute.googleapis.com",
  ])
}

resource "google_project_service" "base" {
  for_each = local.base_apis

  project = var.project_id
  service = each.value

  # Destruir el bootstrap (o un entorno) nunca debe deshabilitar APIs del proyecto.
  disable_on_destroy         = false
  disable_dependent_services = false
}

# Bucket del estado remoto de Terraform del entorno.
resource "google_storage_bucket" "tfstate" {
  #checkov:skip=CKV_GCP_62:Los logs de acceso exigen un segundo bucket fuera de docs/architecture.md; el acceso al estado se audita con Cloud Audit Logs y el bucket no es público (public_access_prevention = enforced).
  name     = "turnix-${var.environment}-tfstate"
  project  = var.project_id
  location = var.region

  storage_class               = "STANDARD"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false

  versioning {
    enabled = true
  }

  labels = merge(local.labels, { component = "tfstate" })

  lifecycle {
    prevent_destroy = true
  }

  depends_on = [google_project_service.base]
}
