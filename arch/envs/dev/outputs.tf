output "site_id" {
  description = "Identificador del site de Firebase Hosting de dev (argumento <site_id> de front/scripts/deploy.sh)."
  value       = module.hosting.site_id
}

output "default_url" {
  description = "URL por defecto del site de dev."
  value       = module.hosting.default_url
}

output "firebase_api_key" {
  description = "API key web de la app web de Firebase del front: valor de la variable FIREBASE_API_KEY del entorno dev de GitHub (terraform output -raw firebase_api_key). Es pública (va en el bundle); sensitive solo para no imprimirla en planes ni registros."
  value       = module.hosting.firebase_api_key
  sensitive   = true
}

output "firebase_auth_domain" {
  description = "authDomain de Firebase Auth de la app web del front: valor de la variable FIREBASE_AUTH_DOMAIN del entorno dev de GitHub."
  value       = module.hosting.firebase_auth_domain
}

output "workload_identity_provider" {
  description = "Proveedor de Workload Identity para GitHub Actions: valor de la variable GCP_WORKLOAD_IDENTITY_PROVIDER del entorno dev de GitHub."
  value       = module.ci_identity.workload_identity_provider
}

output "deploy_service_account_email" {
  description = "Service account de despliegue del front: valor de la variable GCP_DEPLOY_SERVICE_ACCOUNT del entorno dev de GitHub."
  value       = module.ci_identity.service_account_email
}

output "back_url" {
  description = "URL del servicio Cloud Run del back de dev: valor de VITE_API_BASE_URL al publicar el front y de la variable BACK_API_URL del entorno dev de GitHub."
  value       = module.back.url
}

output "back_image_repository" {
  description = "Prefijo de las imágenes del repositorio de dev (<region>-docker.pkg.dev/<proyecto>/turnix-dev-images)."
  value       = module.registry.repository_url
}

output "back_deploy_service_account_email" {
  description = "Service account de despliegue del back: valor de la variable GCP_BACK_DEPLOY_SERVICE_ACCOUNT del entorno dev de GitHub."
  value       = module.ci_identity.back_deploy_service_account_email
}

output "region" {
  description = "Región de Google Cloud del entorno: valor de la variable GCP_REGION del entorno dev de GitHub."
  value       = var.region
}

output "db_instance_connection_name" {
  description = "Nombre de conexión de Cloud SQL (<proyecto>:<región>:turnix-dev-db): valor de DB_INSTANCE_CONNECTION_NAME del back."
  value       = module.database.connection_name
}

output "db_name" {
  description = "Base de datos del back: valor de DB_NAME."
  value       = module.database.database_name
}

output "db_user" {
  description = "Usuario IAM de BD de la SA del back (email sin .gserviceaccount.com): valor de DB_USER. No es una credencial."
  value       = module.database.iam_service_account_user_names["back"]
}

output "back_admin_job_name" {
  description = "Job de administración del back (gcloud run jobs execute <job> --args=...)."
  value       = module.back_admin.job_name
}
