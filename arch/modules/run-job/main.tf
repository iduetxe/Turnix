locals {
  name = "turnix-${var.environment}-${var.component}"

  labels = {
    app        = "turnix"
    env        = var.environment
    component  = var.component
    managed-by = "terraform"
  }
}

# Cloud Run job para comandos de administración contra la BD privada (design D8 de
# auth-database-infra). No crea service account: se ejecuta con la identidad
# recibida (la del back, que ya tiene los permisos que necesitan sus comandos). No
# declara ningún binding IAM: solo puede ejecutarlo quien tenga run.jobs.run en el
# proyecto (gcloud run jobs execute <job> --args=...).
resource "google_cloud_run_v2_job" "this" {
  project             = var.project_id
  location            = var.region
  name                = local.name
  deletion_protection = var.deletion_protection
  labels              = local.labels

  template {
    labels = local.labels

    template {
      service_account = var.service_account_email
      timeout         = var.timeout
      # Un comando de administración no se reintenta solo.
      max_retries = 0

      containers {
        image = var.image

        dynamic "env" {
          for_each = var.env
          content {
            name  = env.key
            value = env.value
          }
        }
      }

      # Salida a la VPC con Direct VPC egress, sin conector (design D2).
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
    }
  }

  # La imagen se actualiza fuera de Terraform (gcloud run jobs update --image) y el
  # operador pasa los argumentos en cada ejecución (--args): Terraform no los
  # revierte, ni los campos de cliente que añade gcloud (design D8).
  lifecycle {
    ignore_changes = [
      template[0].template[0].containers[0].image,
      template[0].template[0].containers[0].args,
      client,
      client_version,
    ]
  }
}
