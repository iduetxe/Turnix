output "state_bucket_name" {
  description = "Nombre del bucket GCS del estado remoto (valor de `bucket` en backend.hcl del entorno)."
  value       = google_storage_bucket.tfstate.name
}
