locals {
  # Configuración del back compartida por el servicio y el job de administración
  # (design D3 y D8 de auth-database-infra). Todo en claro: no hay credenciales de
  # BD (autenticación IAM con la SA del back).
  back_env = {
    CORS_ALLOWED_ORIGINS        = "https://${var.site_id}.web.app,https://${var.site_id}.firebaseapp.com"
    DB_INSTANCE_CONNECTION_NAME = module.database.connection_name
    DB_NAME                     = module.database.database_name
    DB_USER                     = module.database.iam_service_account_user_names["back"]
  }

  # Direct VPC egress: solo el tráfico a IPs privadas (la instancia) va por la VPC.
  back_vpc_egress = {
    network    = module.network.network_name
    subnetwork = module.network.subnetwork_name
    egress     = "PRIVATE_RANGES_ONLY"
  }

  # Roles de proyecto de la SA del back (design D10): conexión a Cloud SQL con
  # autenticación IAM y administración de usuarios de Firebase Auth (crear cuentas y
  # enlaces de contraseña). Verificar ID tokens no necesita IAM (ADR 0002).
  back_project_roles = toset([
    "roles/cloudsql.client",
    "roles/cloudsql.instanceUser",
    "roles/firebaseauth.admin",
  ])

  # Roles de las personas que consultan la BD con Cloud SQL Studio (design D6).
  db_studio_roles = toset([
    "roles/cloudsql.studioUser",
    "roles/cloudsql.instanceUser",
  ])
}

module "hosting" {
  source = "../../modules/hosting"

  providers = {
    google-beta = google-beta
  }

  project_id = var.project_id
  site_id    = var.site_id
}

# Identidad de despliegue sin claves para GitHub Actions (spec continuous-delivery,
# design D4): solo main del repositorio autorizado obtiene credenciales.
module "ci_identity" {
  source = "../../modules/ci-identity"

  providers = {
    google = google
  }

  project_id           = var.project_id
  environment          = "dev"
  github_repository_id = var.github_repository_id
  allowed_ref          = "refs/heads/main"
}

# Repositorio de imágenes del entorno (spec api-deployment, design D8 de
# back-skeleton). Las imágenes las sube back/scripts/deploy-back.sh.
module "registry" {
  source = "../../modules/registry"

  providers = {
    google = google
  }

  project_id  = var.project_id
  region      = var.region
  environment = "dev"
}

# API del back en Cloud Run (spec api-deployment, design D8 de back-skeleton).
# Público porque lo llama el front desde el navegador; la autenticación la hace la
# aplicación. El primer apply usa la imagen hello por defecto; las versiones se
# publican con back/scripts/deploy-back.sh. Sale a la VPC (Direct VPC egress) y se
# conecta a Cloud SQL con el Cloud SQL Python Connector y autenticación IAM, sin
# contraseña (design D2 y D3 de auth-database-infra).
module "back" {
  source = "../../modules/run-service"

  providers = {
    google = google
  }

  project_id          = var.project_id
  region              = var.region
  environment         = "dev"
  component           = "back"
  public              = true
  ingress             = "INGRESS_TRAFFIC_ALL"
  liveness_path       = "/health"
  deletion_protection = false

  env        = local.back_env
  vpc_egress = local.back_vpc_egress
}

# Permisos mínimos de la SA de despliegue del back (spec continuous-delivery, design
# D3 de back-deploy-pipeline): solo roles de recurso, ninguno de proyecto. Se
# conceden aquí porque el entorno compone los módulos propietarios de cada recurso.
# Subir imágenes al repositorio del entorno.
resource "google_artifact_registry_repository_iam_member" "back_deploy_writer" {
  project    = var.project_id
  location   = var.region
  repository = module.registry.repository_id
  role       = "roles/artifactregistry.writer"
  member     = "serviceAccount:${module.ci_identity.back_deploy_service_account_email}"
}

# Publicar nuevas revisiones del servicio del back (gcloud run services update).
resource "google_cloud_run_v2_service_iam_member" "back_deploy_developer" {
  project  = var.project_id
  location = var.region
  name     = module.back.service_name
  role     = "roles/run.developer"
  member   = "serviceAccount:${module.ci_identity.back_deploy_service_account_email}"
}

# gcloud run services update despliega la revisión como la SA de ejecución del back.
resource "google_service_account_iam_member" "back_deploy_act_as" {
  service_account_id = "projects/${var.project_id}/serviceAccounts/${module.back.service_account_email}"
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${module.ci_identity.back_deploy_service_account_email}"
}

# Firebase Auth / Identity Platform (spec identity-platform, design D9 de
# auth-database-infra): email y contraseña, sin registro público y con los dominios
# del site de hosting y localhost (desarrollo local contra dev).
module "identity" {
  source = "../../modules/identity"

  providers = {
    google = google
  }

  project_id      = var.project_id
  site_id         = var.site_id
  allow_localhost = true
}

# Red privada del entorno (spec database-infrastructure, design D2 de
# auth-database-infra): VPC, subred de salida de Cloud Run y acceso privado a
# servicios para Cloud SQL.
module "network" {
  source = "../../modules/network"

  providers = {
    google = google
  }

  project_id           = var.project_id
  region               = var.region
  environment          = "dev"
  run_subnet_cidr      = var.network_run_subnet_cidr
  private_service_cidr = var.network_private_service_cidr
}

# Cloud SQL para PostgreSQL 17 solo con IP privada y autenticación IAM (spec
# database-infrastructure, design D3–D6 de auth-database-infra). Usuarios IAM: la
# SA del back y las personas de db_studio_users. deletion_protection también en dev.
module "database" {
  source = "../../modules/database"

  providers = {
    google = google
  }

  project_id          = var.project_id
  region              = var.region
  environment         = "dev"
  private_network     = module.network.network_id
  tier                = var.db_tier
  pitr_enabled        = var.db_pitr_enabled
  deletion_protection = true

  iam_service_accounts = {
    back = module.back.service_account_email
  }
  iam_users = var.db_studio_users
}

# Job de administración del back (spec database-infrastructure, design D8 de
# auth-database-infra): misma identidad, red y configuración de BD que el servicio.
# Se ejecuta con gcloud run jobs execute turnix-dev-back-admin --args=...
module "back_admin" {
  source = "../../modules/run-job"

  providers = {
    google = google
  }

  project_id            = var.project_id
  region                = var.region
  environment           = "dev"
  component             = "back-admin"
  service_account_email = module.back.service_account_email
  deletion_protection   = false
  env                   = local.back_env
  vpc_egress            = local.back_vpc_egress
}

# Roles de proyecto de la SA del back (spec api-deployment, design D10): exactamente
# estos tres. Ninguna otra SA recibe acceso a Cloud SQL.
resource "google_project_iam_member" "back" {
  for_each = local.back_project_roles

  project = var.project_id
  role    = each.value
  member  = "serviceAccount:${module.back.service_account_email}"
}

# Personas con Cloud SQL Studio (design D6): editor SQL de la consola y conexión
# con su usuario IAM. Los emails solo viven en el terraform.tfvars no versionado.
resource "google_project_iam_member" "db_studio" {
  for_each = {
    for pair in setproduct(var.db_studio_users, local.db_studio_roles) :
    "${pair[0]} ${pair[1]}" => { email = pair[0], role = pair[1] }
  }

  project = var.project_id
  role    = each.value.role
  member  = "user:${each.value.email}"
}
