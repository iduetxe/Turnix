# Backend GCS con configuración parcial (design D1): el bucket llega por
# `terraform init -backend-config=backend.hcl` (no versionado). GCS bloquea el
# estado de forma nativa.
terraform {
  backend "gcs" {
    prefix = "envs/dev"
  }
}
