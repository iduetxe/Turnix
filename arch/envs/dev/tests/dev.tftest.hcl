# Spec web-hosting: dev activa Firebase sobre el proyecto existente con el site por defecto.
# Spec continuous-delivery: dev instancia la identidad de despliegue sin claves
# (módulo ci-identity) y expone sus salidas para las variables del entorno dev de
# GitHub. Las entradas del módulo (entorno, repository_id y ref) se comprueban en
# la salida -verbose del plan con tests/import_test.sh, porque las aserciones no
# ven recursos internos de un módulo.
# Spec api-deployment (design D8 de back-skeleton): dev instancia el repositorio de
# imágenes y el servicio Cloud Run del back y expone back_url y
# back_image_repository. La configuración interna del servicio (CORS, sonda,
# escalado, ingress, allUsers, ausencia de roles primitivos) se comprueba en la
# salida -verbose del plan con tests/import_test.sh.
# Spec continuous-delivery, requisito "Permisos mínimos de la service account de
# despliegue del back" (design D3 de back-deploy-pipeline): dev concede a
# turnix-dev-back-deploy solo roles de recurso sobre el repositorio de imágenes, el
# servicio del back y su SA de ejecución, y expone back_deploy_service_account_email
# y region para las variables del entorno dev de GitHub.
# Specs database-infrastructure, identity-platform y api-deployment (design D2–D10
# de auth-database-infra): red privada, Cloud SQL con autenticación IAM, Identity
# Platform, job de administración, IAM de proyecto de la SA del back y de las
# personas de Cloud SQL Studio, y variables DB_* y salida a la VPC del back. Lo que
# las aserciones no ven (recursos internos de los módulos y acción planificada) se
# comprueba en la salida -verbose del plan con tests/import_test.sh.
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

  mock_resource "google_cloud_run_v2_service" {
    defaults = {
      uri = "https://turnix-dev-back-abc123-no.a.run.app"
    }
  }
}

# La SA del back comparte tipo con la de despliegue del front: se fija su email
# con override_resource para comprobar la salida del módulo.
override_resource {
  target          = module.back.google_service_account.this
  override_during = plan
  values = {
    name  = "projects/turnix-dev-example/serviceAccounts/turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com"
    email = "turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com"
  }
}

# La SA de despliegue del back también comparte tipo: se fija su email para
# distinguir sus bindings de los de la SA del front.
override_resource {
  target          = module.ci_identity.google_service_account.back_deploy
  override_during = plan
  values = {
    name  = "projects/turnix-dev-example/serviceAccounts/turnix-dev-back-deploy@turnix-dev-example.iam.gserviceaccount.com"
    email = "turnix-dev-back-deploy@turnix-dev-example.iam.gserviceaccount.com"
  }
}
mock_provider "google-beta" {
  # app_id es computado: se fija en plan para comprobar la app web de module.hosting.
  override_during = plan

  mock_resource "google_firebase_web_app" {
    defaults = {
      app_id = "1:123456789:web:abcdef0123456789"
    }
  }
}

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

run "dev_deploys_back_on_cloud_run" {
  command = plan

  variables {
    project_id = "turnix-dev-example"
  }

  assert {
    condition     = module.registry.repository_id == "turnix-dev-images"
    error_message = "dev debe crear el repositorio de imágenes turnix-dev-images."
  }

  assert {
    condition     = output.back_image_repository == "europe-southwest1-docker.pkg.dev/turnix-dev-example/turnix-dev-images"
    error_message = "La salida back_image_repository debe exponer el prefijo de imágenes del repositorio de dev."
  }

  assert {
    condition     = module.back.service_name == "turnix-dev-back"
    error_message = "El servicio del back de dev debe llamarse turnix-dev-back."
  }

  assert {
    condition     = module.back.service_account_email == "turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com"
    error_message = "El back de dev debe ejecutarse con su SA dedicada turnix-dev-back."
  }

  assert {
    condition     = output.back_url == "https://turnix-dev-back-abc123-no.a.run.app"
    error_message = "La salida back_url debe exponer la URL del servicio del back."
  }

  assert {
    condition     = output.site_id == "turnix-dev-web" && output.deploy_service_account_email == "turnix-dev-front-deploy@turnix-dev-example.iam.gserviceaccount.com"
    error_message = "Añadir el back no debe alterar el hosting ni la identidad de despliegue del front."
  }
}

