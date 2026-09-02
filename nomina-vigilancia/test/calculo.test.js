'use strict';

const test = require('node:test');
const assert = require('node:assert');

const F = require('../src/fechas');
const { Parametros } = require('../src/parametros');
const { fraccionarTurno, esNocturna, liquidarQuincena, calcularFsp } = require('../src/calculo');
const { abrir } = require('../src/db');

const db = abrir(':memory:');
const parametros = new Parametros(db.prepare('SELECT * FROM parametros').all());
const festivos = db.prepare('SELECT fecha FROM festivos').all().map((r) => r.fecha);

const SMLMV_2026 = parametros.valor('smlmv', '2026-01-15');
const VALOR_HORA = SMLMV_2026 / 240;

/* ----------------------------- Fechas ----------------------------- */

test('rangoQuincena siempre liquida 15 días, aunque el mes tenga 28 o 31', () => {
  assert.deepStrictEqual(F.rangoQuincena(2026, 2, 2), {
    desde: '2026-02-16', hasta: '2026-02-28', diasCalendario: 13, diasLiquidados: 15,
  });
  assert.strictEqual(F.rangoQuincena(2026, 1, 2).hasta, '2026-01-31');
  assert.strictEqual(F.rangoQuincena(2026, 1, 1).hasta, '2026-01-15');
});

test('lunesDeLaSemana ancla la semana de lunes a domingo', () => {
  assert.strictEqual(F.lunesDeLaSemana('2026-01-04'), '2025-12-29'); // domingo
  assert.strictEqual(F.lunesDeLaSemana('2026-01-05'), '2026-01-05'); // lunes
});

/* --------------------------- Franja nocturna --------------------------- */

test('la franja nocturna 19:00-06:00 cruza la medianoche', () => {
  const franja = { inicio: 19 * 60, fin: 6 * 60 };
  assert.strictEqual(esNocturna(18 * 60 + 59, franja), false);
  assert.strictEqual(esNocturna(19 * 60, franja), true);
  assert.strictEqual(esNocturna(3 * 60, franja), true);
  assert.strictEqual(esNocturna(6 * 60, franja), false);
});

test('un turno 18:00-06:00 se parte en día calendario y franja', () => {
  const tramos = fraccionarTurno(
    { fecha: '2026-01-10', horaInicio: '18:00', duracionHoras: 12 },
    { inicio: 19 * 60, fin: 6 * 60 }
  );
  assert.deepStrictEqual(
    tramos.map((t) => [t.fecha, t.minutos / 60, t.nocturna]),
    [['2026-01-10', 1, false], ['2026-01-10', 5, true], ['2026-01-11', 6, true]]
  );
});

/* --------------------------- Liquidación --------------------------- */

function liquidar(turnos, extra = {}) {
  return liquidarQuincena({
    parametros,
    festivos,
    periodo: extra.periodo || { anio: 2026, mes: 1, quincena: 1 },
    empleado: { nombre: 'Vigilante de prueba', salarioBase: SMLMV_2026, ...(extra.empleado || {}) },
    turnos,
    opciones: extra.opciones,
  });
}

test('un turno diurno de 8 horas entre semana no genera recargos', () => {
  const r = liquidar([{ fecha: '2026-01-06', horaInicio: '06:00', duracionHoras: 8 }]); // martes
  assert.strictEqual(r.devengados.recargos, 0);
  assert.strictEqual(r.devengados.extras, 0);
  assert.strictEqual(r.resumenHoras.totalHoras, 8);
});

test('las horas nocturnas ordinarias pagan el 35 % de recargo', () => {
  const r = liquidar([{ fecha: '2026-01-06', horaInicio: '22:00', duracionHoras: 8 }]);
  // 22:00-06:00 = 8 horas, todas nocturnas, ninguna en domingo ni festivo.
  assert.strictEqual(r.resumenHoras.horasNocturnas, 8);
  assert.strictEqual(r.devengados.recargos, Math.round(8 * 0.35 * VALOR_HORA));
});

