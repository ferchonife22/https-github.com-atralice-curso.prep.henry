'use strict';

/* ------------------------------------------------------------------ *
 * Utilidades
 * ------------------------------------------------------------------ */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const fmtCOP = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
const moneda = (n) => fmtCOP.format(Number(n) || 0);
const horas = (n) => `${(Number(n) || 0).toLocaleString('es-CO', { maximumFractionDigits: 2 })} h`;
const pct = (n) => `${((Number(n) || 0) * 100).toLocaleString('es-CO', { maximumFractionDigits: 3 })} %`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio',
  'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

async function api(ruta, opciones = {}) {
  const res = await fetch(ruta, {
    headers: { 'Content-Type': 'application/json' },
    ...opciones,
    body: opciones.cuerpo ? JSON.stringify(opciones.cuerpo) : undefined,
  });
  const datos = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(datos.error || `Error ${res.status}`);
  return datos;
}

function aviso(contenedor, texto, clase = '') {
  contenedor.innerHTML = `<div class="aviso ${clase}">${esc(texto)}</div>`;
}

/* ------------------------------------------------------------------ *
 * Estado
 * ------------------------------------------------------------------ */

const estado = {
  configuracion: null,
  plantillas: [],
  empleados: [],
  cargos: [],
  calendario: null,
  programacion: new Map(), // fecha -> { activo, horaInicio, duracionHoras, plantillaId }
  ultimoResultado: null,
};

/* ------------------------------------------------------------------ *
 * Pestañas
 * ------------------------------------------------------------------ */

function abrirVista(nombre) {
  $$('nav.pestanas button').forEach((b) => b.classList.toggle('activa', b.dataset.vista === nombre));
  $$('section.vista').forEach((s) => { s.hidden = s.id !== `vista-${nombre}`; });
  if (nombre === 'empleados') cargarEmpleados();
  if (nombre === 'parametros') cargarParametros();
  if (nombre === 'festivos') cargarFestivos();
  if (nombre === 'historial') cargarHistorial();
}

/* ------------------------------------------------------------------ *
 * Cabecera con parámetros vigentes
 * ------------------------------------------------------------------ */

async function cargarConfiguracion() {
  const e = await api('/api/estado');
  estado.configuracion = e;
  $('#tira-parametros').innerHTML = [
    `Vigente al <b>${e.fecha}</b>`,
    `SMLMV <b>${moneda(e.smlmv)}</b>`,
    `Auxilio transporte <b>${moneda(e.auxilioTransporte)}</b>`,
    `Jornada máx. semanal <b>${e.jornadaMaximaSemanal} h</b>`,
    `Recargo nocturno <b>${pct(e.recargoNocturno)}</b>`,
    `Recargo dominical/festivo <b>${pct(e.recargoDominicalFestivo)}</b>`,
    `Franja nocturna <b>${e.inicioJornadaNocturna}–${e.finJornadaNocturna}</b>`,
  ].join('');
  $('#pista-salario').textContent = `Salario mínimo vigente: ${moneda(e.smlmv)}. Verifica que el valor cargado corresponda al decreto del año.`;
}

/* ------------------------------------------------------------------ *
 * Calculadora
 * ------------------------------------------------------------------ */

function inicializarPeriodo() {
  const hoy = new Date();
  $('#sel-mes').innerHTML = MESES.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('');
  $('#in-anio').value = hoy.getFullYear();
  $('#sel-mes').value = hoy.getMonth() + 1;
  $('#sel-quincena').value = hoy.getDate() <= 15 ? '1' : '2';
}

async function cargarCatalogos() {
  const [plantillas, cargos] = await Promise.all([api('/api/plantillas'), api('/api/cargos')]);
  estado.plantillas = plantillas;
  estado.cargos = cargos;

  const opcionesCargo = ['<option value="">— Sin especificar —</option>']
    .concat(cargos.map((c) => `<option value="${esc(c.nombre)}" data-arl="${esc(c.riesgo_arl)}">${esc(c.nombre)}</option>`))
    .join('');
  $('#sel-cargo').innerHTML = opcionesCargo;
  $('#emp-cargo').innerHTML = opcionesCargo;

  $('#sel-plantilla-rapida').innerHTML = plantillas
    .map((p) => `<option value="${p.id}">${esc(p.nombre)}</option>`)
    .join('');
}

async function cargarEmpleadosEnSelector() {
  estado.empleados = await api('/api/empleados');
  $('#sel-empleado').innerHTML = ['<option value="">— Datos manuales —</option>']
    .concat(estado.empleados.filter((e) => e.activo).map(
      (e) => `<option value="${e.id}">${esc(e.nombre)}${e.documento ? ' · ' + esc(e.documento) : ''}</option>`
    ))
    .join('');
}

