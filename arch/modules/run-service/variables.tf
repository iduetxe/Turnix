variable "project_id" {
  description = "ID del proyecto GCP existente donde se crean el servicio y su service account."
  type        = string
}

variable "region" {
  description = "Región del servicio Cloud Run. Debe ser una región de un país de la UE (lista cerrada en la validación)."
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
  description = "Entorno del servicio: dev o prod. Forma parte de los nombres y de las etiquetas."
  type        = string

  validation {
    condition     = contains(["dev", "prod"], var.environment)
    error_message = "environment debe ser \"dev\" o \"prod\"."
  }
}

variable "component" {
  description = "Componente que ejecuta el servicio (p. ej. back o solver). Nombra el servicio y su SA como turnix-<entorno>-<componente>."
  type        = string

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,14}[a-z0-9]$", var.component))
    error_message = "component solo admite minúsculas, dígitos y guiones (2 a 16 caracteres, empieza por letra)."
  }
}

variable "image" {
  description = "Imagen inicial del contenedor. Tras el primer apply la imagen la cambia el script de publicación y Terraform la ignora."
  type        = string
  default     = "us-docker.pkg.dev/cloudrun/container/hello"
}

variable "env" {
  description = "Variables de entorno no secretas del contenedor (nombre => valor). Los secretos llegan desde Secret Manager, nunca por aquí."
  type        = map(string)
  default     = {}
}

variable "liveness_path" {
  description = "Ruta HTTP de la sonda de vida (p. ej. /health). null = sin sonda de vida."
  type        = string
  default     = null

  validation {
    condition     = var.liveness_path == null || can(regex("^/", var.liveness_path))
    error_message = "liveness_path debe empezar por \"/\"."
  }
}

variable "public" {
  description = "Si es true, concede roles/run.invoker a allUsers (invocación sin autenticación de plataforma). Por defecto, privado."
  type        = bool
  default     = false
}

variable "ingress" {
  description = "Ingress del servicio: INGRESS_TRAFFIC_ALL, INGRESS_TRAFFIC_INTERNAL_ONLY o INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER. Por defecto, solo interno."
  type        = string
  default     = "INGRESS_TRAFFIC_INTERNAL_ONLY"

  validation {
    condition     = contains(["INGRESS_TRAFFIC_ALL", "INGRESS_TRAFFIC_INTERNAL_ONLY", "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"], var.ingress)
    error_message = "ingress debe ser INGRESS_TRAFFIC_ALL, INGRESS_TRAFFIC_INTERNAL_ONLY o INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER."
  }
}

variable "max_instance_count" {
  description = "Número máximo de instancias del servicio (limita coste y abuso). El mínimo es siempre 0 (escala a cero)."
  type        = number
  default     = 2

  validation {
    condition     = var.max_instance_count >= 1 && floor(var.max_instance_count) == var.max_instance_count
    error_message = "max_instance_count debe ser un entero mayor o igual que 1."
  }
}

variable "deletion_protection" {
  description = "Protección contra el borrado del servicio desde Terraform. Por defecto true; dev la desactiva explícitamente."
  type        = bool
  default     = true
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
