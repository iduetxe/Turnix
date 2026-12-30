# **Product Requirements Document (PRD): Turnix** 

|**Versión**|1.6 (MVP Generalizado — Equidad por Día Individual, Cuotas<br>Mensuales por Día y Superadministrador de Plataforma)|
|---|---|
|**Estado**|Validado con feedback de cliente para inicio de desarrollo|
|**Fecha**|Diciembre de 2026|
|**Objetivo**|Definir los requisitos funcionales, técnicos y de negocio para<br>desarrollar**Turnix**, una aplicación web de generación automática y<br>gestión de cuadrantes de guardias y turnos ordinarios, configurable<br>para cualquier servicio o departamento con perfiles especializados.|



## **1. Resumen Ejecutivo y Problema** 

### **1.1. Contexto y Problema** 

La planificación de guardias y jornada ordinaria en servicios especializados (ámbito hospitalario, emergencias, soporte técnico crítico, etc.) suele realizarse manualmente mediante hojas de cálculo. Este proceso genera una elevada carga administrativa, errores frecuentes y fricciones internas debido a: 

- **Perfiles profesionales específicos y combinados:** No todos los integrantes del servicio pueden cubrir los mismos puestos, y un mismo trabajador puede reunir varias especialidades simultáneamente. 

- **Doble capa de cobertura diaria:** Es necesario compatibilizar la jornada ordinaria de mañana (con contratos completos y parciales) con las guardias (17h en laborables y 24h en fines de semana/festivos), que varían según la temporada del año. 

- **Incompatibilidades con actividades recurrentes:** El descanso obligatorio tras una guardia (saliente) descuenta al trabajador de la mañana siguiente e impide realizar actividades fijas programadas como consultas externas o quirófanos. 

- **Equidad real día a día y periodos vacacionales:** No tiene el mismo impacto hacer 

guardia un sábado que un domingo, ni un viernes que un miércoles. Además, es imposible cuadrar un reparto exacto en un único mes; la equidad requiere un cómputo anual evaluado por cada día de la semana de forma individual, con ajuste progresivo mes a mes y capacidad para planificar bloques de 3 a 4 meses de golpe en verano o Navidad. 

### **1.2. La Solución: Turnix** 

**Turnix** es una aplicación web configurable que permite a cualquier servicio modelar sus propios **perfiles** , **secciones de mañana** , **regímenes de guardia por temporada** y **cuotas mínimas obligatorias** sin escribir código a medida. Un motor de optimización por restricciones genera cuadrantes válidos en segundos (mensuales o por bloques de varios meses), respetando las normas innegociables y equilibrando progresivamente el reparto anual de cada día de la semana. 

## **2. Modelo Conceptual del Servicio (Arquitectura Configurable)** 

Para que Turnix sea aplicable a cualquier servicio (Pediatría, Cirugía, UCI, Urgencias, etc.), la configuración se desacopla en seis entidades principales: 

### **2.1. Entidades Principales** 

1. **Servicio (Espacio de trabajo / Tenant):** Unidad organizativa independiente con su propia plantilla, calendario, reglas de cobertura, temporadas y bloques de festivos. 

2. **Perfiles de Trabajo (Relación N:M con Trabajadores):** Categorías o competencias profesionales definidas por el administrador (por ejemplo: _Pediatra_ , _Neonatólogo_ , _Planta_ , _Urgencias_ ). **Un mismo trabajador puede tener asignados varios perfiles a la vez** (por ejemplo, _Pediatra_ y _Neonatólogo_ ), habilitándole para cubrir cualquier puesto compatible con alguno de sus perfiles. 

