'use strict';

const path = require('path');
const fs = require('fs');
const { SEED } = require('./seed');

// SQLite viene incorporado en Node desde la versión 22.5: no se instala nada.
// Si la versión es anterior, el require falla con "Cannot find module", así que
// lo traducimos a un mensaje que diga qué hacer.
let DatabaseSync;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch (e) {
  console.error(
    `\n  Esta aplicación necesita Node.js 22.5 o superior (usa el SQLite incorporado, "node:sqlite").\n` +
    `  Estás corriendo Node ${process.version}.\n\n` +
    `  Actualiza Node y vuelve a intentar:\n` +
    `    nvm install 22 && nvm use 22      (con nvm)\n` +
    `    https://nodejs.org                (instalador oficial)\n`
  );
  process.exit(1);
}

const RUTA_POR_DEFECTO = path.join(__dirname, '..', 'data', 'nomina.db');

const ESQUEMA = `
CREATE TABLE IF NOT EXISTS parametros (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  clave          TEXT NOT NULL,
  valor          REAL NOT NULL,
  unidad         TEXT NOT NULL DEFAULT 'numero',
  vigencia_desde TEXT NOT NULL,
  vigencia_hasta TEXT,
  descripcion    TEXT,
  fuente         TEXT,
  UNIQUE (clave, vigencia_desde)
);

CREATE TABLE IF NOT EXISTS festivos (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  fecha  TEXT NOT NULL UNIQUE,
  nombre TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cargos (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre           TEXT NOT NULL UNIQUE,
  descripcion      TEXT,
  riesgo_arl       TEXT NOT NULL DEFAULT 'IV',
  salario_sugerido REAL
);

CREATE TABLE IF NOT EXISTS empleados (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre               TEXT NOT NULL,
  documento            TEXT,
  cargo                TEXT,
  salario_base         REAL NOT NULL,
  riesgo_arl           TEXT NOT NULL DEFAULT 'IV',
  exonerado_aportes    INTEGER NOT NULL DEFAULT 1,
  metodo_extras        TEXT NOT NULL DEFAULT 'semanal',
  horas_ordinarias_dia REAL NOT NULL DEFAULT 8,
  activo               INTEGER NOT NULL DEFAULT 1,
  creado_en            TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS plantillas_turno (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre         TEXT NOT NULL UNIQUE,
  hora_inicio    TEXT NOT NULL,
  duracion_horas REAL NOT NULL,
  descripcion    TEXT
);

CREATE TABLE IF NOT EXISTS liquidaciones (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  empleado_id    INTEGER REFERENCES empleados(id) ON DELETE SET NULL,
  nombre_empleado TEXT,
  documento      TEXT,
  cargo          TEXT,
  salario_base   REAL NOT NULL,
  anio           INTEGER,
  mes            INTEGER,
  quincena       INTEGER,
  desde          TEXT NOT NULL,
  hasta          TEXT NOT NULL,
  turnos_json    TEXT NOT NULL,
  opciones_json  TEXT NOT NULL,
  resultado_json TEXT NOT NULL,
  neto           REAL NOT NULL,
  creado_en      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS ix_parametros_clave ON parametros (clave, vigencia_desde);
CREATE INDEX IF NOT EXISTS ix_liquidaciones_periodo ON liquidaciones (anio, mes, quincena);
`;

function abrir(ruta = process.env.NOMINA_DB || RUTA_POR_DEFECTO) {
  if (ruta !== ':memory:') {
    fs.mkdirSync(path.dirname(ruta), { recursive: true });
  }
  const db = new DatabaseSync(ruta);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(ESQUEMA);
  sembrar(db);
  return db;
}

/** Carga los datos base solo si la tabla está vacía (idempotente). */
function sembrar(db) {
  const vacia = (tabla) => db.prepare(`SELECT COUNT(*) AS n FROM ${tabla}`).get().n === 0;

  if (vacia('parametros')) {
    const ins = db.prepare(
      `INSERT INTO parametros (clave, valor, unidad, vigencia_desde, vigencia_hasta, descripcion, fuente)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const p of SEED.parametros) {
      ins.run(p.clave, p.valor, p.unidad, p.vigencia_desde, p.vigencia_hasta ?? null, p.descripcion, p.fuente);
    }
  }
  if (vacia('festivos')) {
    const ins = db.prepare('INSERT INTO festivos (fecha, nombre) VALUES (?, ?)');
    for (const f of SEED.festivos) ins.run(f.fecha, f.nombre);
  }
  if (vacia('cargos')) {
    const ins = db.prepare('INSERT INTO cargos (nombre, descripcion, riesgo_arl, salario_sugerido) VALUES (?, ?, ?, ?)');
    for (const c of SEED.cargos) ins.run(c.nombre, c.descripcion, c.riesgo_arl, c.salario_sugerido);
  }
  if (vacia('plantillas_turno')) {
    const ins = db.prepare('INSERT INTO plantillas_turno (nombre, hora_inicio, duracion_horas, descripcion) VALUES (?, ?, ?, ?)');
    for (const t of SEED.plantillas) ins.run(t.nombre, t.hora_inicio, t.duracion_horas, t.descripcion);
  }
}

module.exports = { abrir, RUTA_POR_DEFECTO, ESQUEMA };
