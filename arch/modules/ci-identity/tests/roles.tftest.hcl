# Spec continuous-delivery, requisito "Permisos mínimos de la service account de
# despliegue": solo firebasehosting.admin y serviceusage.serviceUsageConsumer en el
# proyecto, y ningún rol primitivo. Requisito "Permisos mínimos de la service
# account de despliegue del back": el módulo no concede roles de proyecto a la SA
# del back (sus roles de recurso los concede envs/<entorno>).
mock_provider "google" {
  override_during = plan

  mock_resource "google_service_account" {
    defaults = {
      name  = "projects/turnix-dev-example/serviceAccounts/turnix-dev-front-deploy@turnix-dev-example.iam.gserviceaccount.com"
      email = "turnix-dev-front-deploy@turnix-dev-example.iam.gserviceaccount.com"
    }
  }
}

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

run "deploy_service_account_has_minimum_roles" {
  command = plan

  assert {
    condition = (
      length(google_project_iam_member.front_deploy) == 2 &&
      toset([for m in google_project_iam_member.front_deploy : m.role]) == toset([
        "roles/firebasehosting.admin",
        "roles/serviceusage.serviceUsageConsumer",
      ])
    )
    error_message = "La SA debe recibir exactamente roles/firebasehosting.admin y roles/serviceusage.serviceUsageConsumer."
  }

  assert {
    condition = alltrue([
      for m in google_project_iam_member.front_deploy :
      !contains(["roles/owner", "roles/editor", "roles/viewer"], m.role)
    ])
    error_message = "La SA no debe recibir roles primitivos (owner, editor, viewer)."
  }

  assert {
    condition = alltrue([
      for m in google_project_iam_member.front_deploy :
      m.project == "turnix-dev-example" &&
      m.member == "serviceAccount:turnix-dev-front-deploy@turnix-dev-example.iam.gserviceaccount.com"
    ])
    error_message = "Los roles deben concederse en el proyecto indicado a la SA de despliegue del front."
  }

  assert {
    condition = alltrue([
      for m in google_project_iam_member.front_deploy :
      m.member != "serviceAccount:${google_service_account.back_deploy.email}"
    ])
    error_message = "La SA de despliegue del back no debe recibir roles de proyecto."
  }
}
