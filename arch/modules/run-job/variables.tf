variable "project_id" {
  description = "ID del proyecto GCP existente donde se crea el job."
  type        = string
}

variable "region" {
  description = "Región del job de Cloud Run. Debe ser una región de un país de la UE (lista cerrada en la validación)."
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
  description = "Entorno del job: dev o prod. Forma parte de los nombres y de las etiquetas."
  type        = string

  validation {
    condition     = contains(["dev", "prod"], var.environment)
    error_message = "environment debe ser \"dev\" o \"prod\"."
  }
}

variable "component" {
  description = "Nombre corto del job (p. ej. back-admin). El job se llama turnix-<entorno>-<componente>."
  type        = string

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,14}[a-z0-9]$", var.component))
    error_message = "component solo admite minúsculas, dígitos y guiones (2 a 16 caracteres, empieza por letra)."
  }
}

variable "service_account_email" {
  description = "Email de la service account existente con la que se ejecuta el job (el módulo no crea ninguna)."
  type        = string

  validation {
    condition     = endswith(var.service_account_email, ".gserviceaccount.com")
    error_message = "service_account_email debe ser el email de una service account (terminado en .gserviceaccount.com)."
  }
}

variable "image" {
  description = "Imagen inicial del contenedor. Tras el primer apply se actualiza con gcloud run jobs update --image y Terraform la ignora."
  type        = string
  default     = "us-docker.pkg.dev/cloudrun/container/job"
}

variable "env" {
  description = "Variables de entorno no secretas del contenedor (nombre => valor)."
  type        = map(string)
  default     = {}
}

variable "timeout" {
  description = "Tiempo máximo de cada tarea del job, en segundos con sufijo s (p. ej. 600s)."
  type        = string
  default     = "600s"

  validation {
    condition     = can(regex("^[1-9][0-9]*s$", var.timeout))
    error_message = "timeout debe expresarse en segundos con sufijo s (p. ej. \"600s\")."
  }
}

variable "vpc_egress" {
  description = "Salida a la VPC con Direct VPC egress: red, subred y egress (PRIVATE_RANGES_ONLY o ALL_TRAFFIC). null = sin salida a la VPC."
  type = object({
    network    = string
    subnetwork = string
    egress     = string
  })
  default = null

  validation {
    condition     = var.vpc_egress == null || contains(["PRIVATE_RANGES_ONLY", "ALL_TRAFFIC"], try(var.vpc_egress.egress, ""))
    error_message = "vpc_egress.egress debe ser PRIVATE_RANGES_ONLY o ALL_TRAFFIC."
  }
}

variable "deletion_protection" {
  description = "Protección contra el borrado del job desde Terraform. Por defecto true."
  type        = bool
  default     = true
}
