# 🛡️ Nómina Vigilancia

Calculadora de **liquidación quincenal** para el sector de **vigilancia y seguridad privada** en
Colombia. El trabajador (o el analista de nómina) carga la programación de turnos de la quincena y
la aplicación calcula el neto a pagar: recargos nocturnos, dominicales, festivos, horas extra,
auxilio de transporte y deducciones de ley.

Toda la información legal —salario mínimo, auxilio de transporte, franja nocturna, porcentajes de
recargo, jornada máxima semanal, tarifas de aportes y festivos— **vive en una base de datos con
vigencia por fecha**. El motor de cálculo no tiene una sola cifra quemada: cuando cambie la ley se
edita el parámetro desde la interfaz y la calculadora queda al día.

---

## Cómo se ejecuta

Requiere **Node.js 22.5 o superior** (usa el módulo `node:sqlite` incorporado). **No tiene
dependencias externas**: no hay `npm install`.

```bash
cd nomina-vigilancia
npm start           # http://localhost:3000
npm test            # 29 pruebas del motor de cálculo y de la API
```

Variables de entorno opcionales:

| Variable    | Por defecto        | Para qué sirve                          |
|-------------|--------------------|-----------------------------------------|
| `PORT`      | `3000`             | Puerto del servidor                     |
| `HOST`      | `0.0.0.0`          | Interfaz de escucha                     |
| `NOMINA_DB` | `./data/nomina.db` | Ruta del archivo SQLite (`:memory:` para pruebas) |

La base de datos se crea y se siembra sola la primera vez. `data/` está ignorada por git.

---

## Cómo se usa

1. **Trabajador** — elige un empleado guardado o escribe los datos a mano (nombre, cargo, salario
   base, riesgo ARL).
2. **Período** — año, mes y quincena (1–15 o 16–fin de mes).
3. **Programación de turnos** — la app arma el calendario de la quincena marcando domingos y
   festivos. Puedes:
   - aplicar un patrón completo (`todos los días`, `L-V`, `2x2`, `3x3`, `6x1`) con una plantilla de
     turno (12x12 diurno, 12x12 nocturno, 3x8, 24 h…), y
   - ajustar día por día la hora de entrada y la duración.
4. **Calcular** — obtienes el neto, el desglose por concepto, el detalle turno por turno, el costo
   para el empleador y los supuestos aplicados. Puedes guardarlo en el historial, imprimirlo a PDF
   o exportarlo a CSV.

---

## Qué calcula y con qué regla

### Valor de la hora

`valor hora = salario base mensual ÷ 240` (mes comercial de 30 días × 8 horas). El divisor es un
parámetro editable: la reducción de la jornada semanal de la Ley 2101 de 2021 **no** reduce el
salario ni cambia este divisor.

### Fraccionamiento del turno

Cada turno se parte en tramos por **día calendario** y por **franja horaria**. Un turno de
18:00 a 06:00 produce tres tramos: 18:00–19:00 diurno, 19:00–24:00 nocturno del primer día y
00:00–06:00 nocturno del día siguiente. Esto importa: si el turno arranca el sábado y termina el
domingo, solo las horas del domingo causan recargo dominical.

### Conceptos y factores

Se usa el **método aditivo**. Las horas ordinarias ya están pagadas dentro del salario básico, por
eso su factor solo incluye el recargo; las horas extra sí se pagan completas más su recargo.

| Concepto                              | Factor sobre el valor de la hora |
|---------------------------------------|----------------------------------|
| Hora ordinaria diurna                 | ya incluida en el salario básico |
| Recargo nocturno                      | 35 %                             |
| Recargo dominical / festivo diurno    | 80 % (90 % desde el 01/07/2026)  |
| Recargo dominical / festivo nocturno  | recargo del día + 35 %           |
| Hora extra diurna                     | 125 %                            |
| Hora extra nocturna                   | 175 %                            |
| Hora extra diurna dominical/festiva   | 100 % + recargo del día + 25 %   |
| Hora extra nocturna dominical/festiva | 100 % + recargo del día + 75 %   |

### ¿Cuándo una hora es extra?

Dos criterios, configurables por empleado o por liquidación:

