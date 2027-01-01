# Spec database-infrastructure (design D3, D4 y D5 de auth-database-infra): Cloud SQL
# para PostgreSQL 17 solo con IP privada, conexiones cifradas, backups, protección
# contra borrado, autenticación IAM sin contraseñas y la base de datos del back.
mock_provider "google" {
  # private_ip_address es computado: se fija en plan para comprobar la salida.
  override_during = plan

  mock_resource "google_sql_database_instance" {
    defaults = {
      private_ip_address = "10.20.0.3"
    }
  }
}

variables {
  project_id      = "turnix-dev-example"
  region          = "europe-southwest1"
  environment     = "dev"
  private_network = "projects/turnix-dev-example/global/networks/turnix-dev-vpc"
  tier            = "db-f1-micro"
  iam_service_accounts = {
    back = "turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com"
  }
}

# Escenario "Instancia sin IP pública".
run "instance_has_no_public_ip" {
  command = plan

  assert {
    condition = (
      google_sql_database_instance.this.name == "turnix-dev-db" &&
      google_sql_database_instance.this.project == "turnix-dev-example" &&
      google_sql_database_instance.this.region == "europe-southwest1"
    )
    error_message = "La instancia debe llamarse turnix-<entorno>-db y crearse en el proyecto y la región indicados."
  }

  assert {
    condition     = google_sql_database_instance.this.database_version == "POSTGRES_17"
    error_message = "La instancia debe ser PostgreSQL 17 (POSTGRES_17)."
  }

  assert {
    condition     = google_sql_database_instance.this.settings[0].ip_configuration[0].ipv4_enabled == false
    error_message = "La instancia no debe tener IP pública (ipv4_enabled = false)."
  }

  assert {
    condition     = google_sql_database_instance.this.settings[0].ip_configuration[0].private_network == "projects/turnix-dev-example/global/networks/turnix-dev-vpc"
    error_message = "La instancia debe conectarse a la VPC recibida (private_network)."
  }

  assert {
    condition     = google_sql_database_instance.this.settings[0].ip_configuration[0].ssl_mode == "ENCRYPTED_ONLY"
    error_message = "La instancia solo debe aceptar conexiones cifradas (ssl_mode = ENCRYPTED_ONLY)."
  }

  assert {
    condition     = length(google_sql_database_instance.this.settings[0].ip_configuration[0].authorized_networks) == 0
    error_message = "La instancia no debe tener redes autorizadas."
  }

  assert {
    condition = (
      google_sql_database_instance.this.settings[0].edition == "ENTERPRISE" &&
      google_sql_database_instance.this.settings[0].availability_type == "ZONAL" &&
      google_sql_database_instance.this.settings[0].disk_type == "PD_SSD" &&
      google_sql_database_instance.this.settings[0].disk_size == 10 &&
      google_sql_database_instance.this.settings[0].disk_autoresize == true
    )
    error_message = "La instancia debe ser ENTERPRISE, zonal, con disco SSD de 10 GB y autoaumento."
  }

  assert {
    condition     = output.instance_name == "turnix-dev-db"
    error_message = "La salida instance_name debe exponer el nombre de la instancia."
  }

  assert {
    condition     = output.connection_name == "turnix-dev-example:europe-southwest1:turnix-dev-db"
    error_message = "La salida connection_name debe ser <proyecto>:<región>:turnix-<entorno>-db."
  }

  assert {
    condition     = output.private_ip_address == "10.20.0.3"
    error_message = "La salida private_ip_address debe exponer la IP privada de la instancia."
  }
}

# Backups, protección, PITR y tier por variable, etiquetas obligatorias.
run "protection_and_backups" {
  command = plan

  assert {
    condition     = google_sql_database_instance.this.settings[0].backup_configuration[0].enabled == true
    error_message = "Los backups automáticos deben estar habilitados."
  }

  assert {
    condition     = google_sql_database_instance.this.settings[0].backup_configuration[0].point_in_time_recovery_enabled == false
    error_message = "PITR debe estar desactivado por defecto (se activa por variable)."
  }

  assert {
    condition = (
      google_sql_database_instance.this.deletion_protection == true &&
      google_sql_database_instance.this.settings[0].deletion_protection_enabled == true
    )
    error_message = "deletion_protection debe estar activado por defecto (en Terraform y en la API)."
  }

  assert {
    condition     = google_sql_database_instance.this.settings[0].tier == "db-f1-micro"
    error_message = "El tier debe tomarse de la variable tier."
  }

  assert {
    condition = google_sql_database_instance.this.settings[0].user_labels == tomap({
      app        = "turnix"
      env        = "dev"
      component  = "database"
      managed-by = "terraform"
    })
    error_message = "La instancia debe llevar las etiquetas app, env, component=database y managed-by."
  }
}

