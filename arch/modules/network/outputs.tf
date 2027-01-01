output "network_id" {
  description = "Identificador de la VPC (projects/<proyecto>/global/networks/turnix-<entorno>-vpc): private_network de Cloud SQL. Depende de la conexión de acceso privado a servicios, para que la instancia no se cree antes del peering."
  value       = google_compute_network.this.id

  depends_on = [google_service_networking_connection.private_service]
}

output "network_name" {
  description = "Nombre de la VPC (turnix-<entorno>-vpc): red de la salida Direct VPC egress de Cloud Run."
  value       = google_compute_network.this.name
}

output "subnetwork_id" {
  description = "Identificador de la subred de salida de Cloud Run."
  value       = google_compute_subnetwork.run.id
}

output "subnetwork_name" {
  description = "Nombre de la subred de salida de Cloud Run (turnix-<entorno>-run)."
  value       = google_compute_subnetwork.run.name
}

output "private_service_connection" {
  description = "Identificador de la conexión de acceso privado a servicios. Cloud SQL debe crearse después de ella (depends_on)."
  value       = google_service_networking_connection.private_service.id
}