3. **Contratos, Dedicación Ordinaria y Cuotas Individuales:** Cada trabajador tiene definida su jornada laboral ordinaria de mañana de forma independiente a sus guardias, además de posibles obligaciones mensuales específicas: 

   - _Jornada completa:_ Trabaja los 5 días laborables por la mañana (08:00–15:00). 

   - _Jornada parcial:_ Trabaja un número reducido de mañanas por semana (por ejemplo, 3 días/semana) además de sus guardias independientes. 

   - _Modalidad "Solo guardias":_ Cuota fija mensual específica (por ejemplo, 6 guardias y 4 turnos de mañana al mes). 

   - _Cuotas mínimas mensuales por día de la semana (opcional y abierta a cualquier_ 

_trabajador):_ Permite configurar obligaciones concretas por trabajador, como tener que realizar al menos 1 viernes, 1 sábado y 1 domingo al mes. 

4. **Cobertura de Mañanas (Trabajo Ordinario):** Cada sección o puesto de mañana del servicio define una **dotación mínima diaria** y, si aplica, **cuotas mínimas por perfil** que deben cumplirse durante la jornada normal (08:00–15:00) en días laborables. 

5. **Tipos de Turno de Guardia y Regímenes de Día (Temporadas):** En lugar de dotaciones rígidas todo el año, el administrador define temporadas (por ejemplo, _Actividad Normal_ y _Baja Actividad_ en verano/Navidad) y configura qué turnos existen en cada tipo de día: 

      - **Guardia Laborable (ej. 17h, de 15:00 a 08:00):** Dotación mínima global y cuotas mínimas por perfil. Genera saliente y computa en el contador anual de su día de la semana (L–V). 

      - **Guardia de Fin de Semana / Festivo (ej. 24h):** Dotación mínima global y cuotas mínimas por perfil (puede variar entre actividad normal y baja actividad). Genera saliente y computa en el contador anual de su día correspondiente (Sábado, Domingo o Festivo). 

   - **Turno de Apoyo / Refuerzo de Mañana (ej. 08:00–15:00 en fines de semana de baja actividad):** Personal adicional de apoyo durante la mañana. **No genera saliente** al día siguiente y **no computa** en los contadores de equidad de guardias. 

   - _Nota de diseño: No existen cuotas ideales ni niveles intermedios; toda cuota configurada actúa estrictamente como un mínimo obligatorio._ 

6. **Actividades Fijas / Bloqueantes:** Tareas recurrentes asignadas a trabajadores 

concretos (como consultas externas o quirófanos) que impiden realizar guardia el día inmediatamente anterior. 

### **2.2. Ejemplo de Aplicación Real (Caso de Cliente)** 

A continuación se muestra cómo se modela un servicio real utilizando las dos capas configurables de Turnix: 

|**Tipo de Día /**|**Turno y**|**Dotación**|**Saliente**|**Computa**|
|---|---|---|---|---|
|**Temporada**|**Horario**|**Mínima**||**Equidad (L–D**<br>**/ Fest.)**|
|**Laborable**|Mañana<br>ordinaria<br>(08:00–15:00)|Mínimo<br>configurado<br>por cada<br>sección del<br>servicio|No|No|



