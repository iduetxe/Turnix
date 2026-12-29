# Spec web-hosting: el site_id solo admite minúsculas, dígitos y guiones.
mock_provider "google-beta" {}

variables {
  project_id = "turnix-dev-example"
  site_id    = "turnix-dev-web"
}

run "invalid_site_id_is_rejected" {
  command = plan

  variables {
    site_id = "Turnix_Dev"
  }

  expect_failures = [var.site_id]
}

run "valid_site_id_is_accepted" {
  command = plan
}
