# Spec infrastructure-bootstrap: APIs base habilitadas y nunca deshabilitadas al destruir.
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
      ] : contains(keys(google_project_service.base), api)
    ])
    error_message = "Deben habilitarse storage, serviceusage, cloudresourcemanager, firebase y firebasehosting."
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