|**Tipo de Día /**<br>**Temporada**|**Turno y**<br>**Horario**|**Dotación**<br>**Mínima**|**Saliente**|**Computa**<br>**Equidad (L–D**<br>**/ Fest.)**|
|---|---|---|---|---|
|**Laborable**|Guardia 17h<br>(15:00–08:00)|2 personas<br>(cubriendo<br>cuotas<br>mínimas de<br>perfiles)|**Sí**|**Sí**(en su día<br>L–V)|
|**Finde /**<br>**Festivo**<br>**(Normal)**|Guardia 24h|3 personas<br>(cubriendo<br>cuotas<br>mínimas de<br>perfiles)|**Sí**|**Sí**(en S, D o<br>Festivo)|
|**Finde /**<br>**Festivo (Baja**<br>**actividad)**|Guardia 24h|2 personas<br>(cubriendo<br>cuotas<br>mínimas de<br>perfiles)|**Sí**|**Sí**(en S, D o<br>Festivo)|
|**Finde /**<br>**Festivo (Baja**<br>**actividad)**|Apoyo de<br>mañana<br>(08:00–15:00)|1 persona de<br>apoyo|No|No|



## **3. Roles de Usuario y Permisos** 

|**Rol**|**Descripción**|**Acciones Principales**|
|---|---|---|
|**Superadministrador**<br>**(Plataforma)**|Responsable de la plataforma Turnix. No pertenece a ningún servicio concreto.|Crear nuevos servicios (tenants); crear el administrador de cada servicio; cambiar entre servicios para operar en cualquiera de ellos. Dentro del servicio en el que esté operando tiene los mismos permisos que su administrador (incluido dar de alta nuevos trabajadores).|
|**Administrador del**<br>**Servicio**|Jefe de servicio, coordinador o persona encargada de elaborar los cuadrantes.|Configurar perfiles, secciones de mañana, regímenes de guardia y temporadas; gestionar plantilla (incluido dar de alta nuevos trabajadores), contratos y cuotas mínimas por día; abrir periodos de planificación (1 a 4 meses); ejecutar el generador, ajustar manualmente y publicar el cuadrante.|
|**Trabajador**<br>**(Especialista)**|Miembro de la plantilla adscrito al servicio.|Consultar el cuadrante publicado y su balance anual acumulado (desglosado de lunes a domingo y festivos), revisar sus actividades fijas, elegir bloque de festivos, enviar peticiones y vacaciones para el periodo abierto y exportar sus turnos a su calendario personal.|

**Reglas de alta y acceso:**

- **Alta de servicios:** solo el superadministrador puede crear un servicio nuevo y su administrador.
- **Alta de trabajadores:** la realizan el administrador del servicio o el superadministrador. No existe el autorregistro: nadie accede a un servicio sin haber sido dado de alta en él.
- **Cambio de servicio:** el superadministrador elige en cada momento el servicio en el que opera y solo ve y modifica los datos de ese servicio, con los mismos permisos que su administrador. El cambio de servicio nunca mezcla datos de servicios distintos en una misma vista u operación.
- El administrador y el trabajador solo tienen acceso al servicio al que pertenecen.



## **4. Reglas de Negocio (Motor de Optimización)** 

El motor de cálculo de Turnix distingue estrictamente entre **restricciones duras** (innegociables) y **restricciones blandas** (optimizables por pesos y saldo acumulado anual). 

### **4.1. Restricciones Duras (Innegociables)** 

1. **Cobertura mínima de mañanas (trabajo ordinario):** Todos los días laborables debe quedar cubierto el cupo mínimo de personal disponible en cada sección del servicio durante la jornada de mañana (descontando salientes, vacaciones y libranzas de contratos parciales). 

2. **Cobertura mínima de guardias y apoyos según temporada:** Todos los días deben cumplirse la dotación mínima total y las cuotas mínimas por perfil correspondientes al régimen de día vigente (laborable, fin de semana/festivo normal o fin de semana/festivo de baja actividad con apoyo de mañana). 

3. **Compatibilidad multiperfil y unicidad:** Un trabajador solo puede ser asignado a un puesto o guardia si **al menos uno** de sus perfiles está habilitado para dicho puesto. Un trabajador no puede cubrir dos turnos incompatibles en la misma franja. 

4. **Saliente de guardia:** Si un trabajador realiza una guardia que genera saliente (17h o 24h) el día _D_ , queda bloqueado automáticamente para cualquier turno de mañana, actividad fija o guardia el día _D+1_ . _Los turnos de apoyo de mañana (08:00–15:00) en fines de semana de baja actividad NO generan saliente._ 

5. **Protección de actividades fijas (recurrencia flexible):** Si un trabajador tiene una actividad fija asignada el día _D_ (por ejemplo, consulta), **no puede realizar una guardia** 

**con saliente el día** **_D-1_** . Debe soportar patrones de recurrencia semanal (ej. todos los jueves tarde y viernes mañana) y mensual relativa (ej. el segundo jueves de cada mes). 

6. **Cuotas por tipo de contrato y mínimos mensuales por día:** Se deben respetar estrictamente las jornadas parciales (ej. 3 días/semana), las cuotas fijas de los perfiles "Solo guardias" (ej. 6 guardias y 4 mañanas al mes) y cualquier **cuota mínima mensual por día concreto de la semana** asignada a un trabajador (por ejemplo, obligación de hacer al menos 1 viernes, 1 sábado y 1 domingo al mes). 

### **4.2. Restricciones Blandas (Optimizables por peso y saldo anual)** 

1. **Equidad por cómputo anual evaluado por día individual (L–D y Festivos):** Los días no se agrupan en bloques genéricos de "entre semana" o "fin de semana". El motor lleva contadores anuales independientes para **cada uno de los 7 días de la semana (Lunes, Martes, Miércoles, Jueves, Viernes, Sábado y Domingo) más los Festivos** , además del total acumulado. Al generar un periodo, ajusta progresivamente el reparto para que el acumulado ( _histórico anual + periodo actual_ ) sea lo más equitativo posible día a día entre trabajadores con contratos equivalentes. _Los turnos de apoyo de mañana en fines de semana de baja actividad quedan excluidos de estos contadores._ 

2. **Agrupación de turnos en contratos especiales:** Priorizar que los turnos de mañana de los trabajadores de "Solo guardias" coincidan con los mismos días en los que realizan guardia. 

3. **Franjas de disponibilidad reducida:** Permitir marcar días o franjas como "evitar salvo necesidad estricta o petición propia". 

4. **Peticiones del periodo:** Respetar al máximo los días libres solicitados, vacaciones y preferencias puntuales enviadas por cada trabajador. 

### **4.3. Bloques de Festivos Anuales y Temporadas de Actividad** 

- **Bloques de festivos:** El administrador define anualmente 2 o más bloques compensados (ej. Bloque A y Bloque B) con rangos de fechas exactos (Semana Santa, puentes locales/nacionales, turnos de Navidad). Cada trabajador selecciona o recibe su bloque, y el motor importa automáticamente estas restricciones. 

- **Temporadas de actividad:** El administrador marca en el calendario anual los rangos de _Baja Actividad_ (verano, Navidad u otros periodos con menos personal y menor volumen asistencial) donde cambian automáticamente las dotaciones mínimas de mañanas y guardias. 

## **5. Alcance Funcional del MVP** 

### **5.1. Configuración del Servicio** 

- Gestión (CRUD) de **Perfiles de trabajo** . 

- Gestión (CRUD) de **Secciones de mañana** y **Regímenes de guardia/apoyo** por tipo de día y temporada (con dotaciones mínimas y cuotas mínimas obligatorias por perfil, configurando qué turnos generan saliente y cuáles computan en la equidad anual). 

- Gestión (CRUD) de **Trabajadores** (uno o varios perfiles, tipo de contrato y dedicación semanal, cuotas mensuales globales, cuotas mínimas mensuales opcionales por día de la semana y actividades fijas recurrentes). 

### **5.2. Periodos de Planificación Flexibles (1 a 4 meses), Peticiones y Festivos** 

- **Horizonte configurable:** El administrador puede crear un periodo de planificación estándar de **1 mes** o abrir bloques de **3 a 4 meses de golpe** (ej. campaña de verano o Navidad) para recoger vacaciones de forma global y asegurar la continuidad de salientes entre meses consecutivos. 

- Configuración anual de Bloques de Festivos y Temporadas de Baja Actividad. 

- Ventana de peticiones vinculada al periodo abierto (vacaciones, días no disponibles, preferencias de guardia y franjas de disponibilidad reducida). 

### **5.3. Generador Automático (Solver), Diagnóstico y Saldos Anuales** 

- Ejecución asíncrona del motor de optimización para todo el periodo seleccionado (1 a 4 meses), teniendo en cuenta los saldos acumulados del año en curso y los salientes heredados del último día del periodo anterior. 

- **Diagnóstico de conflictos:** Si no existe solución válida, indicar en lenguaje claro qué día, sección/guardia o restricción dura provoca el bloqueo. 

- **Panel de métricas de equidad (Matriz Anual por Día):** Vista comparativa por trabajador que muestra el reparto del periodo actual y el **balance anual acumulado** desglosado en: _Total, Lunes, Martes, Miércoles, Jueves, Viernes, Sábado, Domingo, Festivos_ y porcentaje de peticiones cumplidas. 

### **5.4. Editor Manual con Validación en Tiempo Real** 

- Vista de calendario por periodo (filtrable por mañanas, guardias y trabajadores) para ajustes manuales sobre el borrador. 

- Alertas visuales inmediatas si un cambio manual viola una regla dura (saliente, actividad fija, incompatibilidad de perfiles, cuota mínima mensual por día o caída por debajo de una cobertura mínima) y recálculo instantáneo de la matriz anual por día de la semana. 

### **5.5. Publicación y Exportación** 

- Publicación oficial del cuadrante (que consolida los contadores en el histórico anual). 

- Exportación del cuadrante general a **Excel/CSV** y **PDF** . 

- Exportación individual de turnos en formato **.ics** para Google Calendar y Apple Calendar. 

## **6. Requisitos No Funcionales y Arquitectura Sugerida** 

- **Motor de cálculo:** Implementado en **Python con Google OR-Tools (CP-SAT)** como microservicio o worker asíncrono con indicador de progreso, capaz de resolver modelos genéricos multiperfil y multi-mes. 

- **Rendimiento (SLA):** 

   - Generación de un cuadrante estándar de **1 mes** (15–50 trabajadores): menos de **30 segundos** . 

   - Generación de un bloque multi-mes de **3 a 4 meses** (90–120 días): menos de **2 minutos** . 

- **Usabilidad y diseño responsive:** Aplicación web accesible desde escritorio (optimizada para la gestión y edición de cuadrantes) y desde móvil (optimizada para consulta de turnos, matriz anual y envío de peticiones). 

- **Seguridad y Privacidad:** Autenticación con control de acceso basado en roles (Superadministrador / Administrador / Trabajador) y aislamiento estricto de datos entre servicios (multi-tenant). No se almacenan datos clínicos ni de pacientes. 

## **7. Fuera de Alcance (Futuras Versiones)** 

Para agilizar el lanzamiento del MVP y validar el núcleo del producto, las siguientes funcionalidades quedan excluidas de esta primera versión y se reservan como notas a futuro: 

- **Turnos extra remunerados aparte ("peonadas"):** Turnos adicionales con horario fijo configurable (por ejemplo, de 15:00 a 20:00) que se gestionan y retribuyen de forma independiente al cuadrante ordinario y de guardias. 

- Aplicaciones móviles nativas para iOS y Android. 

- Mercado o tablón interno de intercambio de guardias entre trabajadores con flujo de aprobación automatizado. 

- Integración directa con sistemas de nóminas, ERP o RRHH del centro de trabajo. 

- Notificaciones push nativas o integración automática con WhatsApp. 

## **8. Criterios de Éxito del MVP** 

- **Flexibilidad:** Capacidad de modelar un servicio real completo (mañanas ordinarias, contratos parciales, trabajadores multiperfil, cuotas mínimas por día, temporadas de baja actividad y bloques de 1 a 4 meses) sin escribir código a medida. 

- **Cero errores de reglas duras:** El 100% de los cuadrantes generados respetan estrictamente las cuotas mínimas de mañanas y guardias, las cuotas mensuales por día de la semana, la compatibilidad de perfiles, los salientes y las actividades fijas. 

- **Facilidad de uso para perfiles no técnicos:** Un administrador sin conocimientos técnicos (por ejemplo, un coordinador o jefe de servicio) es capaz de configurar su servicio, recopilar peticiones y generar el cuadrante de forma autónoma, intuitiva y sin necesidad de soporte técnico. 

