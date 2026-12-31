output "instance_name" {
  description = "Nombre de la instancia de Cloud SQL (turnix-<entorno>-db)."
  value       = google_sql_database_instance.this.name
}

output "connection_name" {
  description = "Nombre de conexión de la instancia (<proyecto>:<región>:turnix-<entorno>-db): valor de DB_INSTANCE_CONNECTION_NAME para el Cloud SQL Python Connector. Se compone a partir de valores conocidos en el plan."
  value       = "${google_sql_database_instance.this.project}:${google_sql_database_instance.this.region}:${google_sql_database_instance.this.name}"
}

output "private_ip_address" {
  description = "IP privada de la instancia dentro del rango de acceso privado a servicios."
  value       = google_sql_database_instance.this.private_ip_address
}

output "database_name" {
  description = "Nombre de la base de datos del back: valor de DB_NAME."
  value       = google_sql_database.this.name
}

output "iam_service_account_user_names" {
  description = "Usuario de BD de cada service account de iam_service_accounts (misma clave): valor de DB_USER."
  value       = tomap({ for k, u in google_sql_user.service_account : k => u.name })
}

output "iam_users" {
  description = "Usuarios IAM de la instancia gestionados por Terraform (nombre => tipo). Ninguno tiene contraseña."
  value       = tomap(merge({ for u in google_sql_user.service_account : u.name => u.type }, { for u in google_sql_user.person : u.name => u.type }))
}
