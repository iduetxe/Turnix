# Spec database-infrastructure, requisito "Red privada del entorno" (design D2 de
# auth-database-infra): VPC sin subredes automáticas, subred para la salida de Cloud
# Run (Direct VPC egress) y rango de acceso privado a servicios para Cloud SQL.
mock_provider "google" {
  # id y name son computados: se fijan en plan para comprobar las referencias.
  override_during = plan

  mock_resource "google_compute_network" {
    defaults = {
      id = "projects/turnix-dev-example/global/networks/turnix-dev-vpc"
    }
  }

  mock_resource "google_compute_subnetwork" {
    defaults = {
      id = "projects/turnix-dev-example/regions/europe-southwest1/subnetworks/turnix-dev-run"
    }
  }

  mock_resource "google_service_networking_connection" {
    defaults = {
      id = "projects/turnix-dev-example/global/networks/turnix-dev-vpc:servicenetworking.googleapis.com"
    }
  }
}

variables {
  project_id           = "turnix-dev-example"
  region               = "europe-southwest1"
  environment          = "dev"
  run_subnet_cidr      = "10.10.0.0/26"
  private_service_cidr = "10.20.0.0/20"
}

run "dev_network_is_planned" {
  command = plan

  assert {
    condition     = google_compute_network.this.name == "turnix-dev-vpc" && google_compute_network.this.project == "turnix-dev-example"
    error_message = "La VPC debe llamarse turnix-<entorno>-vpc y crearse en el proyecto indicado."
  }

  assert {
    condition     = google_compute_network.this.auto_create_subnetworks == false
    error_message = "La VPC no debe crear subredes automáticas."
  }

  assert {
    condition = (
      google_compute_subnetwork.run.name == "turnix-dev-run" &&
      google_compute_subnetwork.run.region == "europe-southwest1" &&
      google_compute_subnetwork.run.project == "turnix-dev-example"
    )
    error_message = "La subred debe llamarse turnix-<entorno>-run y crearse en la región y el proyecto indicados."
  }

  assert {
    condition     = google_compute_subnetwork.run.private_ip_google_access == true
    error_message = "La subred debe tener private_ip_google_access = true."
  }

  assert {
    condition     = google_compute_subnetwork.run.ip_cidr_range == "10.10.0.0/26"
    error_message = "El rango de la subred debe tomarse de run_subnet_cidr."
  }

  assert {
    condition     = google_compute_subnetwork.run.network == "projects/turnix-dev-example/global/networks/turnix-dev-vpc"
    error_message = "La subred debe pertenecer a la VPC del módulo."
  }

  assert {
    condition = (
      google_compute_global_address.private_service.name == "turnix-dev-psa" &&
      google_compute_global_address.private_service.purpose == "VPC_PEERING" &&
      google_compute_global_address.private_service.address_type == "INTERNAL" &&
      google_compute_global_address.private_service.network == "projects/turnix-dev-example/global/networks/turnix-dev-vpc"
    )
    error_message = "Debe reservarse una dirección global interna turnix-<entorno>-psa con purpose = VPC_PEERING en la VPC."
  }

  assert {
    condition = (
      google_compute_global_address.private_service.address == "10.20.0.0" &&
      google_compute_global_address.private_service.prefix_length == 20
    )
    error_message = "El rango de acceso privado a servicios debe tomarse de private_service_cidr."
  }

  assert {
    condition = google_compute_global_address.private_service.labels == tomap({
      app        = "turnix"
      env        = "dev"
      component  = "network"
      managed-by = "terraform"
    })
    error_message = "El rango reservado debe llevar las etiquetas app, env, component=network y managed-by."
  }

  assert {
    condition = (
      google_service_networking_connection.private_service.service == "servicenetworking.googleapis.com" &&
      google_service_networking_connection.private_service.network == "projects/turnix-dev-example/global/networks/turnix-dev-vpc" &&
      google_service_networking_connection.private_service.reserved_peering_ranges == tolist(["turnix-dev-psa"])
    )
    error_message = "La conexión de service networking debe usar el rango reservado sobre la VPC."
  }

  assert {
    condition = (
      output.network_id == "projects/turnix-dev-example/global/networks/turnix-dev-vpc" &&
      output.network_name == "turnix-dev-vpc" &&
      output.subnetwork_id == "projects/turnix-dev-example/regions/europe-southwest1/subnetworks/turnix-dev-run" &&
      output.subnetwork_name == "turnix-dev-run" &&
      output.private_service_connection == "projects/turnix-dev-example/global/networks/turnix-dev-vpc:servicenetworking.googleapis.com"
    )
    error_message = "Las salidas deben exponer la VPC, la subred y la conexión de acceso privado a servicios."
  }
}

run "custom_ranges_are_used" {
  command = plan

  variables {
    run_subnet_cidr      = "10.30.0.0/26"
    private_service_cidr = "10.40.0.0/16"
  }

  assert {
    condition     = google_compute_subnetwork.run.ip_cidr_range == "10.30.0.0/26"
    error_message = "El rango de la subred debe tomarse de la variable."
  }

  assert {
    condition     = google_compute_global_address.private_service.address == "10.40.0.0" && google_compute_global_address.private_service.prefix_length == 16
    error_message = "El rango de acceso privado a servicios debe tomarse de la variable."
  }
}

run "region_outside_eu_is_rejected" {
  command = plan

  variables {
    region = "us-central1"
  }

  expect_failures = [var.region]
}

run "invalid_inputs_are_rejected" {
  command = plan

  variables {
    environment          = "staging"
    run_subnet_cidr      = "10.10.0.0"
    private_service_cidr = "not-a-cidr"
  }

  expect_failures = [var.environment, var.run_subnet_cidr, var.private_service_cidr]
}
