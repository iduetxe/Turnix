# Spec continuous-delivery: validación de las entradas de la identidad de despliegue.
mock_provider "google" {
  override_during = plan

  mock_resource "google_iam_workload_identity_pool" {
    defaults = {
      name = "projects/123456/locations/global/workloadIdentityPools/turnix-dev-github"
    }
  }

  mock_resource "google_service_account" {
    defaults = {
      name  = "projects/turnix-dev-example/serviceAccounts/turnix-dev-front-deploy@turnix-dev-example.iam.gserviceaccount.com"
      email = "turnix-dev-front-deploy@turnix-dev-example.iam.gserviceaccount.com"
    }
  }
}

variables {
  project_id           = "turnix-dev-example"
  environment          = "dev"
  github_repository_id = "123456789"
}

run "repository_name_instead_of_id_is_rejected" {
  command = plan

  variables {
    github_repository_id = "iduetxe/Turnix"
  }

  expect_failures = [var.github_repository_id]
}

run "unknown_environment_is_rejected" {
  command = plan

  variables {
    environment = "staging"
  }

  expect_failures = [var.environment]
}

run "ref_outside_branches_is_rejected" {
  command = plan

  variables {
    allowed_ref = "refs/tags/v1.0.0"
  }

  expect_failures = [var.allowed_ref]
}

run "short_branch_name_is_rejected" {
  command = plan

  variables {
    allowed_ref = "main"
  }

  expect_failures = [var.allowed_ref]
}

run "valid_inputs_are_accepted" {
  command = plan

  variables {
    environment = "prod"
    allowed_ref = "refs/heads/main"
  }
}
