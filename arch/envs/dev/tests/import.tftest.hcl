# Spec web-hosting, escenario "Firebase ya activo en el proyecto" (design D7).
# Las aserciones de `terraform test` no pueden inspeccionar recursos internos del
# módulo ni la acción planificada (crear/importar); este fichero garantiza que el plan
# con el bloque `import` es válido con mocks, y tests/import_test.sh comprueba en la
# salida -verbose de este fichero que el proyecto Firebase se importa y no se crea,
# y la configuración interna de los módulos (back, job, red, BD e identidad).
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

# El email de la SA del back es computado: se fija en plan para que el usuario IAM
# de la BD, DB_USER y la SA del job aparezcan en la salida -verbose que comprueba
# tests/import_test.sh (spec database-infrastructure y api-deployment).
override_resource {
  target          = module.back.google_service_account.this
  override_during = plan
  values = {
    name  = "projects/turnix-dev-example/serviceAccounts/turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com"
    email = "turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com"
  }
}

run "existing_firebase_project_is_imported" {
  command = plan

  variables {
    project_id           = "turnix-dev-example"
    github_repository_id = "123456789"
  }

  assert {
    condition     = output.site_id == "turnix-dev-web"
    error_message = "El plan con el import debe seguir creando el site turnix-dev-web."
  }
}
