# Activa Firebase sobre un proyecto GCP ya existente. No crea proyectos ni facturación.
resource "google_firebase_project" "this" {
  provider = google-beta
  project  = var.project_id
}

# Site de Firebase Hosting. El contenido se publica fuera de Terraform (design D3).
resource "google_firebase_hosting_site" "this" {
  provider = google-beta
  project  = google_firebase_project.this.project
  site_id  = var.site_id
}

# App web de Firebase del front (design D11 de front-auth): su API key web y su
# authDomain son la configuración pública que el build del front necesita para
# Firebase Auth. ABANDON: si el recurso se destruye por error, la app (y su API
# key) siguen existiendo en Firebase.
resource "google_firebase_web_app" "this" {
  provider        = google-beta
  project         = google_firebase_project.this.project
  display_name    = var.site_id
  deletion_policy = "ABANDON"
}

data "google_firebase_web_app_config" "this" {
  provider   = google-beta
  project    = google_firebase_web_app.this.project
  web_app_id = google_firebase_web_app.this.app_id
}
