variable "project_id" {
  description = "ID del proyecto GCP existente donde se crean el pool de identidades y la service account de despliegue."
  type        = string
}

variable "environment" {
  description = "Entorno al que despliega el pipeline: dev o prod. Forma parte de los nombres de los recursos."
  type        = string

  validation {
    condition     = contains(["dev", "prod"], var.environment)
    error_message = "environment debe ser \"dev\" o \"prod\"."
  }
}

variable "github_repository_id" {
  description = "Identificador numérico del repositorio de GitHub autorizado (no el nombre owner/repo, que puede liberarse y reutilizarse)."
  type        = string

  validation {
    condition     = can(regex("^[0-9]+$", var.github_repository_id))
    error_message = "github_repository_id debe ser el id numérico del repositorio (p. ej. \"123456789\"), no owner/repo."
  }
}

variable "allowed_ref" {
  description = "Única rama de Git, como ref completa, desde la que el pipeline puede obtener credenciales (p. ej. refs/heads/main)."
  type        = string
  default     = "refs/heads/main"

  validation {
    condition     = can(regex("^refs/heads/[^\\s\"\\\\]+$", var.allowed_ref))
    error_message = "allowed_ref debe ser una rama completa que empiece por refs/heads/ (p. ej. \"refs/heads/main\"), sin espacios ni comillas."
  }
}
