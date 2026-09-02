'use strict';

const F = require('./fechas');
const { MIN_DIA } = F;

/**
 * Motor de liquidación quincenal para el sector de vigilancia y seguridad
 * privada en Colombia.
 *
 * El motor NO tiene valores legales quemados: todo (salario mínimo, franja
 * nocturna, porcentajes de recargo, jornada máxima semanal, aportes) llega
 * desde la tabla `parametros` con vigencia por fecha. Los festivos llegan de
 * la tabla `festivos`. Así, cuando cambie la ley solo se edita la base de datos.
 */

/* ------------------------------------------------------------------ *
 * Conceptos
 * ------------------------------------------------------------------ */

const CONCEPTOS = {
  ORD_DIURNA: { codigo: 'ORD_DIURNA', nombre: 'Hora ordinaria diurna', tipo: 'ordinaria' },
  ORD_NOCTURNA: { codigo: 'ORD_NOCTURNA', nombre: 'Recargo nocturno', tipo: 'recargo' },
  ORD_DIURNA_DF: { codigo: 'ORD_DIURNA_DF', nombre: 'Recargo dominical/festivo diurno', tipo: 'recargo' },
  ORD_NOCTURNA_DF: { codigo: 'ORD_NOCTURNA_DF', nombre: 'Recargo dominical/festivo nocturno', tipo: 'recargo' },
  EXTRA_DIURNA: { codigo: 'EXTRA_DIURNA', nombre: 'Hora extra diurna', tipo: 'extra' },
  EXTRA_NOCTURNA: { codigo: 'EXTRA_NOCTURNA', nombre: 'Hora extra nocturna', tipo: 'extra' },
  EXTRA_DIURNA_DF: { codigo: 'EXTRA_DIURNA_DF', nombre: 'Hora extra diurna dominical/festiva', tipo: 'extra' },
  EXTRA_NOCTURNA_DF: { codigo: 'EXTRA_NOCTURNA_DF', nombre: 'Hora extra nocturna dominical/festiva', tipo: 'extra' },
};

/**
 * Factor a pagar sobre el valor de la hora ordinaria.
 *
 * Método aditivo (el usado por el Ministerio del Trabajo y las liquidaciones
 * del sector): las horas ordinarias ya están pagadas dentro del salario
 * básico, por eso sus factores solo incluyen el recargo. Las horas extra sí
 * se pagan completas (1.0) más sus recargos.
 */
function factorConcepto(codigo, { recargoNocturno, recargoDF, extraDiurna, extraNocturna }) {
  switch (codigo) {
    case 'ORD_DIURNA': return 0;
    case 'ORD_NOCTURNA': return recargoNocturno;
    case 'ORD_DIURNA_DF': return recargoDF;
    case 'ORD_NOCTURNA_DF': return recargoDF + recargoNocturno;
    case 'EXTRA_DIURNA': return 1 + extraDiurna;
    case 'EXTRA_NOCTURNA': return 1 + extraNocturna;
    case 'EXTRA_DIURNA_DF': return 1 + recargoDF + extraDiurna;
    case 'EXTRA_NOCTURNA_DF': return 1 + recargoDF + extraNocturna;
    default: throw new Error(`Concepto desconocido: ${codigo}`);
  }
}

function codigoConcepto({ nocturna, extra, df }) {
  if (extra) {
    if (nocturna) return df ? 'EXTRA_NOCTURNA_DF' : 'EXTRA_NOCTURNA';
    return df ? 'EXTRA_DIURNA_DF' : 'EXTRA_DIURNA';
  }
  if (nocturna) return df ? 'ORD_NOCTURNA_DF' : 'ORD_NOCTURNA';
  return df ? 'ORD_DIURNA_DF' : 'ORD_DIURNA';
}

/* ------------------------------------------------------------------ *
 * Fraccionamiento del turno
 * ------------------------------------------------------------------ */

/**
 * Parte un turno en tramos homogéneos por día calendario y por franja
 * (diurna/nocturna). Un turno 18:00–06:00 produce tramos en dos días
 * calendario distintos, lo cual importa porque el recargo dominical se
 * causa por el día en que efectivamente se trabajó la hora.
 *
 * @returns {Array<{fecha:string, desdeMin:number, hastaMin:number, minutos:number, nocturna:boolean}>}
 */
