# Spec Delta

## ADDED Requirements

### Requirement: Usuario persistido de forma única
El back SHALL guardar cada usuario con su uid de Firebase, email, nombre, si es `SuperAdmin` y si está activo. Ni el uid ni el email normalizado MUST repetirse entre usuarios. Un usuario nuevo SHALL quedar activo y sin `is_super_admin` salvo que se indique lo contrario.

#### Scenario: Email repetido
- **GIVEN** en la BD el usuario `ana.perez@example.com`
- **WHEN** se intenta guardar otro usuario, con otro uid, con el email `ana.perez@example.com`
- **THEN** la BD lo rechaza y no se crea el segundo usuario

#### Scenario: Uid repetido
- **GIVEN** en la BD un usuario con uid `uid-ficticio-001`
- **WHEN** se intenta guardar otro usuario con el mismo uid y el email `luis.gomez@example.com`
- **THEN** la BD lo rechaza y no se crea el segundo usuario

### Requirement: Normalización del email
Todo email que entre en el back (API, comandos) o se guarde o busque en la BD SHALL normalizarse con una única regla: pasar a minúsculas y eliminar todos los caracteres de espacio en blanco, también los internos. Tras normalizar, un email sin formato válido SHALL rechazarse.

#### Scenario: Mayúsculas y espacios
- **WHEN** se normaliza `"  Ana.Perez@Example.COM "`
- **THEN** el resultado es `ana.perez@example.com`

#### Scenario: Espacios internos y tabuladores
- **WHEN** se normaliza `"ana .perez@exam\tple.com"`
- **THEN** el resultado es `ana.perez@example.com`

#### Scenario: Formato inválido
- **WHEN** se normaliza y valida `"ana.perez@"` o `"   "`
- **THEN** se rechaza como email inválido

### Requirement: Normalización del nombre
Todo nombre de persona que entre en el back o se guarde en la BD SHALL normalizarse con una única regla: eliminar los espacios en blanco de los extremos, sin alterar los internos. Un nombre vacío tras normalizar SHALL rechazarse.

#### Scenario: Espacios en los extremos
- **WHEN** se normaliza `"  Ana Pérez Ficticia  "`
- **THEN** el resultado es `Ana Pérez Ficticia`

#### Scenario: Espacios internos intactos
- **WHEN** se normaliza `"Ana  Pérez"`
- **THEN** el resultado es `Ana  Pérez`

#### Scenario: Nombre vacío
- **WHEN** se normaliza `"   "`
- **THEN** se rechaza como nombre inválido

### Requirement: Datos del superadministrador normalizados
El comando `create-superadmin` SHALL normalizar y validar email y nombre antes de cualquier efecto. Con datos inválidos SHALL terminar con código distinto de 0 sin crear nada en Firebase ni en la BD.

#### Scenario: Datos con mayúsculas y espacios
- **GIVEN** un entorno sin usuarios
- **WHEN** se ejecuta `create-superadmin --email "  Ana.Perez@Example.COM " --name "  Ana Pérez Ficticia  "`
- **THEN** el usuario queda en Firebase y en la BD con email `ana.perez@example.com` y nombre `Ana Pérez Ficticia`

#### Scenario: Email inválido
- **WHEN** se ejecuta `create-superadmin --email "ana.perez@" --name "Ana Pérez Ficticia"`
- **THEN** termina con código distinto de 0 indicando que el email no es válido
- **AND** no se crea ningún usuario en Firebase ni en la BD

#### Scenario: Nombre vacío
- **WHEN** se ejecuta `create-superadmin --email ana.perez@example.com --name "   "`
- **THEN** termina con código distinto de 0 indicando que el nombre no es válido
- **AND** no se crea ningún usuario en Firebase ni en la BD

### Requirement: Idempotencia del alta del superadministrador
Repetir `create-superadmin` con un email que ya existe, una vez normalizado, SHALL reutilizar el usuario existente en Firebase y en la BD, dejarlo con `is_super_admin = true` y terminar con código 0, sin duplicarlo ni cambiar su uid, nombre ni estado.

#### Scenario: Mismo email con otra escritura
- **GIVEN** el superadministrador `ana.perez@example.com` ya creado
- **WHEN** se ejecuta `create-superadmin --email ANA.PEREZ@example.com --name "Ana Pérez Ficticia"`
- **THEN** termina con código 0 y sigue habiendo un único usuario con ese email en Firebase y en la BD

#### Scenario: Usuario en Firebase sin fila en la BD
- **GIVEN** una cuenta de Firebase `ana.perez@example.com` con uid `uid-ficticio-001` y ninguna fila en la BD
- **WHEN** se ejecuta `create-superadmin --email ana.perez@example.com --name "Ana Pérez Ficticia"`
- **THEN** se crea la fila en la BD con uid `uid-ficticio-001` e `is_super_admin = true`, sin crear otra cuenta en Firebase

#### Scenario: Usuario existente sin rol de superadministrador
- **GIVEN** en la BD el usuario `ana.perez@example.com` activo con `is_super_admin = false`
- **WHEN** se ejecuta `create-superadmin --email ana.perez@example.com --name "Ana Pérez Ficticia"`
- **THEN** el usuario queda con `is_super_admin = true` y conserva su uid y su nombre

#### Scenario: Usuario desactivado
- **GIVEN** en la BD el usuario `ana.perez@example.com` desactivado
- **WHEN** se ejecuta `create-superadmin --email ana.perez@example.com --name "Ana Pérez Ficticia"`
- **THEN** queda con `is_super_admin = true`, sigue desactivado y la salida avisa de que el usuario está desactivado

### Requirement: Contraseñas nunca expuestas en el alta
El comando `create-superadmin` MUST NOT aceptar contraseñas como argumento ni escribirlas en su salida o en los logs. Su salida SHALL incluir el enlace para fijar la contraseña y MUST NOT incluir ID tokens ni credenciales.

#### Scenario: Salida del alta
- **WHEN** se ejecuta `create-superadmin --email ana.perez@example.com --name "Ana Pérez Ficticia"` con éxito
- **THEN** la salida contiene el enlace para fijar la contraseña
- **AND** no contiene ninguna contraseña, token ni credencial

#### Scenario: Opción de contraseña inexistente
- **WHEN** se ejecuta `create-superadmin --email ana.perez@example.com --name "Ana Pérez Ficticia" --password secreto`
- **THEN** termina con código distinto de 0 porque la opción no existe y no crea nada
