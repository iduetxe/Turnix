output "workload_identity_provider" {
  description = "Nombre completo del proveedor de Workload Identity (projects/<número>/locations/global/workloadIdentityPools/<pool>/providers/github), para google-github-actions/auth."
  value       = google_iam_workload_identity_pool_provider.github.name
}

output "service_account_email" {
  description = "Email de la service account de despliegue del front que suplanta el pipeline."
  value       = google_service_account.front_deploy.email
}

output "back_deploy_service_account_email" {
  description = "Email de la service account de despliegue del back que suplanta el pipeline (variable GCP_BACK_DEPLOY_SERVICE_ACCOUNT del entorno de GitHub)."
  value       = google_service_account.back_deploy.email
}
