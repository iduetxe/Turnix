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
