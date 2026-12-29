# Spec infrastructure-bootstrap: bucket de estado remoto seguro y etiquetado.
mock_provider "google" {}

variables {
  project_id  = "turnix-dev-example"
  environment = "dev"
  region      = "europe-southwest1"
}

run "state_bucket_is_secure" {
  command = plan

  assert {
    condition     = google_storage_bucket.tfstate.name == "turnix-dev-tfstate"
    error_message = "El bucket debe llamarse turnix-<entorno>-tfstate."
  }

  assert {
    condition     = google_storage_bucket.tfstate.project == "turnix-dev-example"
    error_message = "El bucket debe crearse en el proyecto indicado."
  }

  assert {
    condition     = lower(google_storage_bucket.tfstate.location) == "europe-southwest1"
    error_message = "El bucket debe ubicarse en la región indicada (UE)."
  }

  assert {
    condition     = google_storage_bucket.tfstate.versioning[0].enabled == true
    error_message = "El versionado de objetos debe estar activado."
  }

  assert {
    condition     = google_storage_bucket.tfstate.uniform_bucket_level_access == true
    error_message = "El acceso uniforme a nivel de bucket debe estar activado."
  }

  assert {
    condition     = google_storage_bucket.tfstate.public_access_prevention == "enforced"
    error_message = "La prevención de acceso público debe estar forzada."
  }

  assert {
    condition     = google_storage_bucket.tfstate.force_destroy == false
    error_message = "El bucket no debe borrar objetos al eliminarse (force_destroy = false)."
  }

  assert {
    condition = (
      google_storage_bucket.tfstate.labels["app"] == "turnix" &&
      google_storage_bucket.tfstate.labels["env"] == "dev" &&
      google_storage_bucket.tfstate.labels["component"] == "tfstate" &&
      google_storage_bucket.tfstate.labels["managed-by"] == "terraform"
    )
    error_message = "El bucket debe llevar las etiquetas app, env, component=tfstate y managed-by."
  }

  assert {
    condition     = output.state_bucket_name == "turnix-dev-tfstate"
    error_message = "La salida state_bucket_name debe exponer el nombre del bucket."
  }
}

run "state_bucket_name_follows_environment" {
  command = plan

  variables {
    environment = "prod"
  }

  assert {
    condition     = google_storage_bucket.tfstate.name == "turnix-prod-tfstate"
    error_message = "El nombre del bucket debe derivarse del entorno."
  }
}