function fraccionarTurno(turno, franja) {
  const inicioDia = F.aEpochDia(turno.fecha);
  if (inicioDia === null) throw new Error(`Fecha de turno inválida: ${turno.fecha}`);
  const inicioMin = F.horaAMinutos(turno.horaInicio);
  const duracion = Math.round(Number(turno.duracionHoras) * 60);
  if (!Number.isFinite(duracion) || duracion <= 0) {
    throw new Error(`Duración de turno inválida en ${turno.fecha}: ${turno.duracionHoras}`);
  }
  if (duracion > 24 * 60) {
    throw new Error(`Un turno no puede superar 24 horas (${turno.fecha}: ${turno.duracionHoras}h)`);
  }

  const abs0 = inicioDia * MIN_DIA + inicioMin;
  const absFin = abs0 + duracion;
  const tramos = [];

  let cur = abs0;
  while (cur < absFin) {
    const minDia = ((cur % MIN_DIA) + MIN_DIA) % MIN_DIA;
    const nocturna = esNocturna(minDia, franja);
    const hitos = [
      cur - minDia + MIN_DIA,                  // próxima medianoche
      proximoHito(cur, minDia, franja.inicio), // inicio de franja nocturna
      proximoHito(cur, minDia, franja.fin),    // fin de franja nocturna
      absFin,
    ].filter((h) => h > cur);
    const siguiente = Math.min(...hitos);
    tramos.push({
      fecha: F.aFecha(Math.floor(cur / MIN_DIA)),
      desdeMin: minDia,
      hastaMin: minDia + (siguiente - cur),
      minutos: siguiente - cur,
      nocturna,
    });
    cur = siguiente;
  }
  return tramos;
}

function proximoHito(abs, minDia, hitoMin) {
  const base = abs - minDia;
  return hitoMin > minDia ? base + hitoMin : base + MIN_DIA + hitoMin;
}

/**
 * ¿El minuto del día cae en la franja nocturna?
 * Soporta franjas que cruzan medianoche (p. ej. 19:00–06:00, Ley 2466 de 2025)
 * y franjas normales.
 */
function esNocturna(minDia, { inicio, fin }) {
  if (inicio === fin) return false;
  if (inicio > fin) return minDia >= inicio || minDia < fin; // cruza medianoche
  return minDia >= inicio && minDia < fin;
}

/* ------------------------------------------------------------------ *
 * Clasificación ordinaria / extra
 * ------------------------------------------------------------------ */

/**
 * Marca cuáles minutos de cada tramo son extra.
 *
 * - metodo 'semanal' (por defecto): son extra las horas que superan la jornada
 *   máxima semanal vigente (46 h hasta el 14/07/2026 y 44 h desde el
 *   15/07/2026, Ley 2101 de 2021). Es el criterio habitual en turnos rotativos
 *   de vigilancia, donde la jornada se pacta por semana.
 * - metodo 'diaria': son extra las horas que superan `horasOrdinariasDia` en
 *   cada turno. Es el criterio de la jornada ordinaria fija de 8 horas.
 *
 * La semana se toma de lunes a domingo y se ancla en la fecha de inicio del
 * turno, para no partir un turno nocturno entre dos semanas.
 */
