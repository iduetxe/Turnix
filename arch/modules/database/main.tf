locals {
  name = "turnix-${var.environment}-db"

  labels = {
    app        = "turnix"
    env        = var.environment
    component  = "database"
    managed-by = "terraform"
  }
}

# Cloud SQL para PostgreSQL 17 solo con IP privada (design D4 de
# auth-database-infra). El back entra con el Cloud SQL Python Connector y
# autenticación IAM: no hay ninguna contraseña gestionada por Terraform (design D3).
resource "google_sql_database_instance" "this" {
  #checkov:skip=CKV_GCP_79:POSTGRES_17 es la última versión GA de Cloud SQL (design D4); la regla de checkov compara con una lista fija de versiones y no la reconoce.
  #checkov:skip=CKV_GCP_110:pgAudit exige crear la extensión y configurar cloudsql.enable_pgaudit con su propia política de registro, fuera del alcance de este cambio; la auditoría de conexiones, bloqueos y DDL se cubre con los flags log_* (design D4).
  project             = var.project_id
  name                = local.name
  region              = var.region
  database_version    = "POSTGRES_17"
  deletion_protection = var.deletion_protection

  settings {
    tier                        = var.tier
    edition                     = "ENTERPRISE"
    availability_type           = "ZONAL"
    disk_type                   = "PD_SSD"
    disk_size                   = var.disk_size_gb
    disk_autoresize             = true
    deletion_protection_enabled = var.deletion_protection
    user_labels                 = local.labels

    ip_configuration {
      ipv4_enabled    = false
      private_network = var.private_network
      ssl_mode        = "ENCRYPTED_ONLY"
    }

    backup_configuration {
      enabled                        = true
      point_in_time_recovery_enabled = var.pitr_enabled
    }

    # Autenticación IAM (design D3) y flags de auditoría (design D4). Bloques
    # estáticos (no dynamic) para que checkov los evalúe.
    database_flags {
      name  = "cloudsql.iam_authentication"
      value = "on"
    }
    database_flags {
      name  = "log_connections"
      value = "on"
    }
    database_flags {
      name  = "log_disconnections"
      value = "on"
    }
    database_flags {
      name  = "log_checkpoints"
      value = "on"
    }
    database_flags {
      name  = "log_lock_waits"
      value = "on"
    }
    database_flags {
      name  = "log_min_duration_statement"
      value = "-1"
    }
    database_flags {
      name  = "log_temp_files"
      value = "0"
    }
    database_flags {
      name  = "log_min_messages"
      value = "error"
    }
    database_flags {
      name  = "log_min_error_statement"
      value = "error"
    }
    database_flags {
      name  = "log_error_verbosity"
      value = "default"
    }
    database_flags {
      name  = "log_hostname"
      value = "on"
    }
    database_flags {
      name  = "log_statement"
      value = "ddl"
    }
    database_flags {
      name  = "log_duration"
      value = "on"
    }
  }
}

# Base de datos del back. Sus privilegios SQL iniciales (propiedad para el usuario
# IAM del back) se conceden una vez a mano (design D5, docs/guides/deploy-dev.md).
resource "google_sql_database" "this" {
  project  = var.project_id
  instance = google_sql_database_instance.this.name
  name     = var.database_name
}

# Usuarios IAM de service accounts (design D3). En PostgreSQL el nombre es el email
# sin el sufijo .gserviceaccount.com. Sin contraseña: se autentican con un token
# OAuth de la SA (roles/cloudsql.instanceUser, concedido fuera del módulo).
resource "google_sql_user" "service_account" {
  for_each = var.iam_service_accounts

  project  = var.project_id
  instance = google_sql_database_instance.this.name
  name     = trimsuffix(each.value, ".gserviceaccount.com")
  type     = "CLOUD_IAM_SERVICE_ACCOUNT"
}

# Usuarios IAM de personas para Cloud SQL Studio (design D6). Sin contraseña.
resource "google_sql_user" "person" {
  for_each = toset(var.iam_users)

  project  = var.project_id
  instance = google_sql_database_instance.this.name
  name     = each.value
  type     = "CLOUD_IAM_USER"
}
