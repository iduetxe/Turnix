# Repositorio Docker de Artifact Registry del entorno (design D8 de back-skeleton):
# guarda las imágenes de los servicios Cloud Run (back y, más adelante, solver).
resource "google_artifact_registry_repository" "this" {
  #checkov:skip=CKV_GCP_84:CMEK exige claves de Cloud KMS, que no están en docs/architecture.md (añadirlas requiere cambio de OpenSpec + ADR). Las imágenes no contienen datos ni secretos y se cifran en reposo con claves gestionadas por Google.
  project       = var.project_id
  location      = var.region
  repository_id = "turnix-${var.environment}-images"
  format        = "DOCKER"
  description   = "Imágenes de contenedor de Turnix (${var.environment})."

  labels = {
    app        = "turnix"
    env        = var.environment
    component  = "images"
    managed-by = "terraform"
  }
}
