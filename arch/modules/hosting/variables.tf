variable "project_id" {
  description = "ID del proyecto GCP existente sobre el que se activa Firebase (no se crea aquí)."
  type        = string
}

variable "site_id" {
  description = "Identificador global del site de Firebase Hosting (p. ej. <app>-<entorno>-web)."
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9-]+$", var.site_id))
    error_message = "site_id solo admite minúsculas, dígitos y guiones."
  }
}
