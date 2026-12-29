# Estado local a propósito (design D1): este bootstrap crea el bucket del estado
# remoto, así que no puede guardar su propio estado en él. El estado local no se
# versiona (ver arch/.gitignore).
provider "google" {
  project = var.project_id
  region  = var.region
}
