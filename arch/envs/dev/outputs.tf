output "site_id" {
  description = "Identificador del site de Firebase Hosting de dev (argumento <site_id> de front/scripts/deploy.sh)."
  value       = module.hosting.site_id
}

output "default_url" {
  description = "URL por defecto del site de dev."
  value       = module.hosting.default_url
}

output "workload_identity_provider" {
  description = "Proveedor de Workload Identity para GitHub Actions: valor de la variable GCP_WORKLOAD_IDENTITY_PROVIDER del entorno dev de GitHub."
  value       = module.ci_identity.workload_identity_provider
}

output "deploy_service_account_email" {
  description = "Service account de despliegue del front: valor de la variable GCP_DEPLOY_SERVICE_ACCOUNT del entorno dev de GitHub."
  value       = module.ci_identity.service_account_email
}
