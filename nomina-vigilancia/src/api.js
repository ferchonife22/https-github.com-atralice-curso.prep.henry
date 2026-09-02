'use strict';

const F = require('./fechas');
const { Parametros } = require('./parametros');
const { liquidarQuincena } = require('./calculo');

class ErrorHttp extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.codigo = codigo;
  }
}

const hoy = () => new Date().toISOString().slice(0, 10);

function crearApi(db) {
  const cargarParametros = () => new Parametros(db.prepare('SELECT * FROM parametros').all());
  const cargarFestivos = () => db.prepare('SELECT fecha FROM festivos').all().map((r) => r.fecha);

  /* ---------------- Parámetros ---------------- */

  function listarParametros(query) {
    const filas = db
      .prepare('SELECT * FROM parametros ORDER BY clave, vigencia_desde DESC')
      .all();
    const fecha = query.fecha && F.esFechaValida(query.fecha) ? query.fecha : hoy();
    const P = new Parametros(filas);
    const vigentes = {};
    for (const clave of P.claves()) {
      const r = P.registro(clave, fecha);
      if (r) vigentes[clave] = r;
    }
    return { fecha, parametros: filas, vigentes };
  }

  function crearParametro(cuerpo) {
    const p = validarParametro(cuerpo);
    const info = db
      .prepare(
        `INSERT INTO parametros (clave, valor, unidad, vigencia_desde, vigencia_hasta, descripcion, fuente)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(p.clave, p.valor, p.unidad, p.vigencia_desde, p.vigencia_hasta, p.descripcion, p.fuente);
    return db.prepare('SELECT * FROM parametros WHERE id = ?').get(Number(info.lastInsertRowid));
  }

  function actualizarParametro(id, cuerpo) {
    const actual = db.prepare('SELECT * FROM parametros WHERE id = ?').get(id);
    if (!actual) throw new ErrorHttp(404, 'Parámetro no encontrado');
    const p = validarParametro({ ...actual, ...cuerpo });
    db.prepare(
      `UPDATE parametros SET clave = ?, valor = ?, unidad = ?, vigencia_desde = ?, vigencia_hasta = ?,
       descripcion = ?, fuente = ? WHERE id = ?`
    ).run(p.clave, p.valor, p.unidad, p.vigencia_desde, p.vigencia_hasta, p.descripcion, p.fuente, id);
    return db.prepare('SELECT * FROM parametros WHERE id = ?').get(id);
  }

  function validarParametro(c) {
    const clave = String(c.clave || '').trim();
    if (!clave) throw new ErrorHttp(400, 'La clave del parámetro es obligatoria.');
    const valor = Number(c.valor);
    if (!Number.isFinite(valor)) throw new ErrorHttp(400, 'El valor debe ser numérico.');
    if (!F.esFechaValida(c.vigencia_desde)) throw new ErrorHttp(400, 'vigencia_desde debe ser una fecha YYYY-MM-DD.');
    const hasta = c.vigencia_hasta ? String(c.vigencia_hasta) : null;
    if (hasta && !F.esFechaValida(hasta)) throw new ErrorHttp(400, 'vigencia_hasta debe ser una fecha YYYY-MM-DD.');
    if (hasta && hasta < c.vigencia_desde) throw new ErrorHttp(400, 'vigencia_hasta no puede ser anterior a vigencia_desde.');
    return {
      clave,
      valor,
      unidad: String(c.unidad || 'numero'),
      vigencia_desde: c.vigencia_desde,
      vigencia_hasta: hasta,
      descripcion: c.descripcion ? String(c.descripcion) : null,
      fuente: c.fuente ? String(c.fuente) : null,
    };
  }

  /* ---------------- Festivos ---------------- */

  function listarFestivos(query) {
    if (query.anio) {
      return db
        .prepare("SELECT * FROM festivos WHERE substr(fecha, 1, 4) = ? ORDER BY fecha")
        .all(String(query.anio));
    }
    return db.prepare('SELECT * FROM festivos ORDER BY fecha').all();
  }

  function crearFestivo(cuerpo) {
    if (!F.esFechaValida(cuerpo.fecha)) throw new ErrorHttp(400, 'Fecha inválida (YYYY-MM-DD).');
    const nombre = String(cuerpo.nombre || '').trim();
    if (!nombre) throw new ErrorHttp(400, 'El nombre del festivo es obligatorio.');
    if (db.prepare('SELECT id FROM festivos WHERE fecha = ?').get(cuerpo.fecha)) {
      throw new ErrorHttp(409, `Ya existe un festivo registrado el ${cuerpo.fecha}.`);
    }
    const info = db.prepare('INSERT INTO festivos (fecha, nombre) VALUES (?, ?)').run(cuerpo.fecha, nombre);
    return db.prepare('SELECT * FROM festivos WHERE id = ?').get(Number(info.lastInsertRowid));
  }

  /* ---------------- Empleados ---------------- */

  function listarEmpleados() {
    return db.prepare('SELECT * FROM empleados ORDER BY activo DESC, nombre').all();
  }

  function validarEmpleado(c) {
    const nombre = String(c.nombre || '').trim();
    if (!nombre) throw new ErrorHttp(400, 'El nombre del empleado es obligatorio.');
    const salario = Number(c.salario_base);
    if (!Number.isFinite(salario) || salario <= 0) throw new ErrorHttp(400, 'El salario base debe ser mayor que cero.');
    const metodo = c.metodo_extras === 'diaria' ? 'diaria' : 'semanal';
    const horasDia = Number(c.horas_ordinarias_dia);
    return {
      nombre,
      documento: c.documento ? String(c.documento).trim() : null,
      cargo: c.cargo ? String(c.cargo).trim() : null,
      salario_base: salario,
      riesgo_arl: ['I', 'II', 'III', 'IV', 'V'].includes(c.riesgo_arl) ? c.riesgo_arl : 'IV',
      exonerado_aportes: c.exonerado_aportes === false || c.exonerado_aportes === 0 ? 0 : 1,
      metodo_extras: metodo,
      horas_ordinarias_dia: Number.isFinite(horasDia) && horasDia > 0 && horasDia <= 24 ? horasDia : 8,
      activo: c.activo === false || c.activo === 0 ? 0 : 1,
    };
  }

  function crearEmpleado(cuerpo) {
    const e = validarEmpleado(cuerpo);
    const info = db
      .prepare(
        `INSERT INTO empleados (nombre, documento, cargo, salario_base, riesgo_arl, exonerado_aportes,
          metodo_extras, horas_ordinarias_dia, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(e.nombre, e.documento, e.cargo, e.salario_base, e.riesgo_arl, e.exonerado_aportes,
           e.metodo_extras, e.horas_ordinarias_dia, e.activo);
    return db.prepare('SELECT * FROM empleados WHERE id = ?').get(Number(info.lastInsertRowid));
  }

  function actualizarEmpleado(id, cuerpo) {
    const actual = db.prepare('SELECT * FROM empleados WHERE id = ?').get(id);
    if (!actual) throw new ErrorHttp(404, 'Empleado no encontrado');
    const e = validarEmpleado({ ...actual, ...cuerpo });
    db.prepare(
      `UPDATE empleados SET nombre = ?, documento = ?, cargo = ?, salario_base = ?, riesgo_arl = ?,
       exonerado_aportes = ?, metodo_extras = ?, horas_ordinarias_dia = ?, activo = ? WHERE id = ?`
    ).run(e.nombre, e.documento, e.cargo, e.salario_base, e.riesgo_arl, e.exonerado_aportes,
          e.metodo_extras, e.horas_ordinarias_dia, e.activo, id);
    return db.prepare('SELECT * FROM empleados WHERE id = ?').get(id);
  }

  /* ---------------- Calendario de la quincena ---------------- */

  function calendario(query) {
    const anio = Number(query.anio);
    const mes = Number(query.mes);
    const quincena = Number(query.quincena);
    if (!anio || !mes || ![1, 2].includes(quincena)) {
      throw new ErrorHttp(400, 'Parámetros requeridos: anio, mes (1-12) y quincena (1 o 2).');
    }
    const rango = F.rangoQuincena(anio, mes, quincena);
    const festivos = new Map(listarFestivos({ anio }).map((f) => [f.fecha, f.nombre]));
    const dias = F.rangoFechas(rango.desde, rango.hasta).map((fecha) => ({
      fecha,
      diaMes: Number(fecha.slice(8)),
      diaSemana: F.nombreDiaSemana(fecha),
      esDomingo: F.esDomingo(fecha),
      festivo: festivos.get(fecha) || null,
    }));
    return { ...rango, anio, mes, quincena, dias };
  }

  /* ---------------- Liquidación ---------------- */

  function normalizarEntrada(cuerpo) {
    const empleadoId = cuerpo.empleado_id ? Number(cuerpo.empleado_id) : null;
    let base = {};
    if (empleadoId) {
      const e = db.prepare('SELECT * FROM empleados WHERE id = ?').get(empleadoId);
      if (!e) throw new ErrorHttp(404, 'Empleado no encontrado');
      base = {
        nombre: e.nombre,
        documento: e.documento,
        cargo: e.cargo,
        salarioBase: e.salario_base,
        riesgoArl: e.riesgo_arl,
        exoneradoAportes: !!e.exonerado_aportes,
        metodoExtras: e.metodo_extras,
        horasOrdinariasDia: e.horas_ordinarias_dia,
      };
    }
    const emp = cuerpo.empleado || {};
    const empleado = {
      nombre: emp.nombre ?? base.nombre ?? '',
      documento: emp.documento ?? base.documento ?? '',
      cargo: emp.cargo ?? base.cargo ?? '',
      salarioBase: Number(emp.salarioBase ?? base.salarioBase),
      riesgoArl: emp.riesgoArl ?? base.riesgoArl ?? 'IV',
      exoneradoAportes: emp.exoneradoAportes ?? base.exoneradoAportes ?? true,
    };

    const turnos = (cuerpo.turnos || []).map((t, i) => {
      if (!F.esFechaValida(t.fecha)) throw new ErrorHttp(400, `Turno ${i + 1}: fecha inválida (${t.fecha}).`);
      const duracion = Number(t.duracionHoras);
      if (!Number.isFinite(duracion) || duracion <= 0 || duracion > 24) {
        throw new ErrorHttp(400, `Turno del ${t.fecha}: la duración debe estar entre 0 y 24 horas.`);
      }
      try {
        F.horaAMinutos(t.horaInicio);
      } catch (e) {
        throw new ErrorHttp(400, `Turno del ${t.fecha}: ${e.message}`);
      }
      return { fecha: t.fecha, horaInicio: t.horaInicio, duracionHoras: duracion, nota: t.nota || '' };
    });
    if (turnos.length === 0) throw new ErrorHttp(400, 'Agrega al menos un turno trabajado.');

    const op = cuerpo.opciones || {};
    const opciones = {
      metodoExtras: op.metodoExtras ?? base.metodoExtras ?? 'semanal',
      horasOrdinariasDia: Number(op.horasOrdinariasDia ?? base.horasOrdinariasDia ?? 8),
      otrosDevengadosSalariales: Number(op.otrosDevengadosSalariales || 0),
      otrosDevengadosNoSalariales: Number(op.otrosDevengadosNoSalariales || 0),
      otrasDeducciones: Number(op.otrasDeducciones || 0),
      pagarAuxilioTransporte: op.pagarAuxilioTransporte ?? null,
      diasLiquidados: op.diasLiquidados != null ? Number(op.diasLiquidados) : undefined,
    };

    return { empleadoId, empleado, turnos, opciones, periodo: cuerpo.periodo };
  }

  function calcular(cuerpo) {
    const entrada = normalizarEntrada(cuerpo);
    try {
      return liquidarQuincena({
        parametros: cargarParametros(),
        festivos: cargarFestivos(),
        periodo: entrada.periodo,
        empleado: entrada.empleado,
        turnos: entrada.turnos,
        opciones: entrada.opciones,
      });
    } catch (e) {
      throw new ErrorHttp(400, e.message);
    }
  }

  function guardarLiquidacion(cuerpo) {
    const entrada = normalizarEntrada(cuerpo);
    const resultado = calcular(cuerpo);
    const p = resultado.periodo;
    const info = db
      .prepare(
        `INSERT INTO liquidaciones (empleado_id, nombre_empleado, documento, cargo, salario_base,
          anio, mes, quincena, desde, hasta, turnos_json, opciones_json, resultado_json, neto)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entrada.empleadoId,
        resultado.empleado.nombre,
        resultado.empleado.documento,
        resultado.empleado.cargo,
        resultado.empleado.salarioBase,
        p.anio ?? null,
        p.mes ?? null,
        p.quincena ?? null,
        p.desde,
        p.hasta,
        JSON.stringify(entrada.turnos),
        JSON.stringify(entrada.opciones),
        JSON.stringify(resultado),
        resultado.netoAPagar
      );
    return obtenerLiquidacion(Number(info.lastInsertRowid));
  }

  function listarLiquidaciones() {
    return db
      .prepare(
        `SELECT id, nombre_empleado, documento, cargo, salario_base, anio, mes, quincena,
                desde, hasta, neto, creado_en
         FROM liquidaciones ORDER BY id DESC LIMIT 200`
      )
      .all();
  }

  function obtenerLiquidacion(id) {
    const fila = db.prepare('SELECT * FROM liquidaciones WHERE id = ?').get(id);
    if (!fila) throw new ErrorHttp(404, 'Liquidación no encontrada');
    return {
      ...fila,
      turnos: JSON.parse(fila.turnos_json),
      opciones: JSON.parse(fila.opciones_json),
      resultado: JSON.parse(fila.resultado_json),
    };
  }

  function borrar(tabla, id) {
    const info = db.prepare(`DELETE FROM ${tabla} WHERE id = ?`).run(id);
    if (info.changes === 0) throw new ErrorHttp(404, 'Registro no encontrado');
    return { eliminado: true, id };
  }

  function estado() {
    const fecha = hoy();
    const P = cargarParametros();
    return {
      fecha,
      smlmv: P.valorOpcional('smlmv', fecha, null),
      auxilioTransporte: P.valorOpcional('auxilio_transporte', fecha, null),
      jornadaMaximaSemanal: P.valorOpcional('jornada_max_semanal', fecha, null),
      recargoNocturno: P.valorOpcional('recargo_nocturno', fecha, null),
      recargoDominicalFestivo: P.valorOpcional('recargo_dominical_festivo', fecha, null),
      inicioJornadaNocturna: F.minutosAHora(P.valorOpcional('inicio_jornada_nocturna', fecha, 1140)),
      finJornadaNocturna: F.minutosAHora(P.valorOpcional('fin_jornada_nocturna', fecha, 360)),
      totales: {
        empleados: db.prepare('SELECT COUNT(*) n FROM empleados WHERE activo = 1').get().n,
        liquidaciones: db.prepare('SELECT COUNT(*) n FROM liquidaciones').get().n,
        festivos: db.prepare('SELECT COUNT(*) n FROM festivos').get().n,
      },
    };
  }

  /* ---------------- Enrutador ---------------- */

  const rutas = [
    ['GET', /^\/api\/estado$/, () => estado()],
    ['GET', /^\/api\/parametros$/, (m, q) => listarParametros(q)],
    ['POST', /^\/api\/parametros$/, (m, q, b) => crearParametro(b)],
    ['PUT', /^\/api\/parametros\/(\d+)$/, (m, q, b) => actualizarParametro(Number(m[1]), b)],
    ['DELETE', /^\/api\/parametros\/(\d+)$/, (m) => borrar('parametros', Number(m[1]))],
    ['GET', /^\/api\/festivos$/, (m, q) => listarFestivos(q)],
    ['POST', /^\/api\/festivos$/, (m, q, b) => crearFestivo(b)],
    ['DELETE', /^\/api\/festivos\/(\d+)$/, (m) => borrar('festivos', Number(m[1]))],
    ['GET', /^\/api\/cargos$/, () => db.prepare('SELECT * FROM cargos ORDER BY nombre').all()],
    ['GET', /^\/api\/plantillas$/, () => db.prepare('SELECT * FROM plantillas_turno ORDER BY id').all()],
    ['GET', /^\/api\/empleados$/, () => listarEmpleados()],
    ['POST', /^\/api\/empleados$/, (m, q, b) => crearEmpleado(b)],
    ['PUT', /^\/api\/empleados\/(\d+)$/, (m, q, b) => actualizarEmpleado(Number(m[1]), b)],
    ['DELETE', /^\/api\/empleados\/(\d+)$/, (m) => borrar('empleados', Number(m[1]))],
    ['GET', /^\/api\/calendario$/, (m, q) => calendario(q)],
    ['POST', /^\/api\/liquidaciones\/calcular$/, (m, q, b) => calcular(b), 200],
    ['GET', /^\/api\/liquidaciones$/, () => listarLiquidaciones()],
    ['POST', /^\/api\/liquidaciones$/, (m, q, b) => guardarLiquidacion(b)],
    ['GET', /^\/api\/liquidaciones\/(\d+)$/, (m) => obtenerLiquidacion(Number(m[1]))],
    ['DELETE', /^\/api\/liquidaciones\/(\d+)$/, (m) => borrar('liquidaciones', Number(m[1]))],
  ];

  /**
   * Despacha una petición a la ruta correspondiente.
   * Una misma ruta puede estar registrada con varios métodos (GET y POST sobre
   * /api/empleados, por ejemplo), así que primero se buscan todas las que
   * coinciden por camino y solo si ninguna acepta el método se responde 405.
   * @returns {{estado:number, cuerpo:any}|null} null si no hay ruta que coincida.
   */
  function despachar(metodo, ruta, query, cuerpo) {
    let algunaCoincidencia = false;
    for (const [m, patron, manejador, estadoOk] of rutas) {
      const coincide = patron.exec(ruta);
      if (!coincide) continue;
      algunaCoincidencia = true;
      if (m !== metodo) continue;
      try {
        const datos = manejador(coincide, query, cuerpo);
        return { estado: estadoOk || (metodo === 'POST' ? 201 : 200), cuerpo: datos };
      } catch (e) {
        if (e instanceof ErrorHttp) return { estado: e.codigo, cuerpo: { error: e.message } };
        return { estado: 500, cuerpo: { error: e.message } };
      }
    }
    if (algunaCoincidencia) return { estado: 405, cuerpo: { error: `Método ${metodo} no permitido en ${ruta}` } };
    return null;
  }

  return { despachar, calcular, estado, calendario, ErrorHttp };
}

module.exports = { crearApi, ErrorHttp };
