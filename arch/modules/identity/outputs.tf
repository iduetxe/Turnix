output "authorized_domains" {
  description = "Dominios autorizados para el inicio de sesión."
  value       = google_identity_platform_config.this.authorized_domains
}
