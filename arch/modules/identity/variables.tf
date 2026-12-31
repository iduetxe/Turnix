variable "project_id" {
  description = "ID del proyecto GCP existente (con facturación) donde se configura Identity Platform."
  type        = string
}

variable "site_id" {
  description = "Identificador del site de Firebase Hosting del entorno: autoriza <site_id>.web.app y <site_id>.firebaseapp.com."
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9-]+$", var.site_id))
    error_message = "site_id solo admite minúsculas, dígitos y guiones."
  }
}

variable "allow_localhost" {
  description = "Si es true, autoriza también localhost (desarrollo local contra el entorno). Por defecto false; solo dev lo activa."
  type        = bool
  default     = false
}
