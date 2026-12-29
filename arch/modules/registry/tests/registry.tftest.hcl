# Spec api-deployment, requisito "Repositorio de imágenes por entorno" (design D8
# de back-skeleton): repositorio Docker turnix-<entorno>-images en la región UE.
mock_provider "google" {
  # id y name son computados: se fijan en plan para comprobar la salida.
  override_during = plan

  mock_resource "google_artifact_registry_repository" {
    defaults = {
      id   = "projects/turnix-dev-example/locations/europe-southwest1/repositories/turnix-dev-images"
      name = "turnix-dev-images"
    }
  }
}

variables {
  project_id  = "turnix-dev-example"
  region      = "europe-southwest1"
  environment = "dev"
}

run "docker_repository_is_planned" {
  command = plan

  assert {
    condition     = google_artifact_registry_repository.this.format == "DOCKER"
    error_message = "El repositorio debe tener formato DOCKER."
  }

  assert {
    condition     = google_artifact_registry_repository.this.repository_id == "turnix-dev-images"
    error_message = "El repositorio debe llamarse turnix-<entorno>-images."
  }

  assert {
    condition     = google_artifact_registry_repository.this.location == "europe-southwest1"
    error_message = "El repositorio debe crearse en la región indicada."
  }

  assert {
    condition     = google_artifact_registry_repository.this.project == "turnix-dev-example"
    error_message = "El repositorio debe crearse en el proyecto indicado."
  }

  assert {
    condition = google_artifact_registry_repository.this.labels == tomap({
      app        = "turnix"
      env        = "dev"
      component  = "images"
      managed-by = "terraform"
    })
    error_message = "El repositorio debe llevar las etiquetas app, env, component=images y managed-by."
  }

  assert {
    condition     = output.repository_url == "europe-southwest1-docker.pkg.dev/turnix-dev-example/turnix-dev-images"
    error_message = "La salida repository_url debe ser <region>-docker.pkg.dev/<proyecto>/<repositorio>."
  }

  assert {
    condition     = output.repository_id == "turnix-dev-images"
    error_message = "La salida repository_id debe exponer el id del repositorio."
  }
}
