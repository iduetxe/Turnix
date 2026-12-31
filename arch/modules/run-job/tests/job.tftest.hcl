# Spec database-infrastructure, requisito "Job de administración del back" (design
# D8 de auth-database-infra): Cloud Run job con la identidad recibida (sin crear SA),
# variables de entorno y salida a la VPC como run-service, sin reintentos y sin
# bindings de invocación. Que el módulo no declara ninguna SA ni ningún binding IAM
# se comprueba en el plan de envs/dev (envs/dev/tests/import_test.sh).
mock_provider "google" {}

variables {
  project_id            = "turnix-dev-example"
  region                = "europe-southwest1"
  environment           = "dev"
  component             = "back-admin"
  service_account_email = "turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com"
}

run "admin_job_is_planned" {
  command = plan

  variables {
    env = {
      DB_NAME = "turnix"
      FOO     = "bar"
    }
    vpc_egress = {
      network    = "turnix-dev-vpc"
      subnetwork = "turnix-dev-run"
      egress     = "PRIVATE_RANGES_ONLY"
    }
  }

  assert {
    condition = (
      google_cloud_run_v2_job.this.name == "turnix-dev-back-admin" &&
      google_cloud_run_v2_job.this.location == "europe-southwest1" &&
      google_cloud_run_v2_job.this.project == "turnix-dev-example"
    )
    error_message = "El job debe llamarse turnix-<entorno>-<componente> y crearse en la región y el proyecto indicados."
  }

  assert {
    condition     = google_cloud_run_v2_job.this.template[0].template[0].service_account == "turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com"
    error_message = "El job debe ejecutarse con la service account recibida."
  }

  assert {
    condition = {
      for e in google_cloud_run_v2_job.this.template[0].template[0].containers[0].env : e.name => e.value
      } == {
      DB_NAME = "turnix"
      FOO     = "bar"
    }
    error_message = "El contenedor debe recibir exactamente las variables del mapa env."
  }

  assert {
    condition = (
      google_cloud_run_v2_job.this.template[0].template[0].vpc_access[0].network_interfaces[0].network == "turnix-dev-vpc" &&
      google_cloud_run_v2_job.this.template[0].template[0].vpc_access[0].network_interfaces[0].subnetwork == "turnix-dev-run" &&
      google_cloud_run_v2_job.this.template[0].template[0].vpc_access[0].egress == "PRIVATE_RANGES_ONLY"
    )
    error_message = "El job debe salir a la VPC con la red, la subred y el egress de vpc_egress."
  }

  assert {
    condition     = google_cloud_run_v2_job.this.template[0].template[0].max_retries == 0
    error_message = "Un comando de administración no se reintenta solo (max_retries = 0)."
  }

  assert {
    condition     = google_cloud_run_v2_job.this.template[0].template[0].timeout == "600s"
    error_message = "El timeout por defecto debe ser 600s."
  }

  assert {
    condition = (
      google_cloud_run_v2_job.this.labels == tomap({
        app        = "turnix"
        env        = "dev"
        component  = "back-admin"
        managed-by = "terraform"
      }) &&
      google_cloud_run_v2_job.this.template[0].labels == tomap({
        app        = "turnix"
        env        = "dev"
        component  = "back-admin"
        managed-by = "terraform"
      })
    )
    error_message = "El job y sus ejecuciones deben llevar las etiquetas app, env, component y managed-by."
  }

  assert {
    condition     = google_cloud_run_v2_job.this.template[0].template[0].containers[0].image == "us-docker.pkg.dev/cloudrun/container/job"
    error_message = "La imagen inicial por defecto debe ser us-docker.pkg.dev/cloudrun/container/job."
  }

  assert {
    condition     = google_cloud_run_v2_job.this.deletion_protection == true
    error_message = "deletion_protection debe estar activado por defecto."
  }

  assert {
    condition     = output.job_name == "turnix-dev-back-admin"
    error_message = "La salida job_name debe exponer el nombre del job."
  }
}

run "no_vpc_access_or_env_by_default" {
  command = plan

  assert {
    condition     = length(google_cloud_run_v2_job.this.template[0].template[0].vpc_access) == 0
    error_message = "Sin vpc_egress el job no debe tener bloque vpc_access."
  }

  assert {
    condition     = length(google_cloud_run_v2_job.this.template[0].template[0].containers[0].env) == 0
    error_message = "Sin env el contenedor no debe recibir variables."
  }
}

run "custom_image_timeout_and_protection" {
  command = plan

  variables {
    image               = "europe-southwest1-docker.pkg.dev/turnix-dev-example/turnix-dev-images/back:3f2c1ab"
    timeout             = "300s"
    deletion_protection = false
  }

  assert {
    condition     = google_cloud_run_v2_job.this.template[0].template[0].containers[0].image == "europe-southwest1-docker.pkg.dev/turnix-dev-example/turnix-dev-images/back:3f2c1ab"
    error_message = "La imagen inicial debe tomarse de la variable."
  }

  assert {
    condition     = google_cloud_run_v2_job.this.template[0].template[0].timeout == "300s"
    error_message = "El timeout debe tomarse de la variable."
  }

  assert {
    condition     = google_cloud_run_v2_job.this.deletion_protection == false
    error_message = "deletion_protection debe tomarse de la variable."
  }
}

run "invalid_inputs_are_rejected" {
  command = plan

  variables {
    region                = "us-central1"
    environment           = "staging"
    component             = "Back_Admin"
    service_account_email = "alguien@example.com"
    timeout               = "10m"
    vpc_egress = {
      network    = "turnix-dev-vpc"
      subnetwork = "turnix-dev-run"
      egress     = "SOME_TRAFFIC"
    }
  }

  expect_failures = [var.region, var.environment, var.component, var.service_account_email, var.timeout, var.vpc_egress]
}
