output "service_name" {
  description = "Nombre del servicio Cloud Run (turnix-<entorno>-<componente>)."
  value       = google_cloud_run_v2_service.this.name
}

output "url" {
  description = "URL del servicio (https://<servicio>-<hash>-<región>.a.run.app)."
  value       = google_cloud_run_v2_service.this.uri
}

output "service_account_email" {
  description = "Email de la service account con la que se ejecuta el servicio."
  value       = google_service_account.this.email
}