function marcarExtras(turnosFraccionados, opciones, parametros) {
  const acumulado = new Map(); // clave (semana o turno) -> minutos ordinarios usados
  const salida = [];

  for (const t of turnosFraccionados) {
    let limite;
    let clave;
    if (opciones.metodoExtras === 'diaria') {
      clave = `turno:${t.indice}`;
      limite = Math.round(opciones.horasOrdinariasDia * 60);
    } else {
      const lunes = F.lunesDeLaSemana(t.turno.fecha);
      clave = `semana:${lunes}`;
      limite = Math.round(parametros.valor('jornada_max_semanal', lunes) * 60);
    }
    if (!acumulado.has(clave)) acumulado.set(clave, 0);

    for (const tramo of t.tramos) {
      let restante = tramo.minutos;
      let cursor = tramo.desdeMin;
      while (restante > 0) {
        const usados = acumulado.get(clave);
        const cupo = Math.max(0, limite - usados);
        const esExtra = cupo === 0;
        const porcion = esExtra ? restante : Math.min(restante, cupo);
        salida.push({
          turnoIndice: t.indice,
          turno: t.turno,
          fecha: tramo.fecha,
          desdeMin: cursor,
          hastaMin: cursor + porcion,
          minutos: porcion,
          nocturna: tramo.nocturna,
          extra: esExtra,
        });
        if (!esExtra) acumulado.set(clave, usados + porcion);
        restante -= porcion;
        cursor += porcion;
      }
    }
  }
  return salida;
}

/* ------------------------------------------------------------------ *
 * Liquidación
 * ------------------------------------------------------------------ */

const redondearPeso = (n) => Math.round(n);

/**
 * @param {object} entrada
 * @param {Parametros} entrada.parametros  resolutor de parámetros con vigencia
 * @param {Set<string>|string[]} entrada.festivos fechas 'YYYY-MM-DD'
 * @param {object} entrada.periodo { anio, mes, quincena } o { desde, hasta, diasLiquidados }
 * @param {object} entrada.empleado { nombre, cargo, salarioBase, riesgoArl, exoneradoAportes }
 * @param {Array}  entrada.turnos  [{ fecha, horaInicio, duracionHoras, nota }]
 * @param {object} [entrada.opciones] { metodoExtras, horasOrdinariasDia, diasLiquidados,
 *                                      otrosDevengadosSalariales, otrosDevengadosNoSalariales,
 *                                      otrasDeducciones, pagarAuxilioTransporte }
 */
