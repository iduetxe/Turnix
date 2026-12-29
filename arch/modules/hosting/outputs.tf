output "site_id" {
  description = "Identificador del site de Firebase Hosting."
  value       = google_firebase_hosting_site.this.site_id
}

output "default_url" {
  description = "URL por defecto del site (https://<site_id>.web.app)."
  value       = google_firebase_hosting_site.this.default_url
}