function aplicarEmpleadoSeleccionado() {
  const id = Number($('#sel-empleado').value);
  if (!id) return;
  const e = estado.empleados.find((x) => x.id === id);
  if (!e) return;
  $('#in-nombre').value = e.nombre;
  $('#in-documento').value = e.documento || '';
  $('#in-salario').value = e.salario_base;
  $('#sel-cargo').value = e.cargo || '';
  $('#sel-arl').value = e.riesgo_arl;
  $('#sel-metodo').value = e.metodo_extras;
  $('#in-horas-dia').value = e.horas_ordinarias_dia;
  $('#chk-exonerado').checked = !!e.exonerado_aportes;
  alternarHorasDia();
}

function alternarHorasDia() {
  $('#bloque-horas-dia').hidden = $('#sel-metodo').value !== 'diaria';
}

async function cargarCalendario() {
  const anio = Number($('#in-anio').value);
  const mes = Number($('#sel-mes').value);
  const quincena = Number($('#sel-quincena').value);
  if (!anio || !mes) return;
  estado.calendario = await api(`/api/calendario?anio=${anio}&mes=${mes}&quincena=${quincena}`);
  // Conserva la programación de las fechas que siguen dentro del período.
  const validas = new Set(estado.calendario.dias.map((d) => d.fecha));
  for (const f of [...estado.programacion.keys()]) if (!validas.has(f)) estado.programacion.delete(f);
  renderProgramacion();
}

function programacionDe(fecha) {
  if (!estado.programacion.has(fecha)) {
    estado.programacion.set(fecha, { activo: false, horaInicio: '06:00', duracionHoras: 12, plantillaId: '' });
  }
  return estado.programacion.get(fecha);
}

function renderProgramacion() {
  if (!estado.calendario) return;
  const opcionesTurno = ['<option value="">Descanso</option>']
    .concat(estado.plantillas.map((p) => `<option value="${p.id}">${esc(p.nombre)}</option>`))
    .concat('<option value="custom">Personalizado…</option>')
    .join('');

  $('#programacion').innerHTML = estado.calendario.dias.map((d) => {
    const prog = programacionDe(d.fecha);
    const clases = ['dia'];
    if (d.esDomingo) clases.push('domingo');
    if (d.festivo) clases.push('festivo');
    if (!prog.activo) clases.push('libre');
    const etiquetas =
      (d.festivo ? `<span class="etiqueta festivo">festivo</span>` : '') +
      (d.esDomingo ? `<span class="etiqueta domingo">dominical</span>` : '');
    return `
      <div class="${clases.join(' ')}" data-fecha="${d.fecha}">
        <div class="fecha">
          <strong>${d.diaMes}</strong> ${d.diaSemana}${etiquetas}
          ${d.festivo ? `<small>${esc(d.festivo)}</small>` : ''}
        </div>
        <select class="sel-turno" aria-label="Turno del ${d.fecha}">${opcionesTurno}</select>
        <input class="in-hora" type="time" value="${prog.horaInicio}" aria-label="Hora de inicio" ${prog.activo ? '' : 'disabled'}>
        <input class="in-dur" type="number" min="0.5" max="24" step="0.5" value="${prog.duracionHoras}" aria-label="Duración en horas" ${prog.activo ? '' : 'disabled'}>
        <button class="peligro btn-libre" title="Marcar como descanso">×</button>
      </div>`;
  }).join('');

  // Restaura la selección de cada fila.
  $$('#programacion .dia').forEach((fila) => {
    const prog = programacionDe(fila.dataset.fecha);
    fila.querySelector('.sel-turno').value = prog.activo ? (prog.plantillaId || 'custom') : '';
  });

  actualizarResumenProgramacion();
}

function actualizarResumenProgramacion() {
  let dias = 0;
  let total = 0;
  for (const [, p] of estado.programacion) {
    if (p.activo) { dias += 1; total += Number(p.duracionHoras) || 0; }
  }
  const semanas = estado.calendario ? estado.calendario.diasCalendario / 7 : 2;
  $('#resumen-programacion').textContent = dias
    ? `${dias} turno(s) programado(s) · ${horas(total)} en la quincena · promedio ${horas(total / semanas)} por semana.`
    : 'Aún no has programado turnos. Usa la barra de arriba para aplicar un patrón, o edita día por día.';
}

