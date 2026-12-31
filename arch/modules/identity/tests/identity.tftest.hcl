# Spec identity-platform (design D9 de auth-database-infra): Firebase Auth / Identity
# Platform con email y contraseña, sin registro público y con los dominios del site
# de Firebase Hosting del entorno.
mock_provider "google" {}

variables {
  project_id = "turnix-dev-example"
  site_id    = "turnix-dev-web"
}

# Escenario "Proveedor de email planificado".
run "email_provider_is_planned" {
  command = plan

  assert {
    condition     = google_identity_platform_config.this.project == "turnix-dev-example"
    error_message = "La configuración debe crearse en el proyecto indicado."
  }

  assert {
    condition = (
      google_identity_platform_config.this.sign_in[0].email[0].enabled == true &&
      google_identity_platform_config.this.sign_in[0].email[0].password_required == true
    )
    error_message = "El inicio de sesión por email debe estar habilitado con password_required = true."
  }

  assert {
    condition = (
      google_identity_platform_config.this.sign_in[0].anonymous[0].enabled == false &&
      google_identity_platform_config.this.sign_in[0].phone_number[0].enabled == false
    )
    error_message = "El inicio de sesión anónimo y por teléfono deben estar deshabilitados."
  }
}

# Escenario "Alta y borrado por el usuario desactivados en el plan".
run "user_signup_and_deletion_are_disabled" {
  command = plan

  assert {
    condition     = google_identity_platform_config.this.client[0].permissions[0].disabled_user_signup == true
    error_message = "El alta por el usuario debe estar desactivada (disabled_user_signup = true)."
  }

  assert {
    condition     = google_identity_platform_config.this.client[0].permissions[0].disabled_user_deletion == true
    error_message = "El borrado por el usuario debe estar desactivado (disabled_user_deletion = true)."
  }
}

# Escenario "Sin localhost por defecto".
run "no_localhost_by_default" {
  command = plan

  assert {
    condition     = google_identity_platform_config.this.authorized_domains == tolist(["turnix-dev-web.web.app", "turnix-dev-web.firebaseapp.com"])
    error_message = "Sin allow_localhost los dominios autorizados deben ser solo los del site."
  }

  assert {
    condition     = !contains(output.authorized_domains, "localhost")
    error_message = "localhost no debe figurar entre los dominios autorizados por defecto."
  }
}

run "localhost_when_allowed" {
  command = plan

  variables {
    allow_localhost = true
  }

  assert {
    condition     = google_identity_platform_config.this.authorized_domains == tolist(["turnix-dev-web.web.app", "turnix-dev-web.firebaseapp.com", "localhost"])
    error_message = "Con allow_localhost = true los dominios autorizados deben incluir localhost además de los del site."
  }

  assert {
    condition     = output.authorized_domains == tolist(["turnix-dev-web.web.app", "turnix-dev-web.firebaseapp.com", "localhost"])
    error_message = "La salida authorized_domains debe exponer los dominios autorizados."
  }
}

run "invalid_site_id_is_rejected" {
  command = plan

  variables {
    site_id = "Turnix_Dev.web.app"
  }

  expect_failures = [var.site_id]
}
