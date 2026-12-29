module "hosting" {
  source = "../../modules/hosting"

  providers = {
    google-beta = google-beta
  }

  project_id = var.project_id
  site_id    = var.site_id
}