run "dev_grants_back_deploy_resource_roles" {
  command = plan

  variables {
    project_id = "turnix-dev-example"
  }

  assert {
    condition = (
      google_artifact_registry_repository_iam_member.back_deploy_writer.repository == "turnix-dev-images" &&
      google_artifact_registry_repository_iam_member.back_deploy_writer.location == "europe-southwest1" &&
      google_artifact_registry_repository_iam_member.back_deploy_writer.project == "turnix-dev-example" &&
      google_artifact_registry_repository_iam_member.back_deploy_writer.role == "roles/artifactregistry.writer" &&
      google_artifact_registry_repository_iam_member.back_deploy_writer.member == "serviceAccount:turnix-dev-back-deploy@turnix-dev-example.iam.gserviceaccount.com"
    )
    error_message = "turnix-dev-back-deploy debe recibir roles/artifactregistry.writer sobre el repositorio turnix-dev-images."
  }

  assert {
    condition = (
      google_cloud_run_v2_service_iam_member.back_deploy_developer.name == "turnix-dev-back" &&
      google_cloud_run_v2_service_iam_member.back_deploy_developer.location == "europe-southwest1" &&
      google_cloud_run_v2_service_iam_member.back_deploy_developer.project == "turnix-dev-example" &&
      google_cloud_run_v2_service_iam_member.back_deploy_developer.role == "roles/run.developer" &&
      google_cloud_run_v2_service_iam_member.back_deploy_developer.member == "serviceAccount:turnix-dev-back-deploy@turnix-dev-example.iam.gserviceaccount.com"
    )
    error_message = "turnix-dev-back-deploy debe recibir roles/run.developer sobre el servicio turnix-dev-back."
  }

  assert {
    condition = (
      google_service_account_iam_member.back_deploy_act_as.service_account_id == "projects/turnix-dev-example/serviceAccounts/turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com" &&
      google_service_account_iam_member.back_deploy_act_as.role == "roles/iam.serviceAccountUser" &&
      google_service_account_iam_member.back_deploy_act_as.member == "serviceAccount:turnix-dev-back-deploy@turnix-dev-example.iam.gserviceaccount.com"
    )
    error_message = "turnix-dev-back-deploy debe recibir roles/iam.serviceAccountUser sobre la SA de ejecución turnix-dev-back."
  }

  assert {
    condition = alltrue([
      for m in [
        google_artifact_registry_repository_iam_member.back_deploy_writer.member,
        google_cloud_run_v2_service_iam_member.back_deploy_developer.member,
        google_service_account_iam_member.back_deploy_act_as.member,
      ] : !strcontains(m, "turnix-dev-front-deploy")
    ])
    error_message = "La SA del front (turnix-dev-front-deploy) no debe recibir roles sobre Artifact Registry, Cloud Run ni la SA turnix-dev-back."
  }

  assert {
    condition     = output.back_deploy_service_account_email == "turnix-dev-back-deploy@turnix-dev-example.iam.gserviceaccount.com"
    error_message = "La salida back_deploy_service_account_email debe exponer la SA de despliegue del back (variable GCP_BACK_DEPLOY_SERVICE_ACCOUNT)."
  }

  assert {
    condition     = output.region == "europe-southwest1"
    error_message = "La salida region debe exponer la región del entorno (variable GCP_REGION)."
  }

  assert {
    condition     = output.deploy_service_account_email == "turnix-dev-front-deploy@turnix-dev-example.iam.gserviceaccount.com"
    error_message = "Añadir la SA del back no debe alterar la salida de la SA del front."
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

# Escenario "Protección en dev": tier por variable (por defecto db-f1-micro) y
# nombre de la instancia. Backups y deletion_protection = true de la instancia se
# comprueban en tests/import_test.sh (recursos internos de module.database).
run "dev_database_protection" {
  command = plan

  variables {
    project_id = "turnix-dev-example"
  }

  assert {
    condition     = var.db_tier == "db-f1-micro" && var.db_pitr_enabled == false
    error_message = "dev debe usar el tier db-f1-micro y PITR desactivado por defecto."
  }

  assert {
    condition     = module.database.instance_name == "turnix-dev-db" && module.database.database_name == "turnix"
    error_message = "dev debe crear la instancia turnix-dev-db con la base de datos turnix."
  }
}

# Escenario "Usuario IAM del back" (los usuarios son solo IAM, sin contraseña; que
# no se planifica ningún recurso de Secret Manager se comprueba en import_test.sh).
run "dev_back_iam_database_user" {
  command = plan

  variables {
    project_id = "turnix-dev-example"
  }

  assert {
    condition     = module.database.iam_users == tomap({ "turnix-dev-back@turnix-dev-example.iam" = "CLOUD_IAM_SERVICE_ACCOUNT" })
    error_message = "El único usuario de turnix-dev-db debe ser el de la SA turnix-dev-back (CLOUD_IAM_SERVICE_ACCOUNT, sin .gserviceaccount.com)."
  }

  assert {
    condition     = alltrue([for t in values(module.database.iam_users) : contains(["CLOUD_IAM_SERVICE_ACCOUNT", "CLOUD_IAM_USER"], t)])
    error_message = "Ningún usuario de la instancia puede ser BUILT_IN."
  }
}

# Escenarios "Roles de proyecto cerrados" y "Ninguna otra SA con acceso a la BD".
run "dev_back_project_roles" {
  command = plan

  variables {
    project_id = "turnix-dev-example"
  }

  assert {
    condition = toset([
      for m in google_project_iam_member.back : m.role
      if m.member == "serviceAccount:turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com"
      ]) == toset([
      "roles/cloudsql.client",
      "roles/cloudsql.instanceUser",
      "roles/firebaseauth.admin",
    ]) && length(google_project_iam_member.back) == 3
    error_message = "La SA turnix-dev-back debe recibir exactamente roles/cloudsql.client, roles/cloudsql.instanceUser y roles/firebaseauth.admin."
  }

  assert {
    condition     = alltrue([for m in google_project_iam_member.back : m.project == "turnix-dev-example"])
    error_message = "Los roles de la SA del back deben concederse en el proyecto de dev."
  }

  assert {
    condition = alltrue([
      for m in concat(values(google_project_iam_member.back), values(google_project_iam_member.db_studio)) :
      m.member == "serviceAccount:turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com" || startswith(m.member, "user:")
      if contains(["roles/cloudsql.client", "roles/cloudsql.instanceUser"], m.role)
    ])
    error_message = "Ninguna service account distinta de turnix-dev-back puede recibir roles/cloudsql.client ni roles/cloudsql.instanceUser."
  }
}

# Escenario "Sin personas por defecto".
run "dev_no_studio_users_by_default" {
  command = plan

  variables {
    project_id = "turnix-dev-example"
  }

  assert {
    condition     = !contains(values(module.database.iam_users), "CLOUD_IAM_USER")
    error_message = "Sin db_studio_users no debe planificarse ningún usuario CLOUD_IAM_USER."
  }

  assert {
    condition     = length(google_project_iam_member.db_studio) == 0
    error_message = "Sin db_studio_users no debe planificarse ningún binding con miembro user:."
  }

  assert {
    condition     = alltrue([for m in google_project_iam_member.back : !startswith(m.member, "user:")])
    error_message = "Ningún binding de proyecto de dev debe tener un miembro user: por defecto."
  }
}

# Escenario "Persona autorizada".
run "dev_studio_user" {
  command = plan

  variables {
    project_id      = "turnix-dev-example"
    db_studio_users = ["ana.perez@example.com"]
  }

  assert {
    condition     = module.database.iam_users["ana.perez@example.com"] == "CLOUD_IAM_USER"
    error_message = "ana.perez@example.com debe tener un usuario CLOUD_IAM_USER en turnix-dev-db."
  }

  assert {
    condition = toset([
      for m in google_project_iam_member.db_studio : m.role if m.member == "user:ana.perez@example.com"
      ]) == toset([
      "roles/cloudsql.studioUser",
      "roles/cloudsql.instanceUser",
    ]) && length(google_project_iam_member.db_studio) == 2
    error_message = "ana.perez@example.com debe recibir exactamente roles/cloudsql.studioUser y roles/cloudsql.instanceUser."
  }

  assert {
    condition     = alltrue([for m in google_project_iam_member.db_studio : m.project == "turnix-dev-example"])
    error_message = "Los roles de las personas deben concederse en el proyecto de dev."
  }
}

# Escenarios "Variables de BD en el servicio" y "Salida a la VPC": se comprueba la
# configuración que dev pasa a module.back y module.back_admin; su reflejo en el
# servicio y en el job planificados se comprueba en tests/import_test.sh.
run "dev_back_database_settings" {
  command = plan

  variables {
    project_id = "turnix-dev-example"
  }

  assert {
    condition = local.back_env == {
      CORS_ALLOWED_ORIGINS        = "https://turnix-dev-web.web.app,https://turnix-dev-web.firebaseapp.com"
      DB_INSTANCE_CONNECTION_NAME = "turnix-dev-example:europe-southwest1:turnix-dev-db"
      DB_NAME                     = "turnix"
      DB_USER                     = "turnix-dev-back@turnix-dev-example.iam"
    }
    error_message = "El back debe recibir CORS_ALLOWED_ORIGINS y DB_INSTANCE_CONNECTION_NAME, DB_NAME y DB_USER, y ninguna otra variable (ni DB_PASSWORD)."
  }

  assert {
    condition = local.back_vpc_egress == {
      network    = "turnix-dev-vpc"
      subnetwork = "turnix-dev-run"
      egress     = "PRIVATE_RANGES_ONLY"
    }
    error_message = "El back debe salir a la VPC turnix-dev-vpc por la subred turnix-dev-run con PRIVATE_RANGES_ONLY."
  }

  assert {
    condition     = module.network.network_name == "turnix-dev-vpc" && module.network.subnetwork_name == "turnix-dev-run"
    error_message = "dev debe crear la VPC turnix-dev-vpc y la subred turnix-dev-run."
  }

  assert {
    condition = (
      output.db_instance_connection_name == "turnix-dev-example:europe-southwest1:turnix-dev-db" &&
      output.db_name == "turnix" &&
      output.db_user == "turnix-dev-back@turnix-dev-example.iam"
    )
    error_message = "Las salidas db_* deben exponer la configuración de BD del back (sin credenciales)."
  }
}

# Escenario "Job planificado con la identidad y la red del back" (su SA, red y
# variables en el plan se comprueban en tests/import_test.sh).
run "dev_back_admin_job" {
  command = plan

  variables {
    project_id = "turnix-dev-example"
  }

  assert {
    condition     = module.back_admin.job_name == "turnix-dev-back-admin" && output.back_admin_job_name == "turnix-dev-back-admin"
    error_message = "dev debe crear el job turnix-dev-back-admin y exponer su nombre."
  }
}

# Escenario "Dominios de dev".
run "dev_identity_domains" {
  command = plan

  variables {
    project_id = "turnix-dev-example"
  }

  assert {
    condition     = toset(module.identity.authorized_domains) == toset(["turnix-dev-web.web.app", "turnix-dev-web.firebaseapp.com", "localhost"]) && length(module.identity.authorized_domains) == 3
    error_message = "Los dominios autorizados de dev deben ser exactamente turnix-dev-web.web.app, turnix-dev-web.firebaseapp.com y localhost."
  }
}

run "studio_user_must_be_an_email" {
  command = plan

  variables {
    project_id      = "turnix-dev-example"
    db_studio_users = ["ana.perez"]
  }

  expect_failures = [var.db_studio_users]
}

# Spec identity-platform, requisito "App web de Firebase del entorno" (design D11
# de front-auth): dev registra la app web de Firebase del front y expone su
# configuración pública para las variables FIREBASE_* del entorno dev de GitHub.
# El authDomain se lee en el apply (la configuración depende de la app por crear):
# la existencia de la salida firebase_auth_domain y los atributos de la app web
# se comprueban en la salida -verbose del plan con tests/import_test.sh.
run "dev_firebase_web_app" {
  command = plan

  variables {
    project_id = "turnix-dev-example"
  }

  assert {
    condition     = module.hosting.web_app_id == "1:123456789:web:abcdef0123456789"
    error_message = "dev debe planificar la app web de Firebase del módulo hosting."
  }

  assert {
    condition     = issensitive(output.firebase_api_key)
    error_message = "dev debe exponer la salida firebase_api_key marcada como sensitive."
  }
}