function manejarCambioProgramacion(ev) {
  const fila = ev.target.closest('.dia');
  if (!fila) return;
  const fecha = fila.dataset.fecha;
  const prog = programacionDe(fecha);

  if (ev.target.classList.contains('sel-turno')) {
    const valor = ev.target.value;
    if (!valor) {
      prog.activo = false;
      prog.plantillaId = '';
    } else if (valor === 'custom') {
      prog.activo = true;
      prog.plantillaId = '';
    } else {
      const plantilla = estado.plantillas.find((p) => String(p.id) === valor);
      if (plantilla) {
        prog.activo = true;
        prog.plantillaId = valor;
        prog.horaInicio = plantilla.hora_inicio;
        prog.duracionHoras = plantilla.duracion_horas;
      }
    }
    renderProgramacion();
    return;
  }

  if (ev.target.classList.contains('in-hora')) {
    prog.horaInicio = ev.target.value || '06:00';
    prog.plantillaId = '';
    fila.querySelector('.sel-turno').value = 'custom';
  }
  if (ev.target.classList.contains('in-dur')) {
    const v = Number(ev.target.value);
    prog.duracionHoras = Number.isFinite(v) && v > 0 ? Math.min(v, 24) : 12;
    ev.target.value = prog.duracionHoras;
    prog.plantillaId = '';
    fila.querySelector('.sel-turno').value = 'custom';
  }
  actualizarResumenProgramacion();
}

function aplicarPatron() {
  const plantilla = estado.plantillas.find((p) => String(p.id) === $('#sel-plantilla-rapida').value);
  if (!plantilla || !estado.calendario) return;
  const patron = $('#sel-patron').value;

  estado.calendario.dias.forEach((d, indice) => {
    const prog = programacionDe(d.fecha);
    let trabaja;
    switch (patron) {
      case 'lv': trabaja = !['sábado', 'domingo'].includes(d.diaSemana); break;
      case 'finde': trabaja = ['sábado', 'domingo'].includes(d.diaSemana); break;
      case '2x2': trabaja = indice % 4 < 2; break;
      case '3x3': trabaja = indice % 6 < 3; break;
      case '6x1': trabaja = indice % 7 < 6; break;
      default: trabaja = true;
    }
    prog.activo = trabaja;
    if (trabaja) {
      prog.plantillaId = String(plantilla.id);
      prog.horaInicio = plantilla.hora_inicio;
      prog.duracionHoras = plantilla.duracion_horas;
    } else {
      prog.plantillaId = '';
    }
  });
  renderProgramacion();
}

function limpiarProgramacion() {
  for (const [, p] of estado.programacion) { p.activo = false; p.plantillaId = ''; }
  renderProgramacion();
}

function recolectarTurnos() {
  const turnos = [];
  for (const d of estado.calendario ? estado.calendario.dias : []) {
    const p = estado.programacion.get(d.fecha);
    if (p && p.activo) {
      turnos.push({ fecha: d.fecha, horaInicio: p.horaInicio, duracionHoras: Number(p.duracionHoras) });
    }
  }
  return turnos;
}

function construirPeticion() {
  return {
    empleado_id: $('#sel-empleado').value ? Number($('#sel-empleado').value) : null,
    empleado: {
      nombre: $('#in-nombre').value.trim(),
      documento: $('#in-documento').value.trim(),
      cargo: $('#sel-cargo').value,
      salarioBase: Number($('#in-salario').value),
      riesgoArl: $('#sel-arl').value,
      exoneradoAportes: $('#chk-exonerado').checked,
    },
    periodo: {
      anio: Number($('#in-anio').value),
      mes: Number($('#sel-mes').value),
      quincena: Number($('#sel-quincena').value),
    },
    turnos: recolectarTurnos(),
    opciones: {
      metodoExtras: $('#sel-metodo').value,
      horasOrdinariasDia: Number($('#in-horas-dia').value) || 8,
      otrosDevengadosSalariales: Number($('#in-otros-sal').value) || 0,
      otrosDevengadosNoSalariales: Number($('#in-otros-nosal').value) || 0,
      otrasDeducciones: Number($('#in-deducciones').value) || 0,
      pagarAuxilioTransporte: $('#chk-auxilio').checked ? null : false,
    },
  };
}

async function calcular() {
  const mensajes = $('#mensajes');
  mensajes.innerHTML = '';
  try {
    const resultado = await api('/api/liquidaciones/calcular', { method: 'POST', cuerpo: construirPeticion() });
    estado.ultimoResultado = resultado;
    renderResultado(resultado, $('#resultado'));
  } catch (e) {
    $('#resultado').innerHTML = '';
    aviso(mensajes, e.message, 'error');
  }
}

async function guardarLiquidacion() {
  const mensajes = $('#mensajes');
  try {
    const guardada = await api('/api/liquidaciones', { method: 'POST', cuerpo: construirPeticion() });
    aviso(mensajes, `Liquidación #${guardada.id} guardada en el historial.`, 'ok');
  } catch (e) {
    aviso(mensajes, e.message, 'error');
  }
}

