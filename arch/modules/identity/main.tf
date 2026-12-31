locals {
  # Dominios del site de Firebase Hosting del entorno (mismo site_id que el
  # despliegue del front) y, solo si se pide, localhost para desarrollo local.
  authorized_domains = concat(
    ["${var.site_id}.web.app", "${var.site_id}.firebaseapp.com"],
    var.allow_localhost ? ["localhost"] : [],
  )
}

# Firebase Auth / Identity Platform del proyecto (design D9 de auth-database-infra).
# Solo email y contraseña y sin registro público: las cuentas las crea el back con
# el Admin SDK (ADR 0002). Identity Platform exige facturación en el proyecto. Si la
# configuración ya existe (Authentication activado desde la consola), se adopta con
# un bloque import en envs/<entorno>/imports.tf.
resource "google_identity_platform_config" "this" {
  project            = var.project_id
  authorized_domains = local.authorized_domains

  sign_in {
    allow_duplicate_emails = false

    email {
      enabled           = true
      password_required = true
    }

    anonymous {
      enabled = false
    }

    phone_number {
      enabled = false
    }
  }

  client {
    permissions {
      disabled_user_signup   = true
      disabled_user_deletion = true
    }
  }
}
