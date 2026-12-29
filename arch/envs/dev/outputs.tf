output "site_id" {
  description = "Identificador del site de Firebase Hosting de dev (argumento <site_id> de front/scripts/deploy.sh)."
  value       = module.hosting.site_id
}

output "default_url" {
  description = "URL por defecto del site de dev."
  value       = module.hosting.default_url
}
