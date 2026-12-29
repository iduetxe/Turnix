# Spec web-hosting: dev activa Firebase sobre el proyecto existente con el site por defecto.
mock_provider "google" {}
mock_provider "google-beta" {}

# Los mock providers no pueden importar: el recurso importado (imports.tf) se
# simula con override_resource.
override_resource {
  target = module.hosting.google_firebase_project.this
  values = {
    project = "turnix-dev-example"
  }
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
