locals {
  name_prefix = "turnix-${var.environment}"

  labels = {
    app        = "turnix"
    env        = var.environment
    component  = "network"
    managed-by = "terraform"
  }
}

# VPC del entorno (design D2 de auth-database-infra). Sin subredes automáticas: solo
# existen las subredes que se declaran aquí.
resource "google_compute_network" "this" {
  #checkov:skip=CKV2_GCP_18:En la VPC no hay VMs ni nada que reciba tráfico entrante: Cloud Run solo sale por ella (Direct VPC egress) y Cloud SQL vive en la red de productores de servicios. Las reglas implícitas de GCP deniegan todo el tráfico entrante; añadir reglas de firewall sería un recurso sin función.
  project                 = var.project_id
  name                    = "${local.name_prefix}-vpc"
  description             = "Red privada de Turnix (${var.environment}): salida de Cloud Run y acceso privado a Cloud SQL."
  auto_create_subnetworks = false
}

# Subred dedicada a la salida de Cloud Run con Direct VPC egress (back y job de
# administración). private_ip_google_access permite llegar a las APIs de Google
# desde IPs privadas.
resource "google_compute_subnetwork" "run" {
  #checkov:skip=CKV_GCP_26:Los VPC Flow Logs generan coste de Cloud Logging y no están en docs/architecture.md; la subred solo la usa la salida de Cloud Run (PRIVATE_RANGES_ONLY) hacia Cloud SQL, cuyas conexiones ya se registran con log_connections/log_disconnections.
  project                  = var.project_id
  name                     = "${local.name_prefix}-run"
  region                   = var.region
  network                  = google_compute_network.this.id
  ip_cidr_range            = var.run_subnet_cidr
  private_ip_google_access = true
}

# Rango reservado para el acceso privado a servicios (private service access): de
# él toma Cloud SQL la IP privada de la instancia.
resource "google_compute_global_address" "private_service" {
  project       = var.project_id
  name          = "${local.name_prefix}-psa"
  description   = "Rango de acceso privado a servicios (Cloud SQL) de Turnix (${var.environment})."
  purpose       = "VPC_PEERING"
  address_type  = "INTERNAL"
  network       = google_compute_network.this.id
  address       = split("/", var.private_service_cidr)[0]
  prefix_length = tonumber(split("/", var.private_service_cidr)[1])
  labels        = local.labels
}

# Peering con la red de productores de servicios de Google sobre el rango reservado.
resource "google_service_networking_connection" "private_service" {
  network                 = google_compute_network.this.id
  service                 = "servicenetworking.googleapis.com"
  reserved_peering_ranges = [google_compute_global_address.private_service.name]
}
