# Spec Delta

## MODIFIED Requirements

### Requirement: Configuración del entorno fuera del código
Los identificadores del entorno de despliegue (proyecto, site, proveedor de identidad, service account, URL del API del back y configuración web de Firebase Auth) SHALL leerse de variables del entorno `dev` de GitHub y MUST NOT estar codificados en los workflows.

#### Scenario: Variable ausente
- **GIVEN** el entorno `dev` de GitHub sin la variable del proyecto
- **WHEN** se ejecuta el job de despliegue
- **THEN** el job termina en fallo antes de autenticarse indicando la variable que falta

#### Scenario: URL del API ausente
- **GIVEN** el entorno `dev` de GitHub sin la variable `BACK_API_URL`
- **WHEN** se ejecuta el job de despliegue del front
- **THEN** el job termina en fallo antes de autenticarse indicando `BACK_API_URL`

#### Scenario: URL del API pasada al build
- **GIVEN** el entorno `dev` de GitHub con `BACK_API_URL=https://turnix-dev-back-abc123-no.a.run.app`
- **WHEN** se ejecuta el paso de publicación del front
- **THEN** `front/scripts/deploy.sh` se ejecuta con `VITE_API_BASE_URL` igual a ese valor

#### Scenario: Configuración de Firebase ausente
- **GIVEN** el entorno `dev` de GitHub sin la variable `FIREBASE_API_KEY` o sin `FIREBASE_AUTH_DOMAIN`
- **WHEN** se ejecuta el job de despliegue del front
- **THEN** el job termina en fallo antes de autenticarse indicando la variable que falta

#### Scenario: Configuración de Firebase pasada al build
- **GIVEN** el entorno `dev` de GitHub con `GCP_PROJECT_ID=turnix-dev-example`, `FIREBASE_API_KEY=AIzaEjemploFicticio` y `FIREBASE_AUTH_DOMAIN=turnix-dev-example.firebaseapp.com`
- **WHEN** se ejecuta el paso de publicación del front
- **THEN** `front/scripts/deploy.sh` se ejecuta con `VITE_FIREBASE_API_KEY=AIzaEjemploFicticio`, `VITE_FIREBASE_AUTH_DOMAIN=turnix-dev-example.firebaseapp.com` y `VITE_FIREBASE_PROJECT_ID=turnix-dev-example`