run "pitr_tier_and_protection_by_variable" {
  command = plan

  variables {
    tier                = "db-custom-1-3840"
    pitr_enabled        = true
    deletion_protection = false
  }

  assert {
    condition     = google_sql_database_instance.this.settings[0].backup_configuration[0].point_in_time_recovery_enabled == true
    error_message = "PITR debe tomarse de la variable pitr_enabled."
  }

  assert {
    condition     = google_sql_database_instance.this.settings[0].tier == "db-custom-1-3840"
    error_message = "El tier debe tomarse de la variable tier."
  }

  assert {
    condition = (
      google_sql_database_instance.this.deletion_protection == false &&
      google_sql_database_instance.this.settings[0].deletion_protection_enabled == false
    )
    error_message = "deletion_protection debe tomarse de la variable."
  }
}

# Escenario "Flag de autenticación IAM" y flags de auditoría (design D4).
run "iam_authentication_and_audit_flags" {
  command = plan

  assert {
    condition = contains(
      [for f in google_sql_database_instance.this.settings[0].database_flags : "${f.name}=${f.value}"],
      "cloudsql.iam_authentication=on"
    )
    error_message = "La instancia debe tener el flag cloudsql.iam_authentication = on."
  }

  assert {
    condition = alltrue([
      for flag in [
        "log_connections=on",
        "log_disconnections=on",
        "log_checkpoints=on",
        "log_lock_waits=on",
        "log_min_duration_statement=-1",
      ] : contains([for f in google_sql_database_instance.this.settings[0].database_flags : "${f.name}=${f.value}"], flag)
    ])
    error_message = "La instancia debe tener los flags de auditoría log_connections, log_disconnections, log_checkpoints, log_lock_waits y log_min_duration_statement = -1."
  }
}

# Escenario "Base de datos planificada".
run "database_is_planned" {
  command = plan

  assert {
    condition = (
      google_sql_database.this.name == "turnix" &&
      google_sql_database.this.instance == "turnix-dev-db" &&
      google_sql_database.this.project == "turnix-dev-example"
    )
    error_message = "Debe planificarse la base de datos turnix en la instancia turnix-<entorno>-db."
  }

  assert {
    condition     = output.database_name == "turnix"
    error_message = "La salida database_name debe exponer el nombre de la base de datos."
  }
}

# Usuarios IAM sin contraseña (design D3 y D6).
run "iam_users_without_passwords" {
  command = plan

  variables {
    iam_users = ["ana.perez@example.com"]
  }

  assert {
    condition = (
      google_sql_user.service_account["back"].name == "turnix-dev-back@turnix-dev-example.iam" &&
      google_sql_user.service_account["back"].type == "CLOUD_IAM_SERVICE_ACCOUNT" &&
      google_sql_user.service_account["back"].instance == "turnix-dev-db"
    )
    error_message = "La SA debe tener un usuario CLOUD_IAM_SERVICE_ACCOUNT con su email sin .gserviceaccount.com."
  }

  assert {
    condition = (
      google_sql_user.person["ana.perez@example.com"].name == "ana.perez@example.com" &&
      google_sql_user.person["ana.perez@example.com"].type == "CLOUD_IAM_USER" &&
      google_sql_user.person["ana.perez@example.com"].instance == "turnix-dev-db"
    )
    error_message = "Cada email de iam_users debe tener un usuario CLOUD_IAM_USER."
  }

  assert {
    condition = alltrue([
      for u in concat(values(google_sql_user.service_account), values(google_sql_user.person)) :
      u.type != "BUILT_IN" && u.password == null && u.password_wo == null
    ])
    error_message = "Ningún usuario puede ser BUILT_IN ni tener contraseña."
  }

  assert {
    condition = output.iam_users == tomap({
      "turnix-dev-back@turnix-dev-example.iam" = "CLOUD_IAM_SERVICE_ACCOUNT"
      "ana.perez@example.com"                  = "CLOUD_IAM_USER"
    })
    error_message = "La salida iam_users debe exponer el nombre y el tipo de cada usuario IAM."
  }

  assert {
    condition     = output.iam_service_account_user_names == tomap({ back = "turnix-dev-back@turnix-dev-example.iam" })
    error_message = "La salida iam_service_account_user_names debe exponer el usuario de BD de cada SA (valor de DB_USER)."
  }
}

run "no_people_by_default" {
  command = plan

  assert {
    condition     = length(google_sql_user.person) == 0
    error_message = "Sin iam_users no debe crearse ningún usuario CLOUD_IAM_USER."
  }
}

# Escenario "Región fuera de la UE rechazada".
run "region_outside_eu_is_rejected" {
  command = plan

  variables {
    region = "us-central1"
  }

  expect_failures = [var.region]
}

run "invalid_inputs_are_rejected" {
  command = plan

  variables {
    environment = "staging"
    iam_service_accounts = {
      back = "turnix-dev-back@example.com"
    }
    iam_users = ["not-an-email"]
  }

  expect_failures = [var.environment, var.iam_service_accounts, var.iam_users]
}
