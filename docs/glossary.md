# Glosario de dominio

Nombres de dominio en español, su equivalente en código (inglés) y una breve descripción. Los cinco componentes (`docs`, `back`, `solver`, `front`, `arch`) usan estos nombres para hablar igual.

Es la única fuente del glosario (el [`AGENTS.md` raíz](../AGENTS.md#6-idioma-y-nomenclatura) solo lo referencia). Si aparece un concepto nuevo, se añade aquí dentro del mismo cambio, con la definición confirmada por el humano. La definición funcional completa de cada concepto está en el [PRD](PRD.md).

| Dominio (ES) | Código (EN) | Descripción |
|---|---|---|
| Servicio (tenant) | `Service` | Unidad organizativa independiente (p. ej. un servicio hospitalario) con su propia plantilla, calendario, reglas de cobertura, temporadas y bloques de festivos. Sus datos están aislados del resto de servicios. |
| Perfil de trabajo | `Profile` | Categoría o competencia profesional definida por el administrador (p. ej. *Pediatra*, *Neonatólogo*). Un trabajador puede tener varios perfiles y cubrir cualquier puesto compatible con alguno de ellos. |
| Trabajador | `Worker` | Miembro de la plantilla adscrito a un servicio. Consulta el cuadrante publicado y su balance anual, y envía peticiones. |
| Usuario | `User` | Persona con cuenta para entrar en Turnix, identificada por Firebase Auth. Puede ser Superadministrador y pertenecer a uno o varios Servicios con un rol (administrador o trabajador). No es lo mismo que Trabajador: un trabajador de la plantilla puede no tener cuenta. |
| Superadministrador | `SuperAdmin` | Responsable de la plataforma; no pertenece a ningún servicio. Crea servicios y sus administradores y, en el servicio activo que elija, tiene los mismos permisos que su administrador. |
| Pertenencia | `ServiceMembership` | Vínculo entre un Usuario y un Servicio con un rol (administrador o trabajador). Da acceso a ese Servicio; un Usuario puede tener varias. |
| Rol en el Servicio | `ServiceRole` | Rol de una Pertenencia: administrador (`admin`) o trabajador (`worker`). El rol `admin` incluye los permisos de trabajador. No es lo mismo que Trabajador (`Worker`), que es un miembro de la plantilla. |
| Contrato / dedicación | `Contract` | Jornada ordinaria de mañana y obligaciones del trabajador: jornada completa, parcial (p. ej. 3 días/semana) o "solo guardias" con cuota mensual fija, más cuotas mínimas opcionales por día de la semana. |
| Sección de mañana | `MorningSection` | Sección o puesto del trabajo ordinario de mañana (08:00–15:00, días laborables) con una dotación mínima diaria y, si aplica, cuotas mínimas por perfil. |
| Turno de guardia | `OnCallShift` | Turno fuera de la jornada ordinaria (p. ej. 17 h en laborable, 24 h en fin de semana o festivo). Genera saliente y computa en la equidad anual de su día. |
| Turno de apoyo de mañana | `SupportShift` | Refuerzo de mañana (p. ej. 08:00–15:00 en fines de semana de baja actividad). No genera saliente y no computa en la equidad anual. |
| Régimen de día | `DayRegime` | Configuración de los turnos que existen en un tipo de día (laborable, fin de semana o festivo) dentro de una temporada, con sus dotaciones y cuotas mínimas. |
| Temporada (normal / baja actividad) | `Season` | Rango del calendario anual (p. ej. *Actividad normal*, *Baja actividad* en verano o Navidad) que determina qué regímenes de día y dotaciones se aplican. |
| Saliente | `PostShiftRest` | Descanso obligatorio tras una guardia que lo genera: si la guardia es el día *D*, el trabajador queda bloqueado para mañanas, actividades fijas y guardias el día *D+1*. |
| Actividad fija | `FixedActivity` | Tarea recurrente asignada a un trabajador (p. ej. consulta o quirófano) que impide hacer guardia con saliente el día anterior. Admite recurrencia semanal y mensual relativa. |
| Bloque de festivos | `HolidayBlock` | Conjunto de fechas festivas compensadas (p. ej. Bloque A y Bloque B) que el administrador define cada año y que cada trabajador elige o recibe. |
| Periodo de planificación | `PlanningPeriod` | Horizonte que se planifica de una vez: 1 mes o bloques de 3 a 4 meses. Abre la ventana de peticiones y es la unidad que resuelve el motor. |
| Petición | `Request` | Solicitud de un trabajador para el periodo abierto: vacaciones, días no disponibles, preferencias de guardia o franjas de disponibilidad reducida. |
| Cuadrante | `Roster` | Asignación de turnos de un periodo a los trabajadores. Se genera como borrador, se puede ajustar manualmente y se publica. |
| Saldo / contador anual | `AnnualBalance` | Acumulado anual de guardias de cada trabajador por día de la semana (lunes a domingo) y festivos, más el total. Base de la equidad; se consolida al publicar un cuadrante. |
