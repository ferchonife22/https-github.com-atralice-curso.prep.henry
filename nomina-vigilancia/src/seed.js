'use strict';

/**
 * Datos base que se cargan la primera vez que se crea la base de datos.
 *
 * TODO valor legal vive aquí y luego en la tabla `parametros`, con vigencia
 * por fecha y editable desde la interfaz. El motor de cálculo no conoce
 * ninguna cifra: si el Gobierno cambia el mínimo o un recargo, se edita el
 * parámetro (o se agrega uno nuevo con su vigencia) y listo.
 *
 * ⚠️ VERIFICA las cifras de 2026 (salario mínimo y auxilio de transporte)
 * contra el decreto oficial antes de usar la app en producción: se cargan
 * como punto de partida editable, no como fuente de verdad.
 */

const parametros = [
  // --- Salario mínimo y auxilio de transporte ---
  { clave: 'smlmv', valor: 1423500, unidad: 'COP', vigencia_desde: '2025-01-01', vigencia_hasta: '2025-12-31',
    descripcion: 'Salario mínimo legal mensual vigente 2025', fuente: 'Decreto 1572 de 2024' },
  { clave: 'smlmv', valor: 1580085, unidad: 'COP', vigencia_desde: '2026-01-01', vigencia_hasta: null,
    descripcion: 'Salario mínimo legal mensual vigente 2026 (VERIFICAR contra el decreto oficial)', fuente: 'Decreto de salario mínimo 2026' },
  { clave: 'auxilio_transporte', valor: 200000, unidad: 'COP', vigencia_desde: '2025-01-01', vigencia_hasta: '2025-12-31',
    descripcion: 'Auxilio de transporte mensual 2025', fuente: 'Decreto 1573 de 2024' },
  { clave: 'auxilio_transporte', valor: 222000, unidad: 'COP', vigencia_desde: '2026-01-01', vigencia_hasta: null,
    descripcion: 'Auxilio de transporte mensual 2026 (VERIFICAR contra el decreto oficial)', fuente: 'Decreto de auxilio de transporte 2026' },
  { clave: 'tope_auxilio_smlmv', valor: 2, unidad: 'smlmv', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Tope de salario, en SMLMV, para tener derecho al auxilio de transporte', fuente: 'Ley 15 de 1959' },

  // --- Jornada ---
  { clave: 'divisor_horas_mes', valor: 240, unidad: 'horas', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Divisor para hallar el valor de la hora ordinaria (mes comercial de 30 días x 8 horas). La reducción de la jornada semanal no reduce el salario ni cambia este divisor.', fuente: 'Práctica de nómina / Concepto MinTrabajo' },
  { clave: 'jornada_max_semanal', valor: 47, unidad: 'horas', vigencia_desde: '2024-07-15', vigencia_hasta: '2025-07-14',
    descripcion: 'Jornada máxima semanal', fuente: 'Ley 2101 de 2021' },
  { clave: 'jornada_max_semanal', valor: 46, unidad: 'horas', vigencia_desde: '2025-07-15', vigencia_hasta: '2026-07-14',
    descripcion: 'Jornada máxima semanal', fuente: 'Ley 2101 de 2021' },
  { clave: 'jornada_max_semanal', valor: 44, unidad: 'horas', vigencia_desde: '2026-07-15', vigencia_hasta: '2027-07-14',
    descripcion: 'Jornada máxima semanal', fuente: 'Ley 2101 de 2021' },
  { clave: 'jornada_max_semanal', valor: 42, unidad: 'horas', vigencia_desde: '2027-07-15', vigencia_hasta: null,
    descripcion: 'Jornada máxima semanal', fuente: 'Ley 2101 de 2021' },
  { clave: 'inicio_jornada_nocturna', valor: 1320, unidad: 'minutos_del_dia', vigencia_desde: '2003-01-01', vigencia_hasta: '2025-12-24',
    descripcion: 'La jornada nocturna empezaba a las 22:00', fuente: 'Ley 789 de 2002' },
  { clave: 'inicio_jornada_nocturna', valor: 1140, unidad: 'minutos_del_dia', vigencia_desde: '2025-12-25', vigencia_hasta: null,
    descripcion: 'La jornada nocturna empieza a las 19:00', fuente: 'Ley 2466 de 2025 (reforma laboral)' },
  { clave: 'fin_jornada_nocturna', valor: 360, unidad: 'minutos_del_dia', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'La jornada nocturna termina a las 06:00', fuente: 'CST art. 160' },

  // --- Recargos ---
  { clave: 'recargo_nocturno', valor: 0.35, unidad: 'porcentaje', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Recargo por trabajo nocturno sobre la hora ordinaria (35%)', fuente: 'CST art. 168' },
  { clave: 'recargo_dominical_festivo', valor: 0.75, unidad: 'porcentaje', vigencia_desde: '2003-01-01', vigencia_hasta: '2025-06-30',
    descripcion: 'Recargo por trabajo en dominical o festivo (75%)', fuente: 'Ley 789 de 2002' },
  { clave: 'recargo_dominical_festivo', valor: 0.80, unidad: 'porcentaje', vigencia_desde: '2025-07-01', vigencia_hasta: '2026-06-30',
    descripcion: 'Recargo por trabajo en dominical o festivo (80%)', fuente: 'Ley 2466 de 2025' },
  { clave: 'recargo_dominical_festivo', valor: 0.90, unidad: 'porcentaje', vigencia_desde: '2026-07-01', vigencia_hasta: '2027-06-30',
    descripcion: 'Recargo por trabajo en dominical o festivo (90%)', fuente: 'Ley 2466 de 2025' },
  { clave: 'recargo_dominical_festivo', valor: 1.00, unidad: 'porcentaje', vigencia_desde: '2027-07-01', vigencia_hasta: null,
    descripcion: 'Recargo por trabajo en dominical o festivo (100%)', fuente: 'Ley 2466 de 2025' },
  { clave: 'factor_extra_diurna', valor: 0.25, unidad: 'porcentaje', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Recargo de la hora extra diurna (25% sobre la hora ordinaria)', fuente: 'CST art. 168' },
  { clave: 'factor_extra_nocturna', valor: 0.75, unidad: 'porcentaje', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Recargo de la hora extra nocturna (75% sobre la hora ordinaria)', fuente: 'CST art. 168' },

  // --- Aportes del trabajador (deducciones de nómina) ---
  { clave: 'aporte_salud_empleado', valor: 0.04, unidad: 'porcentaje', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Aporte a salud a cargo del trabajador', fuente: 'Ley 100 de 1993' },
  { clave: 'aporte_pension_empleado', valor: 0.04, unidad: 'porcentaje', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Aporte a pensión a cargo del trabajador', fuente: 'Ley 100 de 1993' },

  // --- Costo del empleador (informativo) ---
  { clave: 'aporte_salud_empleador', valor: 0.085, unidad: 'porcentaje', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Aporte a salud a cargo del empleador (no aplica si hay exoneración del art. 114-1 ET)', fuente: 'Ley 100 de 1993' },
  { clave: 'aporte_pension_empleador', valor: 0.12, unidad: 'porcentaje', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Aporte a pensión a cargo del empleador', fuente: 'Ley 100 de 1993' },
  { clave: 'caja_compensacion', valor: 0.04, unidad: 'porcentaje', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Aporte a caja de compensación familiar', fuente: 'Ley 21 de 1982' },
  { clave: 'aporte_sena', valor: 0.005, unidad: 'porcentaje', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Aporte al SENA (exonerado por art. 114-1 ET bajo 10 SMLMV)', fuente: 'Ley 21 de 1982' },
  { clave: 'aporte_icbf', valor: 0.03, unidad: 'porcentaje', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Aporte al ICBF (exonerado por art. 114-1 ET bajo 10 SMLMV)', fuente: 'Ley 89 de 1988' },
  { clave: 'arl_riesgo_I', valor: 0.00522, unidad: 'porcentaje', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Tarifa ARL riesgo I', fuente: 'Decreto 1772 de 1994' },
  { clave: 'arl_riesgo_II', valor: 0.01044, unidad: 'porcentaje', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Tarifa ARL riesgo II', fuente: 'Decreto 1772 de 1994' },
  { clave: 'arl_riesgo_III', valor: 0.02436, unidad: 'porcentaje', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Tarifa ARL riesgo III', fuente: 'Decreto 1772 de 1994' },
  { clave: 'arl_riesgo_IV', valor: 0.0435, unidad: 'porcentaje', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Tarifa ARL riesgo IV (clase habitual de la vigilancia privada)', fuente: 'Decreto 1772 de 1994' },
  { clave: 'arl_riesgo_V', valor: 0.0696, unidad: 'porcentaje', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Tarifa ARL riesgo V', fuente: 'Decreto 1772 de 1994' },
  { clave: 'prov_cesantias', valor: 0.0833, unidad: 'porcentaje', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Provisión de cesantías', fuente: 'CST art. 249' },
  { clave: 'prov_intereses_cesantias', valor: 0.12, unidad: 'porcentaje', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Intereses anuales sobre cesantías (12% sobre el valor de las cesantías)', fuente: 'Ley 52 de 1975' },
  { clave: 'prov_prima', valor: 0.0833, unidad: 'porcentaje', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Provisión de prima de servicios', fuente: 'CST art. 306' },
  { clave: 'prov_vacaciones', valor: 0.0417, unidad: 'porcentaje', vigencia_desde: '2000-01-01', vigencia_hasta: null,
    descripcion: 'Provisión de vacaciones (15 días hábiles por año)', fuente: 'CST art. 186' },
];

/**
 * Festivos de Colombia 2026 (Ley 51 de 1983, "Ley Emiliani": los festivos
 * trasladables se corren al lunes siguiente).
 * Para otros años se agregan desde la pestaña Festivos o por API.
 */
const festivos = [
  { fecha: '2026-01-01', nombre: 'Año Nuevo' },
  { fecha: '2026-01-12', nombre: 'Día de los Reyes Magos (trasladado)' },
  { fecha: '2026-03-23', nombre: 'Día de San José (trasladado)' },
  { fecha: '2026-04-02', nombre: 'Jueves Santo' },
  { fecha: '2026-04-03', nombre: 'Viernes Santo' },
  { fecha: '2026-05-01', nombre: 'Día del Trabajo' },
  { fecha: '2026-05-18', nombre: 'Ascensión del Señor (trasladado)' },
  { fecha: '2026-06-08', nombre: 'Corpus Christi (trasladado)' },
  { fecha: '2026-06-15', nombre: 'Sagrado Corazón de Jesús (trasladado)' },
  { fecha: '2026-06-29', nombre: 'San Pedro y San Pablo' },
  { fecha: '2026-07-20', nombre: 'Día de la Independencia' },
  { fecha: '2026-08-07', nombre: 'Batalla de Boyacá' },
  { fecha: '2026-08-17', nombre: 'La Asunción de la Virgen (trasladado)' },
  { fecha: '2026-10-12', nombre: 'Día de la Raza (trasladado)' },
  { fecha: '2026-11-02', nombre: 'Todos los Santos (trasladado)' },
  { fecha: '2026-11-16', nombre: 'Independencia de Cartagena (trasladado)' },
  { fecha: '2026-12-08', nombre: 'Día de la Inmaculada Concepción' },
  { fecha: '2026-12-25', nombre: 'Navidad' },
];

/** Cargos típicos del sector de vigilancia y seguridad privada. */
const cargos = [
  { nombre: 'Guarda de seguridad', descripcion: 'Vigilante de puesto fijo, con o sin arma', riesgo_arl: 'IV', salario_sugerido: null },
  { nombre: 'Guarda de seguridad con arma', descripcion: 'Vigilante armado', riesgo_arl: 'V', salario_sugerido: null },
  { nombre: 'Supervisor de seguridad', descripcion: 'Supervisa varios puestos y rondas', riesgo_arl: 'IV', salario_sugerido: null },
  { nombre: 'Escolta', descripcion: 'Protección de personas o mercancías', riesgo_arl: 'V', salario_sugerido: null },
  { nombre: 'Operador de medios tecnológicos', descripcion: 'Central de monitoreo / CCTV', riesgo_arl: 'III', salario_sugerido: null },
  { nombre: 'Coordinador de operaciones', descripcion: 'Programación de turnos y personal', riesgo_arl: 'III', salario_sugerido: null },
  { nombre: 'Personal administrativo', descripcion: 'Oficina', riesgo_arl: 'I', salario_sugerido: null },
];

/** Plantillas de turno frecuentes en la programación de vigilancia. */
const plantillas = [
  { nombre: 'Diurno 12 h (06:00-18:00)', hora_inicio: '06:00', duracion_horas: 12, descripcion: 'Turno 12x12 diurno' },
  { nombre: 'Nocturno 12 h (18:00-06:00)', hora_inicio: '18:00', duracion_horas: 12, descripcion: 'Turno 12x12 nocturno' },
  { nombre: 'Diurno 12 h (07:00-19:00)', hora_inicio: '07:00', duracion_horas: 12, descripcion: 'Turno 12x12 diurno' },
  { nombre: 'Nocturno 12 h (19:00-07:00)', hora_inicio: '19:00', duracion_horas: 12, descripcion: 'Turno 12x12 nocturno' },
  { nombre: 'Mañana 8 h (06:00-14:00)', hora_inicio: '06:00', duracion_horas: 8, descripcion: 'Turno 3x8' },
  { nombre: 'Tarde 8 h (14:00-22:00)', hora_inicio: '14:00', duracion_horas: 8, descripcion: 'Turno 3x8' },
  { nombre: 'Noche 8 h (22:00-06:00)', hora_inicio: '22:00', duracion_horas: 8, descripcion: 'Turno 3x8' },
  { nombre: 'Turno 24 h (06:00-06:00)', hora_inicio: '06:00', duracion_horas: 24, descripcion: 'Puesto 24 horas' },
];

module.exports = { SEED: { parametros, festivos, cargos, plantillas } };
