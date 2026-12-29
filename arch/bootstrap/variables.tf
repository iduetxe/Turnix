variable "project_id" {
  description = "ID del proyecto GCP existente del entorno (no se crea desde Terraform)."
  type        = string
}

variable "environment" {
  description = "Entorno que se prepara: dev o prod."
  type        = string

  validation {
    condition     = contains(["dev", "prod"], var.environment)
    error_message = "environment debe ser \"dev\" o \"prod\"."
  }
}

variable "region" {
  description = "Región de Google Cloud para el bucket de estado. Debe ser una región de un país de la UE (lista cerrada en la validación)."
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
