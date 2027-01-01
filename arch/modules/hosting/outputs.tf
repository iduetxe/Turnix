output "site_id" {
  description = "Identificador del site de Firebase Hosting."
  value       = google_firebase_hosting_site.this.site_id
}

output "default_url" {
  description = "URL por defecto del site (https://<site_id>.web.app)."
  value       = google_firebase_hosting_site.this.default_url
}

output "web_app_id" {
  description = "Identificador de la app web de Firebase del front."
  value       = google_firebase_web_app.this.app_id
}

output "firebase_api_key" {
  description = "API key web de Firebase de la app (identificador público que va en el bundle del front; sensitive solo para no imprimirla en planes ni registros)."
  value       = data.google_firebase_web_app_config.this.api_key
  sensitive   = true
}

output "firebase_auth_domain" {
  description = "authDomain de Firebase Auth de la app web (p. ej. <proyecto>.firebaseapp.com)."
  value       = data.google_firebase_web_app_config.this.auth_domain
}
