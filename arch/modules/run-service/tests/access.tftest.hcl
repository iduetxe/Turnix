# Spec api-deployment, requisito "Acceso público solo al API": el módulo es privado
# por defecto y solo concede roles/run.invoker a allUsers con public = true.
mock_provider "google" {}

variables {
  project_id  = "turnix-dev-example"
  region      = "europe-southwest1"
  environment = "dev"
  component   = "back"
}

run "private_by_default" {
  command = plan

  assert {
    condition     = length(google_cloud_run_v2_service_iam_member.public) == 0
    error_message = "Sin public no debe planificarse ningún binding para allUsers."
  }
}

run "public_grants_invoker_to_all_users" {
  command = plan

  variables {
    public = true
  }

  assert {
    condition     = length(google_cloud_run_v2_service_iam_member.public) == 1
    error_message = "Con public = true debe planificarse un único binding público."
  }

  assert {
    condition     = google_cloud_run_v2_service_iam_member.public[0].member == "allUsers" && google_cloud_run_v2_service_iam_member.public[0].role == "roles/run.invoker"
    error_message = "El binding público debe ser roles/run.invoker para allUsers."
  }

  assert {
    condition     = google_cloud_run_v2_service_iam_member.public[0].name == "turnix-dev-back" && google_cloud_run_v2_service_iam_member.public[0].location == "europe-southwest1"
    error_message = "El binding público debe aplicarse sobre el servicio del módulo."
  }
}
