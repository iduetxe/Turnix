# Configuración única de tflint para todo arch/.
# Con --recursive, tflint busca la configuración en cada directorio: para que se
# cargue el ruleset google hay que pasar esta ruta absoluta desde arch/:
#   tflint --init
#   tflint --recursive --config "$(pwd)/.tflint.hcl"
config {
  call_module_type = "local"
}

plugin "terraform" {
  enabled = true
  preset  = "recommended"
}

plugin "google" {
  enabled = true
  version = "0.41.0"
  source  = "github.com/terraform-linters/tflint-ruleset-google"
}