function liquidarQuincena(entrada) {
  const { parametros } = entrada;
  const festivos = entrada.festivos instanceof Set ? entrada.festivos : new Set(entrada.festivos || []);
  const opciones = Object.assign(
    {
      metodoExtras: 'semanal',
      horasOrdinariasDia: 8,
      otrosDevengadosSalariales: 0,
      otrosDevengadosNoSalariales: 0,
      otrasDeducciones: 0,
      pagarAuxilioTransporte: null, // null = decidir por tope legal
    },
    entrada.opciones || {}
  );

  const periodo = normalizarPeriodo(entrada.periodo);
  const fechaRef = periodo.desde;
  const advertencias = [];

  const salarioBase = Number(entrada.empleado.salarioBase);
  if (!Number.isFinite(salarioBase) || salarioBase <= 0) {
    throw new Error('El salario base mensual debe ser un número mayor que cero.');
  }
  const smlmv = parametros.valor('smlmv', fechaRef);
  if (salarioBase < smlmv) {
    advertencias.push(
      `El salario base (${moneda(salarioBase)}) es inferior al salario mínimo vigente (${moneda(smlmv)}).`
    );
  }

  const divisorHoras = parametros.valor('divisor_horas_mes', fechaRef);
  const valorHora = salarioBase / divisorHoras;

  const franja = {
    inicio: parametros.valor('inicio_jornada_nocturna', fechaRef),
    fin: parametros.valor('fin_jornada_nocturna', fechaRef),
  };

  // 1. Fraccionar y ordenar cronológicamente los turnos.
  const turnos = [...(entrada.turnos || [])].sort(comparaTurnos);
  const fraccionados = turnos.map((turno, indice) => ({
    indice,
    turno,
    tramos: fraccionarTurno(turno, franja),
  }));

  for (const t of turnos) {
    if (t.fecha < periodo.desde || t.fecha > periodo.hasta) {
      advertencias.push(`El turno del ${t.fecha} está fuera del período liquidado (${periodo.desde} a ${periodo.hasta}).`);
    }
  }

  // 2. Separar horas ordinarias de extras.
  const piezas = marcarExtras(fraccionados, opciones, parametros);

  // 3. Valorar cada pieza según su concepto y la norma vigente ese día.
  const acumulador = new Map();
  const detalleTurnos = turnos.map((t) => ({
    fecha: t.fecha,
    diaSemana: F.nombreDiaSemana(t.fecha),
    horaInicio: t.horaInicio,
    horaFin: F.minutosAHora(F.horaAMinutos(t.horaInicio) + Math.round(t.duracionHoras * 60)),
    duracionHoras: Number(t.duracionHoras),
    nota: t.nota || '',
    esDominicalFestivo: esDF(t.fecha, festivos),
    horas: { ordinariasDiurnas: 0, ordinariasNocturnas: 0, extrasDiurnas: 0, extrasNocturnas: 0 },
    valor: 0,
  }));

  for (const p of piezas) {
    const df = esDF(p.fecha, festivos);
    const codigo = codigoConcepto({ nocturna: p.nocturna, extra: p.extra, df });
    const factores = {
      recargoNocturno: parametros.valor('recargo_nocturno', p.fecha),
      recargoDF: parametros.valor('recargo_dominical_festivo', p.fecha),
      extraDiurna: parametros.valor('factor_extra_diurna', p.fecha),
      extraNocturna: parametros.valor('factor_extra_nocturna', p.fecha),
    };
    const factor = factorConcepto(codigo, factores);
    const horas = p.minutos / 60;
    const valor = horas * factor * valorHora;

    if (!acumulador.has(codigo)) {
      acumulador.set(codigo, { ...CONCEPTOS[codigo], horas: 0, factor, valor: 0 });
    }
    const acc = acumulador.get(codigo);
    acc.horas += horas;
    acc.valor += valor;
    acc.factor = factor;

    const dt = detalleTurnos[p.turnoIndice];
    if (dt) {
      dt.valor += valor;
      if (p.extra && p.nocturna) dt.horas.extrasNocturnas += horas;
      else if (p.extra) dt.horas.extrasDiurnas += horas;
      else if (p.nocturna) dt.horas.ordinariasNocturnas += horas;
      else dt.horas.ordinariasDiurnas += horas;
    }
  }

  const conceptos = [...acumulador.values()]
    .map((c) => ({ ...c, horas: redondear2(c.horas), valor: redondearPeso(c.valor) }))
    .sort((a, b) => a.codigo.localeCompare(b.codigo));

  const totalHoras = redondear2(piezas.reduce((s, p) => s + p.minutos, 0) / 60);
  const horasExtra = redondear2(piezas.filter((p) => p.extra).reduce((s, p) => s + p.minutos, 0) / 60);
  const horasNocturnas = redondear2(piezas.filter((p) => p.nocturna).reduce((s, p) => s + p.minutos, 0) / 60);
  const horasDF = redondear2(
    piezas.filter((p) => esDF(p.fecha, festivos)).reduce((s, p) => s + p.minutos, 0) / 60
  );

  const totalRecargos = conceptos.filter((c) => c.tipo === 'recargo').reduce((s, c) => s + c.valor, 0);
  const totalExtras = conceptos.filter((c) => c.tipo === 'extra').reduce((s, c) => s + c.valor, 0);

  // 4. Devengados.
  const diasLiquidados = opciones.diasLiquidados != null ? Number(opciones.diasLiquidados) : periodo.diasLiquidados;
  const salarioBasico = redondearPeso((salarioBase / 30) * diasLiquidados);

  const topeAuxilio = parametros.valor('tope_auxilio_smlmv', fechaRef) * smlmv;
  const auxilioMensual = parametros.valor('auxilio_transporte', fechaRef);
  const aplicaAuxilio =
    opciones.pagarAuxilioTransporte == null ? salarioBase <= topeAuxilio : !!opciones.pagarAuxilioTransporte;
  const auxilioTransporte = aplicaAuxilio ? redondearPeso((auxilioMensual / 30) * diasLiquidados) : 0;

  const otrosSalariales = redondearPeso(Number(opciones.otrosDevengadosSalariales) || 0);
  const otrosNoSalariales = redondearPeso(Number(opciones.otrosDevengadosNoSalariales) || 0);

  const totalDevengado =
    salarioBasico + totalRecargos + totalExtras + otrosSalariales + auxilioTransporte + otrosNoSalariales;

  // 5. Deducciones. El IBC excluye el auxilio de transporte y lo no salarial.
  const ibc = salarioBasico + totalRecargos + totalExtras + otrosSalariales;
  const tarifaSalud = parametros.valor('aporte_salud_empleado', fechaRef);
  const tarifaPension = parametros.valor('aporte_pension_empleado', fechaRef);
  const salud = redondearPeso(ibc * tarifaSalud);
  const pension = redondearPeso(ibc * tarifaPension);
  const fsp = redondearPeso(calcularFsp(ibc, diasLiquidados, smlmv));
  const otrasDeducciones = redondearPeso(Number(opciones.otrasDeducciones) || 0);
  const totalDeducciones = salud + pension + fsp + otrasDeducciones;

  const netoAPagar = totalDevengado - totalDeducciones;

  // 6. Costo para el empleador (informativo, no afecta el neto).
  const costoEmpleador = calcularCostoEmpleador({
    ibc,
    auxilioTransporte,
    parametros,
    fechaRef,
    riesgoArl: entrada.empleado.riesgoArl || 'IV',
    exonerado: entrada.empleado.exoneradoAportes !== false && salarioBase < 10 * smlmv,
  });

  return {
    periodo,
    empleado: {
      nombre: entrada.empleado.nombre || '',
      documento: entrada.empleado.documento || '',
      cargo: entrada.empleado.cargo || '',
      salarioBase: redondearPeso(salarioBase),
    },
    supuestos: {
      metodoExtras: opciones.metodoExtras,
      horasOrdinariasDia: opciones.horasOrdinariasDia,
      jornadaMaximaSemanal: parametros.valor('jornada_max_semanal', fechaRef),
      divisorHoras,
      valorHora: redondear2(valorHora),
      smlmv,
      auxilioTransporteMensual: auxilioMensual,
      franjaNocturna: `${F.minutosAHora(franja.inicio)} a ${F.minutosAHora(franja.fin)}`,
      recargoNocturno: parametros.valor('recargo_nocturno', fechaRef),
      recargoDominicalFestivo: parametros.valor('recargo_dominical_festivo', fechaRef),
      diasLiquidados,
    },
    resumenHoras: {
      totalHoras,
      horasExtra,
      horasNocturnas,
      horasDominicalFestivo: horasDF,
      turnos: turnos.length,
      promedioSemanal: redondear2(totalHoras / Math.max(1, periodo.diasCalendario / 7)),
    },
    conceptos,
    detalleTurnos: detalleTurnos.map((d) => ({
      ...d,
      valor: redondearPeso(d.valor),
      horas: {
        ordinariasDiurnas: redondear2(d.horas.ordinariasDiurnas),
        ordinariasNocturnas: redondear2(d.horas.ordinariasNocturnas),
        extrasDiurnas: redondear2(d.horas.extrasDiurnas),
        extrasNocturnas: redondear2(d.horas.extrasNocturnas),
      },
    })),
    devengados: {
      salarioBasico,
      recargos: totalRecargos,
      extras: totalExtras,
      otrosSalariales,
      auxilioTransporte,
      otrosNoSalariales,
      total: totalDevengado,
    },
    deducciones: {
      ibc,
      salud,
      pension,
      fondoSolidaridad: fsp,
      otras: otrasDeducciones,
      total: totalDeducciones,
    },
    costoEmpleador,
    netoAPagar,
    advertencias,
  };
}

