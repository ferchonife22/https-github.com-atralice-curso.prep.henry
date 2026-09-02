'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { abrir } = require('../src/db');
const { crearApi } = require('../src/api');

const db = abrir(':memory:');
const api = crearApi(db);
const llamar = (metodo, ruta, query = {}, cuerpo = {}) => api.despachar(metodo, ruta, query, cuerpo);

test('GET /api/estado devuelve los parámetros vigentes hoy', () => {
  const r = llamar('GET', '/api/estado');
  assert.strictEqual(r.estado, 200);
  assert.ok(r.cuerpo.smlmv > 0);
  assert.ok(r.cuerpo.jornadaMaximaSemanal > 0);
});

test('GET /api/calendario marca domingos y festivos de la quincena', () => {
  const r = llamar('GET', '/api/calendario', { anio: 2026, mes: 1, quincena: 1 });
  assert.strictEqual(r.estado, 200);
  assert.strictEqual(r.cuerpo.dias.length, 15);
  const reyes = r.cuerpo.dias.find((d) => d.fecha === '2026-01-12');
  assert.match(reyes.festivo, /Reyes/);
  assert.strictEqual(r.cuerpo.dias.find((d) => d.fecha === '2026-01-11').esDomingo, true);
});

test('GET /api/calendario valida sus parámetros', () => {
  assert.strictEqual(llamar('GET', '/api/calendario', { anio: 2026, mes: 1, quincena: 3 }).estado, 400);
});

test('ciclo completo de empleado', () => {
  const creado = llamar('POST', '/api/empleados', {}, {
    nombre: 'Ana Ruiz', documento: '1020', cargo: 'Guarda de seguridad',
    salario_base: 1580085, riesgo_arl: 'IV', metodo_extras: 'semanal',
  });
  assert.strictEqual(creado.estado, 201);
  const id = creado.cuerpo.id;

  const actualizado = llamar('PUT', `/api/empleados/${id}`, {}, { salario_base: 1700000 });
  assert.strictEqual(actualizado.cuerpo.salario_base, 1700000);
  assert.strictEqual(actualizado.cuerpo.nombre, 'Ana Ruiz');

  assert.strictEqual(llamar('GET', '/api/empleados').cuerpo.length, 1);
  assert.strictEqual(llamar('DELETE', `/api/empleados/${id}`).estado, 200);
  assert.strictEqual(llamar('DELETE', `/api/empleados/${id}`).estado, 404);
});

test('POST /api/empleados rechaza datos incompletos', () => {
  assert.strictEqual(llamar('POST', '/api/empleados', {}, { nombre: '', salario_base: 100 }).estado, 400);
  assert.strictEqual(llamar('POST', '/api/empleados', {}, { nombre: 'X', salario_base: 0 }).estado, 400);
});

test('POST /api/liquidaciones/calcular liquida y POST /api/liquidaciones guarda', () => {
  const peticion = {
    empleado: { nombre: 'Carlos Vega', cargo: 'Guarda de seguridad', salarioBase: 1580085 },
    periodo: { anio: 2026, mes: 1, quincena: 1 },
    turnos: [
      { fecha: '2026-01-05', horaInicio: '18:00', duracionHoras: 12 },
      { fecha: '2026-01-06', horaInicio: '18:00', duracionHoras: 12 },
      { fecha: '2026-01-11', horaInicio: '06:00', duracionHoras: 12 },
    ],
    opciones: { metodoExtras: 'semanal' },
  };
  const calculo = llamar('POST', '/api/liquidaciones/calcular', {}, peticion);
  assert.strictEqual(calculo.estado, 200);
  assert.ok(calculo.cuerpo.netoAPagar > 0);
  assert.ok(calculo.cuerpo.devengados.recargos > 0);

  const guardada = llamar('POST', '/api/liquidaciones', {}, peticion);
  assert.strictEqual(guardada.estado, 201);
  assert.strictEqual(guardada.cuerpo.neto, calculo.cuerpo.netoAPagar);

  const historial = llamar('GET', '/api/liquidaciones').cuerpo;
  assert.strictEqual(historial.length, 1);
  const detalle = llamar('GET', `/api/liquidaciones/${guardada.cuerpo.id}`).cuerpo;
  assert.strictEqual(detalle.turnos.length, 3);
  assert.strictEqual(detalle.resultado.empleado.nombre, 'Carlos Vega');
});

test('la liquidación exige al menos un turno y datos válidos', () => {
  const base = { empleado: { nombre: 'X', salarioBase: 1580085 }, periodo: { anio: 2026, mes: 1, quincena: 1 } };
  assert.strictEqual(llamar('POST', '/api/liquidaciones/calcular', {}, { ...base, turnos: [] }).estado, 400);
  const malo = llamar('POST', '/api/liquidaciones/calcular', {}, {
    ...base, turnos: [{ fecha: '05-01-2026', horaInicio: '06:00', duracionHoras: 8 }],
  });
  assert.strictEqual(malo.estado, 400);
  assert.match(malo.cuerpo.error, /fecha inválida/);
});

test('los parámetros se pueden crear, editar y consultar por fecha', () => {
  const nuevo = llamar('POST', '/api/parametros', {}, {
    clave: 'smlmv', valor: 1700000, unidad: 'COP', vigencia_desde: '2027-01-01',
    descripcion: 'Hipótesis 2027',
  });
  assert.strictEqual(nuevo.estado, 201);
  const en2027 = llamar('GET', '/api/parametros', { fecha: '2027-03-01' }).cuerpo.vigentes.smlmv;
  assert.strictEqual(en2027.valor, 1700000);
  const en2026 = llamar('GET', '/api/parametros', { fecha: '2026-03-01' }).cuerpo.vigentes.smlmv;
  assert.strictEqual(en2026.valor, 1580085);

  const editado = llamar('PUT', `/api/parametros/${nuevo.cuerpo.id}`, {}, { valor: 1750000 });
  assert.strictEqual(editado.cuerpo.valor, 1750000);
  assert.strictEqual(llamar('PUT', '/api/parametros/99999', {}, { valor: 1 }).estado, 404);
  assert.strictEqual(
    llamar('POST', '/api/parametros', {}, { clave: 'x', valor: 1, vigencia_desde: 'ayer' }).estado, 400
  );
});

test('no se pueden registrar dos festivos el mismo día', () => {
  const uno = llamar('POST', '/api/festivos', {}, { fecha: '2027-01-01', nombre: 'Año Nuevo' });
  assert.strictEqual(uno.estado, 201);
  const dos = llamar('POST', '/api/festivos', {}, { fecha: '2027-01-01', nombre: 'Repetido' });
  assert.strictEqual(dos.estado, 409);
  assert.strictEqual(llamar('GET', '/api/festivos', { anio: 2027 }).cuerpo.length, 1);
});

test('rutas y métodos desconocidos responden 404 y 405', () => {
  assert.strictEqual(llamar('GET', '/api/nada'), null);
  assert.strictEqual(llamar('DELETE', '/api/estado').estado, 405);
});
