# Módulo `network`

Red privada del entorno (spec `database-infrastructure`, requisito *Red privada del entorno*; design D2 del cambio `auth-database-infra` y [ADR 0003](../../../docs/adr/0003-acceso-privado-base-de-datos.md)). Da a Cloud Run una subred para salir a la VPC con **Direct VPC egress** (sin conector de VPC) y a Cloud SQL un rango de **acceso privado a servicios** (private service access) para su IP privada. No contiene valores de entorno: todo llega por variables desde `envs/<entorno>`.

## Recursos

| Recurso | Detalle |
|---|---|
| `google_compute_network.this` | VPC `turnix-<entorno>-vpc` con `auto_create_subnetworks = false`. |
| `google_compute_subnetwork.run` | Subred `turnix-<entorno>-run` en la región del entorno, rango `run_subnet_cidr`, `private_ip_google_access = true`. La usan el back y el job de administración (`vpc_egress` de [`run-service`](../run-service/) y [`run-job`](../run-job/)). |
| `google_compute_global_address.private_service` | Rango reservado `turnix-<entorno>-psa` (`purpose = "VPC_PEERING"`, `address_type = "INTERNAL"`) a partir de `private_service_cidr`, con etiquetas `app=turnix`, `env`, `component=network`, `managed-by=terraform`. |
| `google_service_networking_connection.private_service` | Peering con `servicenetworking.googleapis.com` sobre ese rango. |

Omisiones de checkov justificadas en línea: `CKV2_GCP_18` en la VPC (sin reglas de firewall: nada recibe tráfico entrante y las reglas implícitas lo deniegan) y `CKV_GCP_26` en la subred (VPC Flow Logs: coste de Logging fuera de `docs/architecture.md`; las conexiones a la BD ya se registran en Cloud SQL).

Las APIs `compute.googleapis.com` y `servicenetworking.googleapis.com` se habilitan en [`arch/bootstrap/`](../../bootstrap/), no en el módulo.

## Entradas

| Nombre | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `project_id` | `string` | — (obligatoria) | ID del proyecto GCP existente. |
| `region` | `string` | — (obligatoria) | Región de la subred; solo regiones de países de la UE. |
| `environment` | `string` | — (obligatoria) | `dev` o `prod`. |
| `run_subnet_cidr` | `string` | — (obligatoria) | CIDR de la subred de salida de Cloud Run (en dev, `10.10.0.0/26`). |
| `private_service_cidr` | `string` | — (obligatoria) | CIDR reservado para el acceso privado a servicios (en dev, `10.20.0.0/20`). No debe solaparse con la subred. |

## Salidas

| Nombre | Descripción |
|---|---|
| `network_id` | Id de la VPC (`private_network` de Cloud SQL). Depende de la conexión de service networking, así que quien lo usa espera al peering. |
| `network_name` | Nombre de la VPC (`turnix-<entorno>-vpc`), para `vpc_egress.network`. |
| `subnetwork_id` | Id de la subred de salida. |
| `subnetwork_name` | Nombre de la subred (`turnix-<entorno>-run`), para `vpc_egress.subnetwork`. |
| `private_service_connection` | Id de la conexión de service networking; la instancia de Cloud SQL debe depender de él. |

## Ejemplo de uso

```hcl
module "network" {
  source = "../../modules/network"

  project_id           = "turnix-dev-example"
  region               = "europe-southwest1"
  environment          = "dev"
  run_subnet_cidr      = "10.10.0.0/26"
  private_service_cidr = "10.20.0.0/20"
}
```

## Tests

```bash
terraform -chdir=arch/modules/network init -backend=false
terraform -chdir=arch/modules/network validate
terraform -chdir=arch/modules/network test   # mock_provider, command = plan, sin credenciales
```

- `tests/network.tftest.hcl`: escenario *Red de dev planificada* (VPC sin subredes automáticas, subred con `private_ip_google_access`, dirección `VPC_PEERING` y conexión de service networking), rangos por variable, etiquetas, salidas, región fuera de la UE rechazada y validación de entradas.