/**
 * Fondo de Solidaridad Pensional (Ley 100 de 1993, art. 27).
 * Se causa desde 4 SMLMV mensuales; el IBC de la quincena se mensualiza para
 * comparar contra el tope y luego se prorratea a los días liquidados.
 */
function calcularFsp(ibcPeriodo, diasLiquidados, smlmv) {
  if (diasLiquidados <= 0) return 0;
  const ibcMensual = (ibcPeriodo / diasLiquidados) * 30;
  const enSmlmv = ibcMensual / smlmv;
  let tarifa = 0;
  if (enSmlmv >= 20) tarifa = 0.02;
  else if (enSmlmv >= 19) tarifa = 0.018;
  else if (enSmlmv >= 18) tarifa = 0.016;
  else if (enSmlmv >= 17) tarifa = 0.014;
  else if (enSmlmv >= 16) tarifa = 0.012;
  else if (enSmlmv >= 4) tarifa = 0.01;
  return ibcPeriodo * tarifa;
}

function calcularCostoEmpleador({ ibc, auxilioTransporte, parametros, fechaRef, riesgoArl, exonerado }) {
  const p = (clave, respaldo) => parametros.valorOpcional(clave, fechaRef, respaldo);
  const baseArl = ibc;
  const tarifaArl = p(`arl_riesgo_${riesgoArl}`, 0.0435);

  const salud = exonerado ? 0 : redondearPeso(ibc * p('aporte_salud_empleador', 0.085));
  const pension = redondearPeso(ibc * p('aporte_pension_empleador', 0.12));
  const arl = redondearPeso(baseArl * tarifaArl);
  const caja = redondearPeso(ibc * p('caja_compensacion', 0.04));
  const sena = exonerado ? 0 : redondearPeso(ibc * p('aporte_sena', 0.005));
  const icbf = exonerado ? 0 : redondearPeso(ibc * p('aporte_icbf', 0.03));

  const baseParafiscalPrestacional = ibc + auxilioTransporte; // el auxilio sí entra a prima y cesantías
  const cesantias = redondearPeso(baseParafiscalPrestacional * p('prov_cesantias', 0.0833));
  const interesesCesantias = redondearPeso(cesantias * p('prov_intereses_cesantias', 0.12));
  const prima = redondearPeso(baseParafiscalPrestacional * p('prov_prima', 0.0833));
  const vacaciones = redondearPeso(ibc * p('prov_vacaciones', 0.0417));

  const seguridadSocial = salud + pension + arl;
  const parafiscales = caja + sena + icbf;
  const prestaciones = cesantias + interesesCesantias + prima + vacaciones;

  return {
    exoneradoAportes: exonerado,
    riesgoArl,
    tarifaArl,
    salud,
    pension,
    arl,
    cajaCompensacion: caja,
    sena,
    icbf,
    cesantias,
    interesesCesantias,
    prima,
    vacaciones,
    seguridadSocial,
    parafiscales,
    prestaciones,
    total: seguridadSocial + parafiscales + prestaciones,
  };
}

