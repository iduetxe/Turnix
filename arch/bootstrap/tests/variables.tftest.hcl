# Spec infrastructure-bootstrap: validación de variables (región UE y entorno).
mock_provider "google" {}

variables {
  project_id  = "turnix-dev-example"
  environment = "dev"
  region      = "europe-southwest1"
}

run "region_outside_eu_is_rejected" {
  command = plan

  variables {
    region = "us-central1"
  }

  expect_failures = [var.region]
}

run "unknown_environment_is_rejected" {
  command = plan

  variables {
    environment = "staging"
  }

  expect_failures = [var.environment]
}

run "eu_region_and_valid_environment_are_accepted" {
  command = plan

  variables {
    environment = "prod"
    region      = "europe-west1"
  }
}

run "region_london_not_eu_is_rejected" {
  command = plan

  variables {
    region = "europe-west2"
  }

  expect_failures = [var.region]
}

run "region_zurich_not_eu_is_rejected" {
  command = plan

  variables {
    region = "europe-west6"
  }

  expect_failures = [var.region]
}
