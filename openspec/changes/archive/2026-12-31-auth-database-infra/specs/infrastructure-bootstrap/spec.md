# Spec Delta

## MODIFIED Requirements

### Requirement: APIs base habilitadas
El bootstrap SHALL habilitar en el proyecto las APIs necesarias para gestionar el estado, Firebase Hosting, Firebase Auth / Identity Platform y Cloud SQL con red privada, y no SHALL deshabilitarlas al destruir el bootstrap.

#### Scenario: APIs de dev
- **WHEN** se genera el plan del bootstrap de `dev`
- **THEN** el plan habilita al menos `storage.googleapis.com`, `serviceusage.googleapis.com`, `cloudresourcemanager.googleapis.com`, `firebase.googleapis.com` y `firebasehosting.googleapis.com`, todas con `disable_on_destroy = false`

#### Scenario: APIs de autenticación y base de datos
- **WHEN** se genera el plan del bootstrap de `dev`
- **THEN** el plan habilita además `identitytoolkit.googleapis.com`, `sqladmin.googleapis.com`, `servicenetworking.googleapis.com` y `compute.googleapis.com`, todas con `disable_on_destroy = false`
