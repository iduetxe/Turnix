variable "project_id" {
  description = "ID del proyecto GCP existente donde se crea la red."
  type        = string
}

variable "region" {
  description = "Región de la subred de salida de Cloud Run. Debe ser una región de un país de la UE (lista cerrada en la validación)."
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
  description = "Entorno de la red: dev o prod. Forma parte de los nombres y de las etiquetas."
  type        = string

  validation {
    condition     = contains(["dev", "prod"], var.environment)
    error_message = "environment debe ser \"dev\" o \"prod\"."
  }
}

variable "run_subnet_cidr" {
  description = "Rango CIDR de la subred turnix-<entorno>-run para la salida Direct VPC egress de Cloud Run (p. ej. 10.10.0.0/26)."
  type        = string

  validation {
    condition     = can(cidrhost(var.run_subnet_cidr, 0))
    error_message = "run_subnet_cidr debe ser un rango CIDR IPv4 (p. ej. 10.10.0.0/26)."
  }
}

variable "private_service_cidr" {
  description = "Rango CIDR reservado para el acceso privado a servicios (Cloud SQL), p. ej. 10.20.0.0/20. No debe solaparse con run_subnet_cidr."
  type        = string

  validation {
    condition     = can(cidrhost(var.private_service_cidr, 0))
    error_message = "private_service_cidr debe ser un rango CIDR IPv4 (p. ej. 10.20.0.0/20)."
  }
}
