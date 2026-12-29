# Spec web-hosting: Firebase sobre el proyecto existente y site de Hosting con salidas.
mock_provider "google-beta" {
  # default_url es computado: se fija en plan para poder comprobar la salida.
  override_during = plan

  mock_resource "google_firebase_hosting_site" {
    defaults = {
      default_url = "https://turnix-dev-web.web.app"
    }
  }
}

variables {
  project_id = "turnix-dev-example"
  site_id    = "turnix-dev-web"
}

run "firebase_and_site_are_planned" {
  command = plan

  assert {
    condition     = google_firebase_project.this.project == "turnix-dev-example"
    error_message = "Firebase debe activarse sobre el proyecto GCP existente indicado."
  }

  assert {
    condition     = google_firebase_hosting_site.this.site_id == "turnix-dev-web"
    error_message = "El site de Hosting debe crearse con el site_id recibido."
  }

  assert {
    condition     = google_firebase_hosting_site.this.project == "turnix-dev-example"
    error_message = "El site de Hosting debe crearse en el proyecto indicado."
  }

  assert {
    condition     = output.site_id == "turnix-dev-web"
    error_message = "La salida site_id debe exponer el identificador del site."
  }

  assert {
    condition     = output.default_url == "https://turnix-dev-web.web.app"
    error_message = "La salida default_url debe exponer la URL por defecto del site."
  }
}
