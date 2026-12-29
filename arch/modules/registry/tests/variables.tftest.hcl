# Spec api-deployment: el módulo registry solo admite los entornos dev y prod y
# regiones de la UE.
mock_provider "google" {}

variables {
  project_id  = "turnix-dev-example"
  region      = "europe-southwest1"
  environment = "dev"
}

run "unknown_environment_is_rejected" {
  command = plan

  variables {
    environment = "staging"
  }

  expect_failures = [var.environment]
}

run "region_outside_eu_is_rejected" {
  command = plan

  variables {
    region = "us-central1"
  }

  expect_failures = [var.region]
}

run "valid_inputs_are_accepted" {
  command = plan
}