function renderResultado(r, contenedor = $('#resultado')) {
  const s = r.supuestos;
  const filasConceptos = r.conceptos
    .filter((c) => c.horas > 0)
    .map((c) => `
      <tr>
        <td>${esc(c.nombre)}</td>
        <td class="num">${horas(c.horas)}</td>
        <td class="num">${c.factor === 0 ? '—' : '× ' + c.factor.toFixed(2)}</td>
        <td class="num">${c.valor === 0 ? 'incluido en el básico' : moneda(c.valor)}</td>
      </tr>`).join('');

  const filasTurnos = r.detalleTurnos.map((t) => `
    <tr>
      <td>${t.fecha} <small>${esc(t.diaSemana)}</small>${t.esDominicalFestivo ? '<span class="etiqueta domingo">DF</span>' : ''}</td>
      <td>${t.horaInicio}–${t.horaFin}</td>
      <td class="num">${t.duracionHoras}</td>
      <td class="num">${t.horas.ordinariasDiurnas || '—'}</td>
      <td class="num">${t.horas.ordinariasNocturnas || '—'}</td>
      <td class="num">${t.horas.extrasDiurnas || '—'}</td>
      <td class="num">${t.horas.extrasNocturnas || '—'}</td>
      <td class="num">${moneda(t.valor)}</td>
    </tr>`).join('');

  const d = r.devengados;
  const de = r.deducciones;
  const ce = r.costoEmpleador;

  contenedor.innerHTML = `
    ${r.advertencias.map((a) => `<div class="aviso">${esc(a)}</div>`).join('')}

    <div class="tarjeta">
      <div class="neto">
        <div>
          <span style="color:var(--texto-suave);font-size:12px;text-transform:uppercase;letter-spacing:.6px">Neto a pagar · ${r.periodo.desde} a ${r.periodo.hasta}</span>
          <div class="cifra">${moneda(r.netoAPagar)}</div>
          <div style="color:var(--texto-suave);font-size:13px">
            ${esc(r.empleado.nombre || 'Sin nombre')}${r.empleado.cargo ? ' · ' + esc(r.empleado.cargo) : ''}
            · salario base ${moneda(r.empleado.salarioBase)} · valor hora ${moneda(s.valorHora)}
          </div>
        </div>
        <div class="acciones">
          ${contenedor.id === 'resultado' ? '<button class="secundario btn-guardar">Guardar en historial</button>' : ''}
          <button class="secundario btn-imprimir">Imprimir / PDF</button>
          <button class="secundario btn-csv">Exportar CSV</button>
        </div>
      </div>

      <div class="indicadores">
        <div class="indicador"><span>Horas trabajadas</span><b>${r.resumenHoras.totalHoras}</b></div>
        <div class="indicador"><span>Horas extra</span><b>${r.resumenHoras.horasExtra}</b></div>
        <div class="indicador"><span>Horas nocturnas</span><b>${r.resumenHoras.horasNocturnas}</b></div>
        <div class="indicador"><span>Horas dominical/festivo</span><b>${r.resumenHoras.horasDominicalFestivo}</b></div>
        <div class="indicador"><span>Promedio semanal</span><b>${r.resumenHoras.promedioSemanal}</b></div>
        <div class="indicador"><span>Turnos</span><b>${r.resumenHoras.turnos}</b></div>
      </div>
    </div>

    <div class="tarjeta">
      <h2>Recargos y horas extra</h2>
      <table>
        <thead><tr><th>Concepto</th><th class="num">Horas</th><th class="num">Factor</th><th class="num">Valor</th></tr></thead>
        <tbody>${filasConceptos || '<tr><td colspan="4" class="vacio">Sin horas registradas</td></tr>'}</tbody>
        <tfoot><tr><td colspan="3">Total recargos + extras</td><td class="num">${moneda(d.recargos + d.extras)}</td></tr></tfoot>
      </table>
    </div>

    <div class="dos-columnas">
      <div class="tarjeta">
        <h2>Devengado</h2>
        <table>
          <tbody>
            <tr><td>Salario básico (${s.diasLiquidados} días)</td><td class="num">${moneda(d.salarioBasico)}</td></tr>
            <tr><td>Recargos (nocturno, dominical y festivo)</td><td class="num">${moneda(d.recargos)}</td></tr>
            <tr><td>Horas extra</td><td class="num">${moneda(d.extras)}</td></tr>
            <tr><td>Otros devengados salariales</td><td class="num">${moneda(d.otrosSalariales)}</td></tr>
            <tr><td>Auxilio de transporte</td><td class="num">${moneda(d.auxilioTransporte)}</td></tr>
            <tr><td>Otros no salariales</td><td class="num">${moneda(d.otrosNoSalariales)}</td></tr>
          </tbody>
          <tfoot><tr><td>Total devengado</td><td class="num">${moneda(d.total)}</td></tr></tfoot>
        </table>
      </div>

      <div class="tarjeta">
        <h2>Deducciones</h2>
        <table>
          <tbody>
            <tr><td>Base (IBC de la quincena)</td><td class="num">${moneda(de.ibc)}</td></tr>
            <tr><td>Salud (4 %)</td><td class="num">${moneda(de.salud)}</td></tr>
            <tr><td>Pensión (4 %)</td><td class="num">${moneda(de.pension)}</td></tr>
            <tr><td>Fondo de solidaridad pensional</td><td class="num">${moneda(de.fondoSolidaridad)}</td></tr>
            <tr><td>Otras deducciones</td><td class="num">${moneda(de.otras)}</td></tr>
          </tbody>
          <tfoot><tr><td>Total deducciones</td><td class="num">${moneda(de.total)}</td></tr></tfoot>
        </table>
      </div>
    </div>

    <div class="tarjeta">
      <h2>Detalle por turno</h2>
      <div style="overflow-x:auto">
        <table>
          <thead><tr>
            <th>Fecha</th><th>Horario</th><th class="num">Dur.</th>
            <th class="num">Ord. diurnas</th><th class="num">Ord. nocturnas</th>
            <th class="num">Extra diurnas</th><th class="num">Extra nocturnas</th>
            <th class="num">Recargos + extras</th>
          </tr></thead>
          <tbody>${filasTurnos}</tbody>
        </table>
      </div>
      <p class="pista">Un turno nocturno reparte sus horas entre dos días calendario; por eso el recargo dominical
      puede aparecer en un turno que empezó el sábado.</p>
    </div>

    <div class="tarjeta">
      <h2>Costo para el empleador (informativo)</h2>
      <div class="dos-columnas">
        <table>
          <tbody>
            <tr><td>Salud empleador${ce.exoneradoAportes ? ' (exonerado)' : ''}</td><td class="num">${moneda(ce.salud)}</td></tr>
            <tr><td>Pensión empleador</td><td class="num">${moneda(ce.pension)}</td></tr>
            <tr><td>ARL riesgo ${esc(ce.riesgoArl)} (${pct(ce.tarifaArl)})</td><td class="num">${moneda(ce.arl)}</td></tr>
            <tr><td>Caja de compensación</td><td class="num">${moneda(ce.cajaCompensacion)}</td></tr>
            <tr><td>SENA / ICBF${ce.exoneradoAportes ? ' (exonerado)' : ''}</td><td class="num">${moneda(ce.sena + ce.icbf)}</td></tr>
          </tbody>
        </table>
        <table>
          <tbody>
            <tr><td>Provisión cesantías</td><td class="num">${moneda(ce.cesantias)}</td></tr>
            <tr><td>Intereses a las cesantías</td><td class="num">${moneda(ce.interesesCesantias)}</td></tr>
            <tr><td>Provisión prima</td><td class="num">${moneda(ce.prima)}</td></tr>
            <tr><td>Provisión vacaciones</td><td class="num">${moneda(ce.vacaciones)}</td></tr>
          </tbody>
          <tfoot><tr><td>Costo adicional total</td><td class="num">${moneda(ce.total)}</td></tr></tfoot>
        </table>
      </div>
    </div>

    <div class="tarjeta">
      <h2>Supuestos aplicados</h2>
      <table>
        <tbody>
          <tr><td>Horas extra contadas</td><td>${s.metodoExtras === 'semanal'
            ? `al superar la jornada máxima semanal de ${s.jornadaMaximaSemanal} h`
            : `al superar ${s.horasOrdinariasDia} h por turno`}</td></tr>
          <tr><td>Franja nocturna</td><td>${esc(s.franjaNocturna)}</td></tr>
          <tr><td>Recargo nocturno</td><td>${pct(s.recargoNocturno)}</td></tr>
          <tr><td>Recargo dominical / festivo</td><td>${pct(s.recargoDominicalFestivo)}</td></tr>
          <tr><td>Valor de la hora ordinaria</td><td>${moneda(s.valorHora)} (salario ÷ ${s.divisorHoras})</td></tr>
          <tr><td>Salario mínimo de referencia</td><td>${moneda(s.smlmv)}</td></tr>
          <tr><td>Auxilio de transporte mensual</td><td>${moneda(s.auxilioTransporteMensual)}</td></tr>
        </tbody>
      </table>
      <details class="legal">
        <summary>Cómo se calcula cada concepto</summary>
        <ul>
          <li>Las horas ordinarias diurnas ya están pagadas dentro del salario básico, por eso su valor aparece en cero.</li>
          <li>Recargo nocturno = horas × ${pct(s.recargoNocturno)} × valor hora.</li>
          <li>Recargo dominical/festivo = horas × ${pct(s.recargoDominicalFestivo)} × valor hora, y se suma al nocturno si la hora es de noche.</li>
          <li>Hora extra diurna = valor hora × 1.25; nocturna × 1.75; en dominical o festivo se les suma el recargo del día.</li>
          <li>Salud y pensión se calculan sobre el IBC, que no incluye el auxilio de transporte.</li>
        </ul>
      </details>
    </div>`;

  const btnGuardar = contenedor.querySelector('.btn-guardar');
  if (btnGuardar) btnGuardar.addEventListener('click', guardarLiquidacion);
  contenedor.querySelector('.btn-imprimir').addEventListener('click', () => window.print());
  contenedor.querySelector('.btn-csv').addEventListener('click', () => exportarCsv(r));
}

