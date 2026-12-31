locals {
  name = "turnix-${var.environment}-${var.component}"

  labels = {
    app        = "turnix"
    env        = var.environment
    component  = var.component
    managed-by = "terraform"
  }
}

# Una service account por componente (arch/AGENTS.md). Los roles que necesite el
# componente se conceden fuera del módulo, con mínimo privilegio.
resource "google_service_account" "this" {
  project      = var.project_id
  account_id   = local.name
  display_name = local.name
  description  = "Identidad del servicio Cloud Run ${local.name}."
}

resource "google_cloud_run_v2_service" "this" {
  project             = var.project_id
  location            = var.region
  name                = local.name
  ingress             = var.ingress
  deletion_protection = var.deletion_protection
  labels              = local.labels

  template {
    service_account = google_service_account.this.email
    labels          = local.labels

    scaling {
      min_instance_count = 0
      max_instance_count = var.max_instance_count
    }

    # Salida a la VPC con Direct VPC egress, sin conector (design D2 y D7 de
    # auth-database-infra). Sin vpc_egress no hay bloque y el plan no cambia.
    dynamic "vpc_access" {
      for_each = var.vpc_egress == null ? [] : [var.vpc_egress]
      content {
        egress = vpc_access.value.egress

        network_interfaces {
          network    = vpc_access.value.network
          subnetwork = vpc_access.value.subnetwork
        }
      }
    }

    containers {
      image = var.image

      dynamic "env" {
        for_each = var.env
        content {
          name  = env.key
          value = env.value
        }
      }

      dynamic "liveness_probe" {
        for_each = var.liveness_path == null ? [] : [var.liveness_path]
        content {
          http_get {
            path = liveness_probe.value
          }
        }
      }
    }
  }

  # Las publicaciones las hace gcloud (back/scripts/deploy-back.sh): Terraform no
  # revierte la imagen ni los campos de cliente que gcloud añade (design D8).
  lifecycle {
    ignore_changes = [
      template[0].containers[0].image,
      client,
      client_version,
    ]
  }
}

# Invocación sin autenticación de plataforma, solo si se pide (public = true).
resource "google_cloud_run_v2_service_iam_member" "public" {
  #checkov:skip=CKV_GCP_102:Solo se crea con public = true (por defecto false). Lo usa el back, que es público por diseño porque lo llama el front desde el navegador; la autenticación (ID token de Firebase) la hace la aplicación (arch/AGENTS.md, design D8 de back-skeleton). El solver nunca lo activa.
  count = var.public ? 1 : 0

  project  = google_cloud_run_v2_service.this.project
  location = google_cloud_run_v2_service.this.location
  name     = google_cloud_run_v2_service.this.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}
