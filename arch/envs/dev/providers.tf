# user_project_override: google_firebase_project exige un quota project cuando se
# usan credenciales de usuario (ADC). Ver design.md, riesgos.
provider "google" {
  project               = var.project_id
  region                = var.region
  user_project_override = true
  billing_project       = var.project_id
}

provider "google-beta" {
  project               = var.project_id
  region                = var.region
  user_project_override = true
  billing_project       = var.project_id
}
