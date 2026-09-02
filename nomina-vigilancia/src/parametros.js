'use strict';

const { aEpochDia } = require('./fechas');

/**
 * Resolutor de parámetros legales con vigencias.
 * Recibe filas planas { clave, valor, vigencia_desde, vigencia_hasta } y
 * devuelve el valor aplicable en una fecha determinada.
 *
 * Esto es lo que permite que una misma liquidación use, por ejemplo, el
 * recargo dominical del 80% hasta el 30/06/2026 y del 90% desde el 01/07/2026
 * sin tocar una sola línea de código.
 */
class Parametros {
  constructor(filas) {
    this.porClave = new Map();
    for (const f of filas) {
      if (!this.porClave.has(f.clave)) this.porClave.set(f.clave, []);
      this.porClave.get(f.clave).push({
        valor: Number(f.valor),
        desde: f.vigencia_desde,
        hasta: f.vigencia_hasta || null,
        unidad: f.unidad || null,
        fuente: f.fuente || null,
      });
    }
    for (const lista of this.porClave.values()) {
      lista.sort((a, b) => aEpochDia(b.desde) - aEpochDia(a.desde));
    }
  }

  /** Registro vigente de `clave` en `fecha`, o null. */
  registro(clave, fecha) {
    const lista = this.porClave.get(clave);
    if (!lista) return null;
    const dia = aEpochDia(fecha);
    for (const r of lista) {
      if (aEpochDia(r.desde) <= dia && (!r.hasta || dia <= aEpochDia(r.hasta))) return r;
    }
    return null;
  }

  /** Valor numérico vigente. Lanza si el parámetro no existe para esa fecha. */
  valor(clave, fecha) {
    const r = this.registro(clave, fecha);
    if (!r) throw new Error(`No hay parámetro "${clave}" vigente en ${fecha}. Configúralo en la pestaña Parámetros.`);
    return r.valor;
  }

  /** Valor con respaldo si no existe vigencia (para parámetros opcionales). */
  valorOpcional(clave, fecha, respaldo) {
    const r = this.registro(clave, fecha);
    return r ? r.valor : respaldo;
  }

  claves() {
    return [...this.porClave.keys()].sort();
  }
}

module.exports = { Parametros };
