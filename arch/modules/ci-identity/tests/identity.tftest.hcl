# Spec continuous-delivery, requisito "Identidad de despliegue sin claves":
# pool y proveedor OIDC de GitHub restringidos al repositorio (id numérico) y a
# refs/heads/main, y service accounts de despliegue del front y del back
# suplantables solo desde ese repositorio.
mock_provider "google" {
  # name y email son computados: se fijan en plan para poder comprobar el
  # principalSet y las salidas.
  override_during = plan

  mock_resource "google_iam_workload_identity_pool" {
    defaults = {
      name = "projects/123456/locations/global/workloadIdentityPools/turnix-dev-github"
    }
  }

  mock_resource "google_iam_workload_identity_pool_provider" {
    defaults = {
      name = "projects/123456/locations/global/workloadIdentityPools/turnix-dev-github/providers/github"
    }
  }

  mock_resource "google_service_account" {
    defaults = {
      name  = "projects/turnix-dev-example/serviceAccounts/turnix-dev-front-deploy@turnix-dev-example.iam.gserviceaccount.com"
      email = "turnix-dev-front-deploy@turnix-dev-example.iam.gserviceaccount.com"
    }
  }
}

# La SA del back comparte tipo con la del front: se fijan su name y email con
# override_resource para distinguirlas en las aserciones.
override_resource {
  target          = google_service_account.back_deploy
  override_during = plan
  values = {
    name  = "projects/turnix-dev-example/serviceAccounts/turnix-dev-back-deploy@turnix-dev-example.iam.gserviceaccount.com"
    email = "turnix-dev-back-deploy@turnix-dev-example.iam.gserviceaccount.com"
  }
}

variables {
  project_id           = "turnix-dev-example"
  environment          = "dev"
  github_repository_id = "123456789"
}

run "github_oidc_federation_is_restricted" {
  command = plan

  assert {
    condition     = google_iam_workload_identity_pool.github.workload_identity_pool_id == "turnix-dev-github"
    error_message = "El pool debe llamarse turnix-<entorno>-github."
  }

  assert {
    condition     = google_iam_workload_identity_pool.github.project == "turnix-dev-example"
    error_message = "El pool debe crearse en el proyecto indicado."
  }

  assert {
    condition     = google_iam_workload_identity_pool_provider.github.workload_identity_pool_provider_id == "github"
    error_message = "El proveedor debe llamarse github."
  }

  assert {
    condition     = google_iam_workload_identity_pool_provider.github.workload_identity_pool_id == "turnix-dev-github"
    error_message = "El proveedor debe pertenecer al pool turnix-dev-github."
  }

  assert {
    condition     = google_iam_workload_identity_pool_provider.github.oidc[0].issuer_uri == "https://token.actions.githubusercontent.com"
    error_message = "El issuer del proveedor debe ser https://token.actions.githubusercontent.com."
  }

  assert {
    condition = (
      google_iam_workload_identity_pool_provider.github.attribute_mapping["google.subject"] == "assertion.sub" &&
      google_iam_workload_identity_pool_provider.github.attribute_mapping["attribute.repository"] == "assertion.repository" &&
      google_iam_workload_identity_pool_provider.github.attribute_mapping["attribute.repository_id"] == "assertion.repository_id" &&
      google_iam_workload_identity_pool_provider.github.attribute_mapping["attribute.ref"] == "assertion.ref"
    )
    error_message = "attribute_mapping debe mapear google.subject, attribute.repository, attribute.repository_id y attribute.ref."
  }

  assert {
    condition     = google_iam_workload_identity_pool_provider.github.attribute_condition == "assertion.repository_id == \"123456789\" && assertion.ref == \"refs/heads/main\""
    error_message = "attribute_condition debe exigir repository_id == \"123456789\" y ref == \"refs/heads/main\"."
  }

  assert {
    condition     = google_service_account.front_deploy.account_id == "turnix-dev-front-deploy"
    error_message = "La service account debe llamarse turnix-<entorno>-front-deploy."
  }

  assert {
    condition     = google_service_account.front_deploy.project == "turnix-dev-example"
    error_message = "La service account debe crearse en el proyecto indicado."
  }

  assert {
    condition     = google_service_account_iam_member.workload_identity_user.role == "roles/iam.workloadIdentityUser"
    error_message = "El binding sobre la service account debe ser roles/iam.workloadIdentityUser."
  }

  assert {
    condition     = google_service_account_iam_member.workload_identity_user.member == "principalSet://iam.googleapis.com/projects/123456/locations/global/workloadIdentityPools/turnix-dev-github/attribute.repository_id/123456789"
    error_message = "workloadIdentityUser debe concederse al principalSet del repository_id del pool."
  }

  assert {
    condition     = google_service_account_iam_member.workload_identity_user.service_account_id == "projects/turnix-dev-example/serviceAccounts/turnix-dev-front-deploy@turnix-dev-example.iam.gserviceaccount.com"
    error_message = "workloadIdentityUser debe concederse sobre la service account de despliegue del front."
  }

  assert {
    condition     = output.workload_identity_provider == "projects/123456/locations/global/workloadIdentityPools/turnix-dev-github/providers/github"
    error_message = "La salida workload_identity_provider debe exponer el nombre completo del proveedor."
  }

  assert {
    condition     = output.service_account_email == "turnix-dev-front-deploy@turnix-dev-example.iam.gserviceaccount.com"
    error_message = "La salida service_account_email debe exponer el email de la service account."
  }
}