function exportarCsv(r) {
  if (!r) return;
  const filas = [
    ['Trabajador', r.empleado.nombre],
    ['Documento', r.empleado.documento],
    ['Cargo', r.empleado.cargo],
    ['Período', `${r.periodo.desde} a ${r.periodo.hasta}`],
    ['Salario base', r.empleado.salarioBase],
    ['Valor hora', r.supuestos.valorHora],
    [],
    ['Concepto', 'Horas', 'Factor', 'Valor'],
    ...r.conceptos.map((c) => [c.nombre, c.horas, c.factor, c.valor]),
    [],
    ['Salario básico', r.devengados.salarioBasico],
    ['Recargos', r.devengados.recargos],
    ['Horas extra', r.devengados.extras],
    ['Auxilio de transporte', r.devengados.auxilioTransporte],
    ['Total devengado', r.devengados.total],
    ['Salud', r.deducciones.salud],
    ['Pensión', r.deducciones.pension],
    ['Fondo de solidaridad', r.deducciones.fondoSolidaridad],
    ['Otras deducciones', r.deducciones.otras],
    ['Total deducciones', r.deducciones.total],
    ['NETO A PAGAR', r.netoAPagar],
  ];
  const csv = filas.map((f) => f.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `liquidacion_${r.periodo.desde}_${(r.empleado.nombre || 'empleado').replace(/\s+/g, '_')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/* ------------------------------------------------------------------ *
 * Empleados
 * ------------------------------------------------------------------ */

async function cargarEmpleados() {
  const empleados = await api('/api/empleados');
  estado.empleados = empleados;
  $('#tabla-empleados').innerHTML = empleados.length ? `
    <table>
      <thead><tr><th>Nombre</th><th>Cargo</th><th class="num">Salario</th><th>ARL</th><th>Extras</th><th></th></tr></thead>
      <tbody>${empleados.map((e) => `
        <tr>
          <td>${esc(e.nombre)}<br><small style="color:var(--texto-suave)">${esc(e.documento || '')}</small></td>
          <td>${esc(e.cargo || '—')}</td>
          <td class="num">${moneda(e.salario_base)}</td>
          <td>${esc(e.riesgo_arl)}</td>
          <td>${e.metodo_extras === 'diaria' ? `> ${e.horas_ordinarias_dia} h/turno` : 'semanal'}</td>
          <td class="num"><button class="peligro" data-borrar-empleado="${e.id}">Eliminar</button></td>
        </tr>`).join('')}
      </tbody>
    </table>` : '<p class="vacio">Todavía no hay empleados registrados.</p>';

  $$('[data-borrar-empleado]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('¿Eliminar este empleado?')) return;
    await api(`/api/empleados/${b.dataset.borrarEmpleado}`, { method: 'DELETE' });
    await cargarEmpleados();
    await cargarEmpleadosEnSelector();
  }));
}

async function guardarEmpleado(ev) {
  ev.preventDefault();
  try {
    await api('/api/empleados', {
      method: 'POST',
      cuerpo: {
        nombre: $('#emp-nombre').value,
        documento: $('#emp-documento').value,
        cargo: $('#emp-cargo').value,
        salario_base: Number($('#emp-salario').value),
        riesgo_arl: $('#emp-arl').value,
        metodo_extras: $('#emp-metodo').value,
        horas_ordinarias_dia: Number($('#emp-horas-dia').value),
      },
    });
    ev.target.reset();
    $('#emp-horas-dia').value = 8;
    await cargarEmpleados();
    await cargarEmpleadosEnSelector();
  } catch (e) {
    alert(e.message);
  }
}

/* ------------------------------------------------------------------ *
 * Parámetros
 * ------------------------------------------------------------------ */

function formatoValorParametro(p) {
  if (p.unidad === 'COP') return moneda(p.valor);
  if (p.unidad === 'porcentaje') return pct(p.valor);
  if (p.unidad === 'horas') return `${p.valor} h`;
  if (p.unidad === 'minutos_del_dia') {
    const h = String(Math.floor(p.valor / 60)).padStart(2, '0');
    const m = String(p.valor % 60).padStart(2, '0');
    return `${h}:${m}`;
  }
  return String(p.valor);
}

async function cargarParametros() {
  const fecha = $('#param-fecha').value || new Date().toISOString().slice(0, 10);
  $('#param-fecha').value = fecha;
  const datos = await api(`/api/parametros?fecha=${fecha}`);
  const vigentes = new Set(Object.values(datos.vigentes).map((v) => `${v.desde}`));

  $('#tabla-parametros').innerHTML = `
    <table>
      <thead><tr><th>Clave</th><th class="num">Valor</th><th>Vigencia</th><th>Fuente</th><th></th></tr></thead>
      <tbody>${datos.parametros.map((p) => {
        const esVigente = datos.vigentes[p.clave] && datos.vigentes[p.clave].desde === p.vigencia_desde;
        return `
        <tr style="${esVigente ? '' : 'opacity:.55'}">
          <td>${esc(p.clave)}${esVigente ? '<span class="etiqueta noche">vigente</span>' : ''}
              <br><small style="color:var(--texto-suave)">${esc(p.descripcion || '')}</small></td>
          <td class="num">${formatoValorParametro(p)}</td>
          <td>${p.vigencia_desde} → ${p.vigencia_hasta || 'sin fin'}</td>
          <td><small>${esc(p.fuente || '')}</small></td>
          <td class="num" style="white-space:nowrap">
            <button class="secundario" data-editar-parametro="${p.id}">Editar</button>
            <button class="peligro" data-borrar-parametro="${p.id}">×</button>
          </td>
        </tr>`;
      }).join('')}</tbody>
    </table>`;

  $$('[data-editar-parametro]').forEach((b) => b.addEventListener('click', () => {
    const p = datos.parametros.find((x) => String(x.id) === b.dataset.editarParametro);
    abrirFormParametro(p);
  }));
  $$('[data-borrar-parametro]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('¿Eliminar este parámetro? Si es el único vigente, el cálculo fallará hasta que cargues otro.')) return;
    await api(`/api/parametros/${b.dataset.borrarParametro}`, { method: 'DELETE' });
    await cargarParametros();
    await cargarConfiguracion();
  }));
  void vigentes;
}

function abrirFormParametro(p) {
  $('#form-parametro-tarjeta').hidden = false;
  $('#titulo-form-parametro').textContent = p ? `Editar «${p.clave}»` : 'Agregar parámetro';
  $('#par-id').value = p ? p.id : '';
  $('#par-clave').value = p ? p.clave : '';
  $('#par-valor').value = p ? p.valor : '';
  $('#par-unidad').value = p ? p.unidad : 'COP';
  $('#par-desde').value = p ? p.vigencia_desde : '';
  $('#par-hasta').value = p && p.vigencia_hasta ? p.vigencia_hasta : '';
  $('#par-descripcion').value = p ? p.descripcion || '' : '';
  $('#par-fuente').value = p ? p.fuente || '' : '';
  $('#form-parametro-tarjeta').scrollIntoView({ behavior: 'smooth' });
}

async function guardarParametro(ev) {
  ev.preventDefault();
  const id = $('#par-id').value;
  const cuerpo = {
    clave: $('#par-clave').value.trim(),
    valor: Number($('#par-valor').value),
    unidad: $('#par-unidad').value,
    vigencia_desde: $('#par-desde').value,
    vigencia_hasta: $('#par-hasta').value || null,
    descripcion: $('#par-descripcion').value,
    fuente: $('#par-fuente').value,
  };
  try {
    await api(id ? `/api/parametros/${id}` : '/api/parametros', { method: id ? 'PUT' : 'POST', cuerpo });
    $('#form-parametro-tarjeta').hidden = true;
    await cargarParametros();
    await cargarConfiguracion();
  } catch (e) {
    alert(e.message);
  }
}

/* ------------------------------------------------------------------ *
 * Festivos
 * ------------------------------------------------------------------ */

async function cargarFestivos() {
  const todos = await api('/api/festivos');
  const anios = [...new Set(todos.map((f) => f.fecha.slice(0, 4)))].sort();
  const seleccionado = $('#fes-anio').value || String(new Date().getFullYear());
  $('#fes-anio').innerHTML = anios.map((a) => `<option value="${a}">${a}</option>`).join('');
  $('#fes-anio').value = anios.includes(seleccionado) ? seleccionado : anios[anios.length - 1] || '';

  const delAnio = todos.filter((f) => f.fecha.startsWith($('#fes-anio').value));
  $('#tabla-festivos').innerHTML = delAnio.length ? `
    <table>
      <thead><tr><th>Fecha</th><th>Festivo</th><th></th></tr></thead>
      <tbody>${delAnio.map((f) => `
        <tr><td>${f.fecha}</td><td>${esc(f.nombre)}</td>
        <td class="num"><button class="peligro" data-borrar-festivo="${f.id}">×</button></td></tr>`).join('')}
      </tbody>
    </table>` : '<p class="vacio">No hay festivos cargados para ese año.</p>';

  $$('[data-borrar-festivo]').forEach((b) => b.addEventListener('click', async () => {
    await api(`/api/festivos/${b.dataset.borrarFestivo}`, { method: 'DELETE' });
    await cargarFestivos();
  }));
}

async function guardarFestivo(ev) {
  ev.preventDefault();
  try {
    await api('/api/festivos', { method: 'POST', cuerpo: { fecha: $('#fes-fecha').value, nombre: $('#fes-nombre').value } });
    ev.target.reset();
    await cargarFestivos();
  } catch (e) {
    alert(e.message);
  }
}

/* ------------------------------------------------------------------ *
 * Historial
 * ------------------------------------------------------------------ */

async function cargarHistorial() {
  const filas = await api('/api/liquidaciones');
  $('#tabla-historial').innerHTML = filas.length ? `
    <table>
      <thead><tr><th>#</th><th>Trabajador</th><th>Período</th><th class="num">Neto</th><th>Creada</th><th></th></tr></thead>
      <tbody>${filas.map((l) => `
        <tr>
          <td>${l.id}</td>
          <td>${esc(l.nombre_empleado || '—')}<br><small style="color:var(--texto-suave)">${esc(l.cargo || '')}</small></td>
          <td>${l.desde} → ${l.hasta}</td>
          <td class="num">${moneda(l.neto)}</td>
          <td><small>${esc(l.creado_en)}</small></td>
          <td class="num" style="white-space:nowrap">
            <button class="secundario" data-ver="${l.id}">Ver</button>
            <button class="peligro" data-borrar-liq="${l.id}">×</button>
          </td>
        </tr>`).join('')}
      </tbody>
    </table>` : '<p class="vacio">Todavía no has guardado liquidaciones.</p>';

  $$('[data-ver]').forEach((b) => b.addEventListener('click', async () => {
    const l = await api(`/api/liquidaciones/${b.dataset.ver}`);
    const contenedor = $('#detalle-historial');
    renderResultado(l.resultado, contenedor);
    contenedor.scrollIntoView({ behavior: 'smooth' });
  }));

  $$('[data-borrar-liq]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('¿Eliminar esta liquidación del historial?')) return;
    await api(`/api/liquidaciones/${b.dataset.borrarLiq}`, { method: 'DELETE' });
    $('#detalle-historial').innerHTML = '';
    await cargarHistorial();
  }));
}

/* ------------------------------------------------------------------ *
 * Arranque
 * ------------------------------------------------------------------ */

async function iniciar() {
  $('#pestanas').addEventListener('click', (ev) => {
    if (ev.target.dataset.vista) abrirVista(ev.target.dataset.vista);
  });

  inicializarPeriodo();
  await cargarConfiguracion();
  await cargarCatalogos();
  await cargarEmpleadosEnSelector();

  $('#in-salario').value = estado.configuracion.smlmv || '';
  $('#emp-salario').placeholder = estado.configuracion.smlmv || '';

  ['#in-anio', '#sel-mes', '#sel-quincena'].forEach((s) => $(s).addEventListener('change', cargarCalendario));
  $('#sel-empleado').addEventListener('change', aplicarEmpleadoSeleccionado);
  $('#sel-cargo').addEventListener('change', (ev) => {
    const opcion = ev.target.selectedOptions[0];
    if (opcion && opcion.dataset.arl) $('#sel-arl').value = opcion.dataset.arl;
  });
  $('#sel-metodo').addEventListener('change', alternarHorasDia);
  $('#programacion').addEventListener('change', manejarCambioProgramacion);
  $('#programacion').addEventListener('click', (ev) => {
    if (!ev.target.classList.contains('btn-libre')) return;
    const prog = programacionDe(ev.target.closest('.dia').dataset.fecha);
    prog.activo = false;
    prog.plantillaId = '';
    renderProgramacion();
  });
  $('#btn-aplicar-patron').addEventListener('click', aplicarPatron);
  $('#btn-limpiar').addEventListener('click', limpiarProgramacion);
  $('#btn-calcular').addEventListener('click', calcular);

  $('#form-empleado').addEventListener('submit', guardarEmpleado);
  $('#form-parametro').addEventListener('submit', guardarParametro);
  $('#btn-nuevo-parametro').addEventListener('click', () => abrirFormParametro(null));
  $('#btn-cancelar-parametro').addEventListener('click', () => { $('#form-parametro-tarjeta').hidden = true; });
  $('#param-fecha').addEventListener('change', cargarParametros);
  $('#form-festivo').addEventListener('submit', guardarFestivo);
  $('#fes-anio').addEventListener('change', cargarFestivos);

  await cargarCalendario();
}

iniciar().catch((e) => {
  document.querySelector('main').insertAdjacentHTML('afterbegin',
    `<div class="aviso error">No se pudo iniciar la aplicación: ${esc(e.message)}</div>`);
});