- **Semanal (predeterminado)** — son extra las horas que superan la jornada máxima semanal vigente
  (47 h, 46 h, 44 h o 42 h según la fecha, Ley 2101 de 2021). La semana va de lunes a domingo y se
  ancla en la fecha de inicio del turno, para no partir un turno nocturno entre dos semanas. Es el
  criterio habitual en turnos rotativos de vigilancia.
- **Diario** — son extra las horas que superan N horas del turno (8 por defecto). Es el criterio de
  la jornada ordinaria fija.

En un turno 12x12, el criterio semanal reconoce 2 horas extra en una semana de cuatro turnos
(48 h contra un máximo de 46 h), mientras que el diario reconoce 4 por turno. **Elige el que
corresponda a lo pactado en el contrato o en el acuerdo de turnos**: la diferencia en el pago es
grande y la app deja constancia del criterio usado en la sección «Supuestos aplicados».

### Devengado, deducciones y costo del empleador

- Salario básico = `salario ÷ 30 × 15` (toda quincena se paga sobre 15 días, incluso en febrero).
- Auxilio de transporte prorrateado, solo si el salario no supera 2 SMLMV.
- Deducciones: salud 4 %, pensión 4 % y Fondo de Solidaridad Pensional (desde 4 SMLMV, escalonado
  hasta 2 %), calculadas sobre el IBC, que **no** incluye el auxilio de transporte ni lo no salarial.
- Panel informativo con el costo del empleador: seguridad social, ARL por clase de riesgo
  (la vigilancia suele ser riesgo IV o V), parafiscales con la exoneración del art. 114-1 del
  Estatuto Tributario, y provisiones de cesantías, intereses, prima y vacaciones.

---

## ⚠️ Antes de usarla en producción, verifica esto

- **Salario mínimo y auxilio de transporte de 2026.** Se cargan como punto de partida
  (`$1.580.085` y `$222.000`) y están marcados en la descripción del parámetro. **Confírmalos
  contra el decreto oficial** y corrígelos en la pestaña «Parámetros legales» si difieren. El resto
  del cálculo se ajusta solo.
- **Festivos.** Vienen cargados los 18 de 2026 (Ley 51 de 1983). Para otros años se agregan desde
  la pestaña «Festivos».
- **Lo que la app no cubre todavía:** día de descanso compensatorio por trabajo dominical (arts.
  179 y 180 del CST, con la distinción entre trabajo dominical habitual y ocasional), retención en
  la fuente, incapacidades, licencias, vacaciones disfrutadas dentro de la quincena, liquidación
  definitiva de contrato y dotación. Esos conceptos se pueden cargar a mano en los campos «otros
  devengados» y «otras deducciones».
- Los resultados son una **herramienta de apoyo**, no un concepto jurídico ni contable.

---

## Arquitectura

```
nomina-vigilancia/
├── server.js              Servidor HTTP sin dependencias (estáticos + API JSON)
├── src/
│   ├── fechas.js          Fechas y horas sin zona horaria (quincenas, semanas, festivos)
│   ├── parametros.js      Resolutor de parámetros por vigencia
│   ├── calculo.js         Motor de liquidación (función pura, sin base de datos)
│   ├── db.js              Esquema SQLite y siembra idempotente
│   ├── seed.js            Datos base: parámetros legales, festivos, cargos, plantillas
│   └── api.js             Enrutador y validaciones
├── public/                Interfaz web (HTML + CSS + JS, sin framework)
└── test/                  Pruebas con node:test
```

El motor (`src/calculo.js`) es una función pura: recibe parámetros, festivos, turnos y empleado, y
devuelve la liquidación. No conoce la base de datos ni HTTP, así que se puede reutilizar en un
proceso por lotes, en una tarea programada o en otro backend.

### Modelo de datos

| Tabla              | Para qué                                                            |
|--------------------|---------------------------------------------------------------------|
| `parametros`       | Valores legales con `vigencia_desde` / `vigencia_hasta` y fuente     |
| `festivos`         | Festivos por fecha                                                   |
| `cargos`           | Cargos del sector y su clase de riesgo ARL                           |
| `empleados`        | Trabajadores con salario, ARL y criterio de horas extra              |
| `plantillas_turno` | Turnos frecuentes (12x12, 3x8, 24 h)                                 |
| `liquidaciones`    | Historial con los turnos, las opciones y el resultado completo       |

