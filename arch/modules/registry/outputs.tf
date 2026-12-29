output "repository_id" {
  description = "Identificador del repositorio (turnix-<entorno>-images)."
  value       = google_artifact_registry_repository.this.repository_id
}

output "repository_url" {
  description = "Prefijo de las imágenes del repositorio: <region>-docker.pkg.dev/<proyecto>/<repositorio>."
  value       = "${google_artifact_registry_repository.this.location}-docker.pkg.dev/${google_artifact_registry_repository.this.project}/${google_artifact_registry_repository.this.repository_id}"
}
