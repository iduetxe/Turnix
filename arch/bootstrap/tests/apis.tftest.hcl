# Spec infrastructure-bootstrap: APIs base habilitadas y nunca deshabilitadas al destruir.
# Spec continuous-delivery (identidad sin claves): iam, iamcredentials y sts para
# Workload Identity Federation.
# Spec api-deployment (design D8 de back-skeleton): run y artifactregistry para el
# servicio Cloud Run del back y su repositorio de imágenes.
mock_provider "google" {}

variables {
  project_id  = "turnix-dev-example"
  environment = "dev"
  region      = "europe-southwest1"
}

run "base_apis_are_enabled" {
  command = plan

  assert {
    condition = alltrue([
      for api in [
        "storage.googleapis.com",
        "serviceusage.googleapis.com",
        "cloudresourcemanager.googleapis.com",
        "firebase.googleapis.com",
        "firebasehosting.googleapis.com",
        "iam.googleapis.com",
        "iamcredentials.googleapis.com",
        "sts.googleapis.com",
        "run.googleapis.com",
        "artifactregistry.googleapis.com",
      ] : contains(keys(google_project_service.base), api)
    ])
    error_message = "Deben habilitarse storage, serviceusage, cloudresourcemanager, firebase, firebasehosting, iam, iamcredentials, sts, run y artifactregistry."
  }

  assert {
    condition     = alltrue([for s in google_project_service.base : s.service != null && s.project == "turnix-dev-example"])
    error_message = "Cada API debe habilitarse en el proyecto indicado."
  }

  assert {
    condition     = alltrue([for s in google_project_service.base : s.disable_on_destroy == false])
    error_message = "Ninguna API debe deshabilitarse al destruir (disable_on_destroy = false)."
  }

  assert {
    condition     = alltrue([for k, s in google_project_service.base : s.service == k])
    error_message = "La clave de cada google_project_service debe coincidir con el nombre de la API."
  }
}
