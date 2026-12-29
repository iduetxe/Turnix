# Spec web-hosting: dev activa Firebase sobre el proyecto existente con el site por defecto.
# Spec continuous-delivery: dev instancia la identidad de despliegue sin claves
# (módulo ci-identity) y expone sus salidas para las variables del entorno dev de
# GitHub. Las entradas del módulo (entorno, repository_id y ref) se comprueban en
# la salida -verbose del plan con tests/import_test.sh, porque las aserciones no
# ven recursos internos de un módulo.
# Spec api-deployment (design D8 de back-skeleton): dev instancia el repositorio de
# imágenes y el servicio Cloud Run del back y expone back_url y
# back_image_repository. La configuración interna del servicio (CORS, sonda,
# escalado, ingress, allUsers, ausencia de roles primitivos) se comprueba en la
# salida -verbose del plan con tests/import_test.sh.
mock_provider "google" {
  # name y email son computados: se fijan en plan para comprobar las salidas.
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

  mock_resource "google_cloud_run_v2_service" {
    defaults = {
      uri = "https://turnix-dev-back-abc123-no.a.run.app"
    }
  }
}

# La SA del back comparte tipo con la de despliegue del front: se fija su email
# con override_resource para comprobar la salida del módulo.
override_resource {
  target          = module.back.google_service_account.this
  override_during = plan
  values = {
    name  = "projects/turnix-dev-example/serviceAccounts/turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com"
    email = "turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com"
  }
}
mock_provider "google-beta" {}

# Los mock providers no pueden importar: el recurso importado (imports.tf) se
# simula con override_resource.
override_resource {
  target = module.hosting.google_firebase_project.this
  values = {
    project = "turnix-dev-example"
  }
}

variables {
  github_repository_id = "123456789"
}

run "dev_plans_firebase_on_existing_project" {
  command = plan

  variables {
    project_id = "turnix-dev-example"
  }

  assert {
    condition     = module.hosting.site_id == "turnix-dev-web"
    error_message = "El site de dev debe ser turnix-dev-web por defecto."
  }
}

run "dev_exposes_keyless_deploy_identity" {
  command = plan

  variables {
    project_id = "turnix-dev-example"
  }

  assert {
    condition     = output.workload_identity_provider == "projects/123456/locations/global/workloadIdentityPools/turnix-dev-github/providers/github"
    error_message = "La salida workload_identity_provider debe exponer el proveedor de module.ci_identity."
  }

  assert {
    condition     = output.deploy_service_account_email == "turnix-dev-front-deploy@turnix-dev-example.iam.gserviceaccount.com"
    error_message = "La salida deploy_service_account_email debe exponer la SA de despliegue de module.ci_identity."
  }

  assert {
    condition     = output.site_id == "turnix-dev-web"
    error_message = "Añadir la identidad de despliegue no debe alterar el site de hosting."
  }
}

run "dev_deploys_back_on_cloud_run" {
  command = plan

  variables {
    project_id = "turnix-dev-example"
  }

  assert {
    condition     = module.registry.repository_id == "turnix-dev-images"
    error_message = "dev debe crear el repositorio de imágenes turnix-dev-images."
  }

  assert {
    condition     = output.back_image_repository == "europe-southwest1-docker.pkg.dev/turnix-dev-example/turnix-dev-images"
    error_message = "La salida back_image_repository debe exponer el prefijo de imágenes del repositorio de dev."
  }

  assert {
    condition     = module.back.service_name == "turnix-dev-back"
    error_message = "El servicio del back de dev debe llamarse turnix-dev-back."
  }

  assert {
    condition     = module.back.service_account_email == "turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com"
    error_message = "El back de dev debe ejecutarse con su SA dedicada turnix-dev-back."
  }

  assert {
    condition     = output.back_url == "https://turnix-dev-back-abc123-no.a.run.app"
    error_message = "La salida back_url debe exponer la URL del servicio del back."
  }

  assert {
    condition     = output.site_id == "turnix-dev-web" && output.deploy_service_account_email == "turnix-dev-front-deploy@turnix-dev-example.iam.gserviceaccount.com"
    error_message = "Añadir el back no debe alterar el hosting ni la identidad de despliegue del front."
  }
}

run "repository_name_instead_of_id_is_rejected" {
  command = plan

  variables {
    project_id           = "turnix-dev-example"
    github_repository_id = "iduetxe/Turnix"
  }

  expect_failures = [var.github_repository_id]
}

run "region_outside_eu_is_rejected" {
  command = plan

  variables {
    project_id = "turnix-dev-example"
    region     = "us-central1"
  }

  expect_failures = [var.region]
}

run "region_london_not_eu_is_rejected" {
  command = plan

  variables {
    project_id = "turnix-dev-example"
    region     = "europe-west2"
  }

  expect_failures = [var.region]
}

run "region_zurich_not_eu_is_rejected" {
  command = plan

  variables {
    project_id = "turnix-dev-example"
    region     = "europe-west6"
  }

  expect_failures = [var.region]
}