test('el domingo suma recargo dominical y nocturno sobre las mismas horas', () => {
  // Domingo 11 de enero de 2026, 20:00 a 24:00: 1 h diurna DF + 3 h nocturnas DF.
  const r = liquidar([{ fecha: '2026-01-11', horaInicio: '20:00', duracionHoras: 4 }]);
  const df = parametros.valor('recargo_dominical_festivo', '2026-01-11'); // 0.80
  const esperado = Math.round(4 * (df + 0.35) * VALOR_HORA);
  assert.strictEqual(r.devengados.recargos, esperado);
  assert.strictEqual(r.resumenHoras.horasDominicalFestivo, 4);
});

test('un festivo de la tabla se trata igual que un domingo', () => {
  // 12 de enero de 2026 (lunes) es festivo trasladado: Reyes Magos.
  const r = liquidar([{ fecha: '2026-01-12', horaInicio: '06:00', duracionHoras: 8 }]);
  const df = parametros.valor('recargo_dominical_festivo', '2026-01-12');
  assert.strictEqual(r.devengados.recargos, Math.round(8 * df * VALOR_HORA));
});

test('el recargo dominical sube de 80 % a 90 % el 1 de julio de 2026', () => {
  const junio = liquidar([{ fecha: '2026-06-28', horaInicio: '06:00', duracionHoras: 8 }], {
    periodo: { anio: 2026, mes: 6, quincena: 2 },
  });
  const julio = liquidar([{ fecha: '2026-07-05', horaInicio: '06:00', duracionHoras: 8 }], {
    periodo: { anio: 2026, mes: 7, quincena: 1 },
  });
  assert.strictEqual(junio.devengados.recargos, Math.round(8 * 0.80 * VALOR_HORA));
  assert.strictEqual(julio.devengados.recargos, Math.round(8 * 0.90 * VALOR_HORA));
});

test('el turno nocturno reparte las horas entre dos días: sábado y domingo', () => {
  // Sábado 10 de enero 18:00 a domingo 11 a las 06:00.
  const r = liquidar([{ fecha: '2026-01-10', horaInicio: '18:00', duracionHoras: 12 }]);
  assert.strictEqual(r.resumenHoras.horasDominicalFestivo, 6); // solo las del domingo
  const df = parametros.valor('recargo_dominical_festivo', '2026-01-11');
  const esperado = Math.round((1 * 0 + 5 * 0.35) * VALOR_HORA) + Math.round(6 * (df + 0.35) * VALOR_HORA);
  assert.ok(Math.abs(r.devengados.recargos - esperado) <= 1);
});

test('método semanal: son extra solo las horas que superan la jornada máxima', () => {
  // Semana del 5 al 11 de enero de 2026: cuatro turnos de 12 h = 48 h; máximo 46 h.
  const turnos = ['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08']
    .map((fecha) => ({ fecha, horaInicio: '06:00', duracionHoras: 12 }));
  const r = liquidar(turnos, { opciones: { metodoExtras: 'semanal' } });
  assert.strictEqual(r.resumenHoras.totalHoras, 48);
  assert.strictEqual(r.resumenHoras.horasExtra, 2);
});

test('método diario: son extra las horas que superan las 8 del turno', () => {
  const turnos = ['2026-01-05', '2026-01-06'].map((fecha) => ({ fecha, horaInicio: '06:00', duracionHoras: 12 }));
  const r = liquidar(turnos, { opciones: { metodoExtras: 'diaria', horasOrdinariasDia: 8 } });
  assert.strictEqual(r.resumenHoras.horasExtra, 8); // 4 por turno
  const extra = r.conceptos.find((c) => c.codigo === 'EXTRA_DIURNA');
  assert.strictEqual(extra.factor, 1.25);
  assert.strictEqual(extra.valor, Math.round(8 * 1.25 * VALOR_HORA));
});

