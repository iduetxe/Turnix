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