---

## API

| Método | Ruta                             | Qué hace                                             |
|--------|----------------------------------|------------------------------------------------------|
| GET    | `/api/estado`                    | Parámetros vigentes hoy y totales                    |
| GET    | `/api/parametros?fecha=`         | Todos los parámetros y cuáles rigen en esa fecha     |
| POST   | `/api/parametros`                | Crea un parámetro con su vigencia                    |
| PUT    | `/api/parametros/:id`            | Edita un parámetro                                   |
| DELETE | `/api/parametros/:id`            | Elimina un parámetro                                 |
| GET    | `/api/festivos?anio=`            | Lista festivos                                       |
| POST   | `/api/festivos`                  | Agrega un festivo                                    |
| DELETE | `/api/festivos/:id`              | Elimina un festivo                                   |
| GET    | `/api/cargos`                    | Cargos del sector                                    |
| GET    | `/api/plantillas`                | Plantillas de turno                                  |
| GET    | `/api/empleados`                 | Lista empleados                                      |
| POST   | `/api/empleados`                 | Crea empleado                                        |
| PUT    | `/api/empleados/:id`             | Edita empleado                                       |
| DELETE | `/api/empleados/:id`             | Elimina empleado                                     |
| GET    | `/api/calendario?anio=&mes=&quincena=` | Días de la quincena con domingos y festivos    |
| POST   | `/api/liquidaciones/calcular`    | Liquida sin guardar                                  |
| POST   | `/api/liquidaciones`             | Liquida y guarda en el historial                     |
| GET    | `/api/liquidaciones`             | Historial                                            |
| GET    | `/api/liquidaciones/:id`         | Detalle de una liquidación                           |
| DELETE | `/api/liquidaciones/:id`         | Elimina del historial                                |

Ejemplo:

```bash
curl -X POST http://localhost:3000/api/liquidaciones/calcular \
  -H 'Content-Type: application/json' -d '{
    "empleado": { "nombre": "Juan Pérez", "salarioBase": 1580085, "riesgoArl": "IV" },
    "periodo":  { "anio": 2026, "mes": 1, "quincena": 1 },
    "turnos": [
      { "fecha": "2026-01-05", "horaInicio": "18:00", "duracionHoras": 12 },
      { "fecha": "2026-01-06", "horaInicio": "18:00", "duracionHoras": 12 }
    ],
    "opciones": { "metodoExtras": "semanal" }
  }'
```

---

## De aplicación a SaaS

Lo que hay hoy es monousuario: sirve tal cual para un vigilante que quiere revisar su quincena o
para una empresa pequeña en una máquina propia. Para convertirlo en SaaS multiempresa faltan, en
orden:

1. **Autenticación y tenencia** — tabla `empresas`, columna `empresa_id` en `empleados`,
   `liquidaciones` y `parametros` propios (los legales quedan globales), sesiones y roles
   (administrador de nómina / supervisor / trabajador que solo ve lo suyo).
2. **Persistencia compartida** — mover el esquema a PostgreSQL; `src/db.js` es el único archivo
   que cambia, y el motor de cálculo no se toca.
3. **Carga masiva** — importar la programación mensual del cuadro de turnos desde Excel/CSV y
   liquidar todos los puestos de una vez.
4. **Salida oficial** — comprobante de pago en PDF y archivo de nómina electrónica de la DIAN.
5. **Facturación y auditoría** — planes por número de empleados y bitácora de quién cambió cada
   parámetro y cuándo.

---

## Normas de referencia

- Código Sustantivo del Trabajo, arts. 160, 161, 168, 179, 180 y 306.
- Ley 51 de 1983 (traslado de festivos al lunes).
- Ley 789 de 2002 (jornada diurna y recargo dominical).
- Ley 2101 de 2021 (reducción gradual de la jornada máxima semanal).
- Ley 2466 de 2025 (jornada nocturna desde las 19:00 y aumento gradual del recargo dominical).
- Ley 100 de 1993 (aportes a salud, pensión y Fondo de Solidaridad Pensional).
- Decreto 1772 de 1994 (tarifas de ARL por clase de riesgo).
- Estatuto Tributario, art. 114-1 (exoneración de aportes).
