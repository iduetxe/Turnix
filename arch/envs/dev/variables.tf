variable "project_id" {
  description = "ID del proyecto GCP existente de dev. Obligatoria: se define en terraform.tfvars (no versionado)."
  type        = string
}

variable "region" {
  description = "Región por defecto de Google Cloud. Debe ser una región de un país de la UE (lista cerrada en la validación)."
  type        = string
  default     = "europe-southwest1"

  validation {
    condition = contains([
      "europe-southwest1", # Madrid
      "europe-west1",      # Bélgica
      "europe-west3",      # Fráncfort
      "europe-west4",      # Países Bajos
      "europe-west8",      # Milán
      "europe-west9",      # París
      "europe-west10",     # Berlín
      "europe-west12",     # Turín
      "europe-north1",     # Finlandia
      "europe-central2",   # Varsovia
    ], var.region)
    error_message = "La región debe estar en un país de la UE: europe-southwest1, europe-west1, europe-west3, europe-west4, europe-west8, europe-west9, europe-west10, europe-west12, europe-north1 o europe-central2."
  }
}

variable "site_id" {
  description = "Identificador global del site de Firebase Hosting de dev. Sobrescribible si ya está ocupado."
  type        = string
  default     = "turnix-dev-web"
}

variable "github_repository_id" {
  description = "Id numérico del repositorio de GitHub autorizado a desplegar (gh api repos/<owner>/<repo> --jq .id). Obligatoria: se define en terraform.tfvars (no versionado)."
  type        = string

  validation {
    condition     = can(regex("^[0-9]+$", var.github_repository_id))
    error_message = "github_repository_id debe ser el id numérico del repositorio (p. ej. \"123456789\"), no owner/repo."
  }
}

variable "network_run_subnet_cidr" {
  description = "Rango CIDR de la subred turnix-dev-run para la salida Direct VPC egress de Cloud Run."
  type        = string
  default     = "10.10.0.0/26"
}

variable "network_private_service_cidr" {
  description = "Rango CIDR reservado para el acceso privado a servicios (IP privada de Cloud SQL). No debe solaparse con la subred."
  type        = string
  default     = "10.20.0.0/20"
}

variable "db_tier" {
  description = "Tier de la instancia de Cloud SQL de dev. db-f1-micro es el más barato (CPU compartida, sin SLA)."
  type        = string
  default     = "db-f1-micro"
}

variable "db_pitr_enabled" {
  description = "Recuperación a un punto en el tiempo (PITR) de la instancia de dev. Desactivada por defecto en dev."
  type        = bool
  default     = false
}

variable "db_studio_users" {
  description = "Emails de las personas que consultan la BD con Cloud SQL Studio (usuario IAM y roles cloudsql.studioUser e instanceUser). Valores reales solo en terraform.tfvars (no versionado)."
  type        = list(string)
  default     = []

  validation {
    condition     = alltrue([for email in var.db_studio_users : can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", email))])
    error_message = "db_studio_users solo admite direcciones de email."
  }
}