/* ------------------------------------------------------------------ *
 * Auxiliares
 * ------------------------------------------------------------------ */

function normalizarPeriodo(periodo) {
  if (!periodo) throw new Error('Falta el período a liquidar.');
  if (periodo.anio && periodo.mes && periodo.quincena) {
    const r = F.rangoQuincena(Number(periodo.anio), Number(periodo.mes), Number(periodo.quincena));
    return { anio: Number(periodo.anio), mes: Number(periodo.mes), quincena: Number(periodo.quincena), ...r };
  }
  if (periodo.desde && periodo.hasta) {
    const diasCalendario = F.aEpochDia(periodo.hasta) - F.aEpochDia(periodo.desde) + 1;
    return {
      desde: periodo.desde,
      hasta: periodo.hasta,
      diasCalendario,
      diasLiquidados: periodo.diasLiquidados != null ? Number(periodo.diasLiquidados) : diasCalendario,
    };
  }
  throw new Error('Período inválido: usa { anio, mes, quincena } o { desde, hasta }.');
}

function esDF(fecha, festivos) {
  return F.esDomingo(fecha) || festivos.has(fecha);
}

function comparaTurnos(a, b) {
  if (a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1;
  return F.horaAMinutos(a.horaInicio) - F.horaAMinutos(b.horaInicio);
}

const redondear2 = (n) => Math.round(n * 100) / 100;

function moneda(n) {
  return '$' + Math.round(n).toLocaleString('es-CO');
}

module.exports = {
  CONCEPTOS,
  liquidarQuincena,
  fraccionarTurno,
  marcarExtras,
  factorConcepto,
  codigoConcepto,
  esNocturna,
  calcularFsp,
};
