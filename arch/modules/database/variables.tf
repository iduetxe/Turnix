variable "project_id" {
  description = "ID del proyecto GCP existente donde se crea la instancia de Cloud SQL."
  type        = string
}

variable "region" {
  description = "Región de la instancia. Debe ser una región de un país de la UE (lista cerrada en la validación)."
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
  description = "Entorno de la instancia: dev o prod. Forma parte del nombre y de las etiquetas."
  type        = string

  validation {
    condition     = contains(["dev", "prod"], var.environment)
    error_message = "environment debe ser \"dev\" o \"prod\"."
  }
}

variable "private_network" {
  description = "Id de la VPC (projects/<proyecto>/global/networks/<red>) con acceso privado a servicios ya conectado (salida network_id del módulo network)."
  type        = string
}

variable "tier" {
  description = "Tier de la instancia (p. ej. db-f1-micro en dev, el más barato; design D4)."
  type        = string
}

variable "disk_size_gb" {
  description = "Tamaño inicial del disco SSD en GB (con autoaumento)."
  type        = number
  default     = 10

  validation {
    condition     = var.disk_size_gb >= 10 && floor(var.disk_size_gb) == var.disk_size_gb
    error_message = "disk_size_gb debe ser un entero mayor o igual que 10."
  }
}

variable "pitr_enabled" {
  description = "Activa la recuperación a un punto en el tiempo (PITR). Obligatoria en prod (arch/AGENTS.md); desactivada por defecto."
  type        = bool
  default     = false
}

variable "deletion_protection" {
  description = "Protección contra el borrado de la instancia, en Terraform y en la API de Cloud SQL. Por defecto true (también en dev, design D4)."
  type        = bool
  default     = true
}

variable "database_name" {
  description = "Nombre de la base de datos del back."
  type        = string
  default     = "turnix"
}

variable "iam_service_accounts" {
  description = "Service accounts con usuario IAM en la BD (clave estable => email de la SA). Cada una recibe un usuario CLOUD_IAM_SERVICE_ACCOUNT con el email sin .gserviceaccount.com."
  type        = map(string)
  default     = {}

  validation {
    condition     = alltrue([for email in values(var.iam_service_accounts) : endswith(email, ".gserviceaccount.com")])
    error_message = "iam_service_accounts solo admite emails de service accounts (terminados en .gserviceaccount.com)."
  }
}

variable "iam_users" {
  description = "Emails de las personas con usuario CLOUD_IAM_USER para Cloud SQL Studio. Sus valores reales solo viven en el terraform.tfvars no versionado."
  type        = list(string)
  default     = []

  validation {
    condition     = alltrue([for email in var.iam_users : can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", email))])
    error_message = "iam_users solo admite direcciones de email."
  }
}