test('la hora extra nocturna en domingo acumula 1 + recargo dominical + 75 %', () => {
  // Sábado 17 de enero 19:00 a domingo 18 a las 07:00, con método diario de 8 h:
  //   19:00-24:00 sábado -> 5 h ordinarias nocturnas
  //   00:00-03:00 domingo -> 3 h ordinarias nocturnas dominicales (completan las 8 ordinarias)
  //   03:00-06:00 domingo -> 3 h extra nocturnas dominicales
  //   06:00-07:00 domingo -> 1 h extra diurna dominical
  const r = liquidar([{ fecha: '2026-01-17', horaInicio: '19:00', duracionHoras: 12 }], {
    periodo: { anio: 2026, mes: 1, quincena: 2 },
    opciones: { metodoExtras: 'diaria', horasOrdinariasDia: 8 },
  });
  const porCodigo = Object.fromEntries(r.conceptos.map((c) => [c.codigo, c]));
  assert.strictEqual(porCodigo.ORD_NOCTURNA.horas, 5);
  assert.strictEqual(porCodigo.ORD_NOCTURNA_DF.horas, 3);
  assert.strictEqual(porCodigo.EXTRA_NOCTURNA_DF.horas, 3);
  assert.strictEqual(porCodigo.EXTRA_NOCTURNA_DF.factor, 1 + 0.80 + 0.75);
  assert.strictEqual(porCodigo.EXTRA_DIURNA_DF.horas, 1);
  assert.strictEqual(porCodigo.EXTRA_DIURNA_DF.factor, 1 + 0.80 + 0.25);
});

test('salario básico, auxilio de transporte y deducciones de la quincena', () => {
  const r = liquidar([{ fecha: '2026-01-06', horaInicio: '06:00', duracionHoras: 8 }]);
  const auxilio = parametros.valor('auxilio_transporte', '2026-01-01');
  assert.strictEqual(r.devengados.salarioBasico, Math.round(SMLMV_2026 / 2));
  assert.strictEqual(r.devengados.auxilioTransporte, Math.round(auxilio / 2));
  assert.strictEqual(r.deducciones.ibc, r.devengados.salarioBasico);
  assert.strictEqual(r.deducciones.salud, Math.round(r.deducciones.ibc * 0.04));
  assert.strictEqual(r.deducciones.pension, Math.round(r.deducciones.ibc * 0.04));
  assert.strictEqual(r.deducciones.fondoSolidaridad, 0);
  assert.strictEqual(r.netoAPagar, r.devengados.total - r.deducciones.total);
});

test('el auxilio de transporte no se paga por encima de 2 SMLMV', () => {
  const r = liquidar([{ fecha: '2026-01-06', horaInicio: '06:00', duracionHoras: 8 }], {
    empleado: { salarioBase: SMLMV_2026 * 3 },
  });
  assert.strictEqual(r.devengados.auxilioTransporte, 0);
});

test('el fondo de solidaridad pensional se causa desde 4 SMLMV', () => {
  const ibcQuincena = (SMLMV_2026 * 4) / 2;
  assert.strictEqual(Math.round(calcularFsp(ibcQuincena, 15, SMLMV_2026)), Math.round(ibcQuincena * 0.01));
  assert.strictEqual(calcularFsp((SMLMV_2026 * 3.9) / 2, 15, SMLMV_2026), 0);
});

test('avisa cuando el salario base queda por debajo del mínimo', () => {
  const r = liquidar([{ fecha: '2026-01-06', horaInicio: '06:00', duracionHoras: 8 }], {
    empleado: { salarioBase: 1000000 },
  });
  assert.match(r.advertencias.join(' '), /inferior al salario mínimo/);
});

test('rechaza turnos inválidos', () => {
  assert.throws(() => liquidar([{ fecha: '2026-01-06', horaInicio: '06:00', duracionHoras: 30 }]), /24 horas/);
  assert.throws(() => liquidar([{ fecha: '2026-01-06', horaInicio: '25:00', duracionHoras: 8 }]), /fuera de rango/);
});

test('el costo del empleador refleja la exoneración de aportes y la ARL de riesgo IV', () => {
  const r = liquidar([{ fecha: '2026-01-06', horaInicio: '06:00', duracionHoras: 8 }], {
    empleado: { riesgoArl: 'IV' },
  });
  assert.strictEqual(r.costoEmpleador.exoneradoAportes, true);
  assert.strictEqual(r.costoEmpleador.salud, 0);
  assert.strictEqual(r.costoEmpleador.sena, 0);
  assert.strictEqual(r.costoEmpleador.arl, Math.round(r.deducciones.ibc * 0.0435));
});
