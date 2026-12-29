variable "project_id" {
  description = "ID del proyecto GCP existente donde se crea el repositorio de imágenes."
  type        = string
}

variable "region" {
  description = "Región del repositorio. Debe ser una región de un país de la UE (lista cerrada en la validación)."
  type        = string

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

variable "environment" {
  description = "Entorno del repositorio: dev o prod. Forma parte del nombre y de las etiquetas."
  type        = string

  validation {
    condition     = contains(["dev", "prod"], var.environment)
    error_message = "environment debe ser \"dev\" o \"prod\"."
  }
}
