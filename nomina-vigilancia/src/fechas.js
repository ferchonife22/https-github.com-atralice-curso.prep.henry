'use strict';

/**
 * Utilidades de fecha/hora sin dependencias y sin zona horaria.
 * Todas las fechas se manejan como cadenas 'YYYY-MM-DD' y las horas como
 * minutos desde la medianoche, para evitar corrimientos por timezone.
 */

const MIN_DIA = 24 * 60;
const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

function esFechaValida(fecha) {
  return typeof fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fecha) && aEpochDia(fecha) !== null;
}

/** Días transcurridos desde 1970-01-01 (entero). */
function aEpochDia(fecha) {
  const [y, m, d] = fecha.split('-').map(Number);
  const ms = Date.UTC(y, m - 1, d);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return Math.round(ms / 86400000);
}

/** Inversa de aEpochDia. */
function aFecha(epochDia) {
  const dt = new Date(epochDia * 86400000);
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function sumarDias(fecha, n) {
  return aFecha(aEpochDia(fecha) + n);
}

/** 0 = domingo ... 6 = sábado */
function diaSemana(fecha) {
  return new Date(aEpochDia(fecha) * 86400000).getUTCDay();
}

function nombreDiaSemana(fecha) {
  return DIAS_SEMANA[diaSemana(fecha)];
}

function esDomingo(fecha) {
  return diaSemana(fecha) === 0;
}

/** Lunes de la semana a la que pertenece la fecha. */
function lunesDeLaSemana(fecha) {
  const dow = diaSemana(fecha);
  const retroceso = dow === 0 ? 6 : dow - 1;
  return sumarDias(fecha, -retroceso);
}

function diasDelMes(anio, mes) {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

/**
 * Rango de una quincena.
 * @param {number} anio
 * @param {number} mes 1-12
 * @param {1|2} quincena
 * @returns {{desde:string, hasta:string, diasCalendario:number, diasLiquidados:number}}
 *
 * diasLiquidados usa el mes comercial de 30 días (art. 134 CST y práctica de
 * nómina en Colombia): toda quincena se paga sobre 15 días, incluso en febrero
 * o en meses de 31 días.
 */
function rangoQuincena(anio, mes, quincena) {
  const ultimo = diasDelMes(anio, mes);
  const mm = String(mes).padStart(2, '0');
  const desde = quincena === 1 ? `${anio}-${mm}-01` : `${anio}-${mm}-16`;
  const hasta = quincena === 1 ? `${anio}-${mm}-15` : `${anio}-${mm}-${String(ultimo).padStart(2, '0')}`;
  const diasCalendario = aEpochDia(hasta) - aEpochDia(desde) + 1;
  return { desde, hasta, diasCalendario, diasLiquidados: 15 };
}

/** Lista de fechas 'YYYY-MM-DD' entre desde y hasta, inclusive. */
function rangoFechas(desde, hasta) {
  const out = [];
  for (let d = aEpochDia(desde); d <= aEpochDia(hasta); d++) out.push(aFecha(d));
  return out;
}

/** 'HH:MM' -> minutos desde medianoche. */
function horaAMinutos(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm).trim());
  if (!m) throw new Error(`Hora inválida: ${hhmm} (formato esperado HH:MM)`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) throw new Error(`Hora fuera de rango: ${hhmm}`);
  return h * 60 + min;
}

/** minutos desde medianoche -> 'HH:MM' (admite valores >= 1440). */
function minutosAHora(min) {
  const m = ((min % MIN_DIA) + MIN_DIA) % MIN_DIA;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

module.exports = {
  MIN_DIA,
  esFechaValida,
  aEpochDia,
  aFecha,
  sumarDias,
  diaSemana,
  nombreDiaSemana,
  esDomingo,
  lunesDeLaSemana,
  diasDelMes,
  rangoQuincena,
  rangoFechas,
  horaAMinutos,
  minutosAHora,
};
