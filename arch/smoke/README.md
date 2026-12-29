# smoke

Página estática de prueba para validar de punta a punta el despliegue en Firebase Hosting (spec `web-hosting`). **No es el `front`**: se sustituirá cuando el `front` tenga su propio despliegue.

## Contenido

| Fichero | Descripción |
|---|---|
| `public/index.html` | HTML estático con el texto `Turnix` y el entorno `dev`. Sin datos personales, scripts externos ni secretos. |
| `deploy.sh` | Publica `public/` en el site indicado con la Firebase CLI. |
| `tests/deploy_test.sh` | Pruebas del script con una CLI `firebase` falsa (nunca despliega). |

## Publicar

Requisitos: infraestructura de `arch/envs/dev` aplicada, Firebase CLI instalada (`npm install -g firebase-tools`) y sesión iniciada (`firebase login` o ADC).

```bash
arch/smoke/deploy.sh <project_id> <site_id>
# p. ej.: arch/smoke/deploy.sh turnix-dev-example "$(terraform -chdir=arch/envs/dev output -raw site_id)"
```

El script valida los argumentos, comprueba que existe la CLI, genera `arch/smoke/firebase.json` con el `site` indicado (ignorado por git; no hay `.firebaserc` versionado) y ejecuta `firebase deploy --only hosting --project <project_id> --non-interactive`. El contenido queda fuera del estado de Terraform (design D3).

Comprobación:

```bash
curl -sf https://<site_id>.web.app | grep Turnix
```

## Tests

```bash
bash arch/smoke/tests/deploy_test.sh
shellcheck arch/smoke/deploy.sh arch/smoke/tests/deploy_test.sh
```