run "back_deploy_identity_is_restricted" {
  command = plan

  assert {
    condition     = google_service_account.back_deploy.account_id == "turnix-dev-back-deploy"
    error_message = "La service account del back debe llamarse turnix-<entorno>-back-deploy."
  }

  assert {
    condition     = google_service_account.back_deploy.project == "turnix-dev-example"
    error_message = "La service account del back debe crearse en el proyecto indicado."
  }

  assert {
    condition     = google_service_account_iam_member.back_deploy_workload_identity_user.role == "roles/iam.workloadIdentityUser"
    error_message = "El binding sobre la SA del back debe ser roles/iam.workloadIdentityUser."
  }

  assert {
    condition     = google_service_account_iam_member.back_deploy_workload_identity_user.member == "principalSet://iam.googleapis.com/projects/123456/locations/global/workloadIdentityPools/turnix-dev-github/attribute.repository_id/123456789"
    error_message = "workloadIdentityUser de la SA del back debe concederse al principalSet del repository_id del pool."
  }

  assert {
    condition     = google_service_account_iam_member.back_deploy_workload_identity_user.service_account_id == "projects/turnix-dev-example/serviceAccounts/turnix-dev-back-deploy@turnix-dev-example.iam.gserviceaccount.com"
    error_message = "workloadIdentityUser debe concederse sobre la SA de despliegue del back."
  }

  assert {
    condition     = output.back_deploy_service_account_email == "turnix-dev-back-deploy@turnix-dev-example.iam.gserviceaccount.com"
    error_message = "La salida back_deploy_service_account_email debe exponer el email de la SA del back."
  }

  assert {
    condition     = output.service_account_email == "turnix-dev-front-deploy@turnix-dev-example.iam.gserviceaccount.com"
    error_message = "Añadir la SA del back no debe alterar la salida de la SA del front."
  }
}

run "allowed_ref_is_configurable" {
  command = plan

  variables {
    environment = "prod"
    allowed_ref = "refs/heads/release"
  }

  assert {
    condition     = google_iam_workload_identity_pool_provider.github.attribute_condition == "assertion.repository_id == \"123456789\" && assertion.ref == \"refs/heads/release\""
    error_message = "attribute_condition debe usar el allowed_ref recibido."
  }

  assert {
    condition     = google_iam_workload_identity_pool.github.workload_identity_pool_id == "turnix-prod-github" && google_service_account.front_deploy.account_id == "turnix-prod-front-deploy" && google_service_account.back_deploy.account_id == "turnix-prod-back-deploy"
    error_message = "Los nombres del pool y de las service accounts deben derivarse del entorno."
  }
}
