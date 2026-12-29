# Spec api-deployment (design D8 de back-skeleton): servicio Cloud Run genérico con
# identidad propia, escala a cero, variables de entorno, sonda de vida opcional e
# imagen inicial por defecto.
mock_provider "google" {
  # email, uri y name son computados: se fijan en plan para comprobar las salidas.
  override_during = plan

  mock_resource "google_service_account" {
    defaults = {
      name  = "projects/turnix-dev-example/serviceAccounts/turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com"
      email = "turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com"
    }
  }

  mock_resource "google_cloud_run_v2_service" {
    defaults = {
      uri = "https://turnix-dev-back-abc123-no.a.run.app"
    }
  }
}

variables {
  project_id  = "turnix-dev-example"
  region      = "europe-southwest1"
  environment = "dev"
  component   = "back"
}

run "service_and_identity_are_planned" {
  command = plan

  variables {
    liveness_path = "/health"
    env = {
      CORS_ALLOWED_ORIGINS = "https://a.example,https://b.example"
      FOO                  = "bar"
    }
  }

  assert {
    condition     = google_service_account.this.account_id == "turnix-dev-back"
    error_message = "La service account debe llamarse turnix-<entorno>-<componente>."
  }

  assert {
    condition     = google_service_account.this.project == "turnix-dev-example"
    error_message = "La service account debe crearse en el proyecto indicado."
  }

  assert {
    condition     = google_cloud_run_v2_service.this.name == "turnix-dev-back"
    error_message = "El servicio debe llamarse turnix-<entorno>-<componente>."
  }

  assert {
    condition     = google_cloud_run_v2_service.this.location == "europe-southwest1" && google_cloud_run_v2_service.this.project == "turnix-dev-example"
    error_message = "El servicio debe crearse en la región y el proyecto indicados."
  }

  assert {
    condition     = google_cloud_run_v2_service.this.template[0].service_account == "turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com"
    error_message = "El servicio debe ejecutarse con su service account dedicada."
  }

  assert {
    condition     = google_cloud_run_v2_service.this.template[0].scaling[0].min_instance_count == 0
    error_message = "El servicio debe escalar a cero (min_instance_count = 0)."
  }

  assert {
    condition     = google_cloud_run_v2_service.this.template[0].scaling[0].max_instance_count == 2
    error_message = "max_instance_count debe ser 2 por defecto."
  }

  assert {
    condition = {
      for e in google_cloud_run_v2_service.this.template[0].containers[0].env : e.name => e.value
      } == {
      CORS_ALLOWED_ORIGINS = "https://a.example,https://b.example"
      FOO                  = "bar"
    }
    error_message = "El contenedor debe recibir exactamente las variables del mapa env."
  }

  assert {
    condition     = google_cloud_run_v2_service.this.template[0].containers[0].liveness_probe[0].http_get[0].path == "/health"
    error_message = "La sonda de vida HTTP debe apuntar a liveness_path."
  }

  assert {
    condition     = google_cloud_run_v2_service.this.template[0].containers[0].image == "us-docker.pkg.dev/cloudrun/container/hello"
    error_message = "La imagen inicial por defecto debe ser us-docker.pkg.dev/cloudrun/container/hello."
  }

  assert {
    condition = google_cloud_run_v2_service.this.labels == tomap({
      app        = "turnix"
      env        = "dev"
      component  = "back"
      managed-by = "terraform"
    })
    error_message = "El servicio debe llevar las etiquetas app, env, component y managed-by."
  }

  assert {
    condition     = google_cloud_run_v2_service.this.ingress == "INGRESS_TRAFFIC_INTERNAL_ONLY"
    error_message = "El ingress por defecto debe ser interno (privado por defecto)."
  }

  assert {
    condition     = output.url == "https://turnix-dev-back-abc123-no.a.run.app"
    error_message = "La salida url debe exponer la URL del servicio."
  }

  assert {
    condition     = output.service_name == "turnix-dev-back"
    error_message = "La salida service_name debe exponer el nombre del servicio."
  }

  assert {
    condition     = output.service_account_email == "turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com"
    error_message = "La salida service_account_email debe exponer el email de la SA."
  }
}

run "no_liveness_probe_by_default" {
  command = plan

  assert {
    condition     = length(google_cloud_run_v2_service.this.template[0].containers[0].liveness_probe) == 0
    error_message = "Sin liveness_path no debe configurarse sonda de vida."
  }

  assert {
    condition     = length(google_cloud_run_v2_service.this.template[0].containers[0].env) == 0
    error_message = "Sin env el contenedor no debe recibir variables."
  }
}

run "custom_scaling_ingress_and_image" {
  command = plan

  variables {
    max_instance_count = 5
    ingress            = "INGRESS_TRAFFIC_ALL"
    image              = "europe-southwest1-docker.pkg.dev/turnix-dev-example/turnix-dev-images/back:3f2c1ab"
  }

  assert {
    condition     = google_cloud_run_v2_service.this.template[0].scaling[0].max_instance_count == 5
    error_message = "max_instance_count debe tomarse de la variable."
  }

  assert {
    condition     = google_cloud_run_v2_service.this.ingress == "INGRESS_TRAFFIC_ALL"
    error_message = "El ingress debe tomarse de la variable."
  }

  assert {
    condition     = google_cloud_run_v2_service.this.template[0].containers[0].image == "europe-southwest1-docker.pkg.dev/turnix-dev-example/turnix-dev-images/back:3f2c1ab"
    error_message = "La imagen inicial debe tomarse de la variable."
  }
}

run "invalid_inputs_are_rejected" {
  command = plan

  variables {
    environment   = "staging"
    component     = "Back_API"
    ingress       = "ALL"
    liveness_path = "health"
  }

  expect_failures = [var.environment, var.component, var.ingress, var.liveness_path]
}
