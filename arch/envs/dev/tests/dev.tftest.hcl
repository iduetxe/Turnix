# Spec web-hosting: dev activa Firebase sobre el proyecto existente con el site por defecto.
# Spec continuous-delivery: dev instancia la identidad de despliegue sin claves
# (módulo ci-identity) y expone sus salidas para las variables del entorno dev de
# GitHub. Las entradas del módulo (entorno, repository_id y ref) se comprueban en
# la salida -verbose del plan con tests/import_test.sh, porque las aserciones no
# ven recursos internos de un módulo.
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
