# Spec api-deployment, requisito "Conexión del back a la base de datos" (design D2 y
# D7 de auth-database-infra): salida opcional a la VPC con Direct VPC egress.
mock_provider "google" {}

variables {
  project_id  = "turnix-dev-example"
  region      = "europe-southwest1"
  environment = "dev"
  component   = "back"
}

# Escenario "Módulo sin red por defecto".
run "no_vpc_access_by_default" {
  command = plan

  assert {
    condition     = length(google_cloud_run_v2_service.this.template[0].vpc_access) == 0
    error_message = "Sin vpc_egress el servicio no debe tener bloque vpc_access."
  }
}

run "vpc_egress_sets_direct_vpc_access" {
  command = plan

  variables {
    vpc_egress = {
      network    = "turnix-dev-vpc"
      subnetwork = "turnix-dev-run"
      egress     = "PRIVATE_RANGES_ONLY"
    }
  }

  assert {
    condition     = length(google_cloud_run_v2_service.this.template[0].vpc_access) == 1
    error_message = "Con vpc_egress el servicio debe tener un bloque vpc_access."
  }

  assert {
    condition = (
      google_cloud_run_v2_service.this.template[0].vpc_access[0].network_interfaces[0].network == "turnix-dev-vpc" &&
      google_cloud_run_v2_service.this.template[0].vpc_access[0].network_interfaces[0].subnetwork == "turnix-dev-run"
    )
    error_message = "vpc_access debe usar la red y la subred de vpc_egress (Direct VPC egress)."
  }

  assert {
    condition     = google_cloud_run_v2_service.this.template[0].vpc_access[0].egress == "PRIVATE_RANGES_ONLY"
    error_message = "vpc_access debe usar el egress de vpc_egress (PRIVATE_RANGES_ONLY)."
  }

  assert {
    condition     = google_cloud_run_v2_service.this.template[0].vpc_access[0].connector == null
    error_message = "La salida a la VPC no debe usar un conector de VPC."
  }
}

run "invalid_egress_is_rejected" {
  command = plan

  variables {
    vpc_egress = {
      network    = "turnix-dev-vpc"
      subnetwork = "turnix-dev-run"
      egress     = "SOME_TRAFFIC"
    }
  }

  expect_failures = [var.vpc_egress]
}
