# Spec web-hosting: Firebase sobre el proyecto existente y site de Hosting con salidas.
# Spec identity-platform, requisito "App web de Firebase del entorno" (design D11
# de front-auth): app web de Firebase y salidas de su configuración pública.
mock_provider "google-beta" {
  # default_url es computado: se fija en plan para poder comprobar la salida.
  override_during = plan

  mock_resource "google_firebase_hosting_site" {
    defaults = {
      default_url = "https://turnix-dev-web.web.app"
    }
  }

  # app_id es computado: se fija para que la configuración de la app se lea en plan.
  mock_resource "google_firebase_web_app" {
    defaults = {
      app_id = "1:123456789:web:abcdef0123456789"
    }
  }
}

# La configuración de la app depende de un recurso por crear, así que Terraform
# aplaza su lectura al apply incluso con proveedor simulado: sus salidas se
# comprueban en un run con command = apply contra un segundo mock (sin
# override_during = plan, que es incompatible con apply). Sin credenciales ni
# recursos reales.
mock_provider "google-beta" {
  alias = "apply"

  mock_resource "google_firebase_web_app" {
    defaults = {
      app_id = "1:123456789:web:abcdef0123456789"
    }
  }
}

override_data {
  target = data.google_firebase_web_app_config.this
  values = {
    api_key     = "api-key-ficticia" # checkov:skip=CKV_SECRET_6:valor ficticio de test, no es una credencial
    auth_domain = "turnix-dev-example.firebaseapp.com"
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

run "firebase_web_app_is_planned" {
  command = plan

  assert {
    condition     = google_firebase_web_app.this.display_name == "turnix-dev-web"
    error_message = "La app web de Firebase debe tener como nombre visible el site_id."
  }

  assert {
    condition     = google_firebase_web_app.this.project == "turnix-dev-example"
    error_message = "La app web de Firebase debe crearse en el proyecto indicado."
  }

  assert {
    condition     = google_firebase_web_app.this.deletion_policy == "ABANDON"
    error_message = "La app web debe abandonarse (no borrarse) al destruir el recurso, para no invalidar su API key."
  }

  assert {
    condition     = data.google_firebase_web_app_config.this.web_app_id == "1:123456789:web:abcdef0123456789"
    error_message = "La configuración leída debe ser la de la app web creada."
  }
}

run "firebase_web_app_outputs" {
  command = apply

  providers = {
    google-beta = google-beta.apply
  }

  assert {
    condition     = output.web_app_id == "1:123456789:web:abcdef0123456789"
    error_message = "La salida web_app_id debe exponer el identificador de la app web."
  }

  assert {
    condition     = nonsensitive(output.firebase_api_key) == "api-key-ficticia"
    error_message = "La salida firebase_api_key debe exponer la API key web de la app."
  }

  assert {
    condition     = issensitive(output.firebase_api_key)
    error_message = "La salida firebase_api_key debe estar marcada como sensitive."
  }

  assert {
    condition     = output.firebase_auth_domain == "turnix-dev-example.firebaseapp.com"
    error_message = "La salida firebase_auth_domain debe exponer el authDomain de la app."
  }
}
