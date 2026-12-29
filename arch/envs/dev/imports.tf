# Firebase ya está activo en el proyecto de dev (activado desde la consola de
# Firebase): crear google_firebase_project fallaría con "already exists". Se
# adopta el existente en el estado (design D7). Es idempotente: tras el primer
# apply el recurso ya está en el estado y el bloque no hace nada.
import {
  to = module.hosting.google_firebase_project.this
  id = "projects/${var.project_id}"
}
