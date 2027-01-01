output "job_name" {
  description = "Nombre del job de Cloud Run (turnix-<entorno>-<componente>): argumento de gcloud run jobs execute."
  value       = google_cloud_run_v2_job.this.name
}
