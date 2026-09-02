'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { abrir } = require('./src/db');
const { crearApi } = require('./src/api');

const PUERTO = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLICO = path.join(__dirname, 'public');

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function responderJson(res, estado, datos) {
  const cuerpo = JSON.stringify(datos, null, 2);
  res.writeHead(estado, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(cuerpo),
  });
  res.end(cuerpo);
}

function leerCuerpo(req, limite = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const trozos = [];
    let total = 0;
    req.on('data', (t) => {
      total += t.length;
      if (total > limite) {
        reject(new Error('El cuerpo de la petición es demasiado grande.'));
        req.destroy();
        return;
      }
      trozos.push(t);
    });
    req.on('end', () => {
      const texto = Buffer.concat(trozos).toString('utf8');
      if (!texto) return resolve({});
      try {
        resolve(JSON.parse(texto));
      } catch (e) {
        reject(new Error('El cuerpo de la petición no es JSON válido.'));
      }
    });
    req.on('error', reject);
  });
}

function servirEstatico(req, res, ruta) {
  const relativa = ruta === '/' ? 'index.html' : decodeURIComponent(ruta).replace(/^\/+/, '');
  const destino = path.join(PUBLICO, relativa);
  // Evita salir del directorio público con rutas tipo ../../etc/passwd
  if (!destino.startsWith(PUBLICO + path.sep) && destino !== path.join(PUBLICO, 'index.html')) {
    res.writeHead(403).end('Acceso denegado');
    return;
  }
  fs.readFile(destino, (err, datos) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('No encontrado');
      return;
    }
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(destino)] || 'application/octet-stream' });
    res.end(datos);
  });
}

function crearServidor(db) {
  const api = crearApi(db);

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const ruta = url.pathname;

    if (!ruta.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return responderJson(res, 405, { error: 'Método no permitido' });
      }
      return servirEstatico(req, res, ruta);
    }

    let cuerpo = {};
    if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
      try {
        cuerpo = await leerCuerpo(req);
      } catch (e) {
        return responderJson(res, 400, { error: e.message });
      }
    }

    const query = Object.fromEntries(url.searchParams.entries());
    const salida = api.despachar(req.method, ruta, query, cuerpo);
    if (!salida) return responderJson(res, 404, { error: `Ruta no encontrada: ${ruta}` });
    return responderJson(res, salida.estado, salida.cuerpo);
  });
}

if (require.main === module) {
  const db = abrir();
  const servidor = crearServidor(db);
  servidor.listen(PUERTO, HOST, () => {
    console.log(`\n  Calculadora de nómina — vigilancia y seguridad privada`);
    console.log(`  Escuchando en http://localhost:${PUERTO}\n`);
  });
  const cerrar = () => {
    servidor.close(() => {
      db.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', cerrar);
  process.on('SIGTERM', cerrar);
}

module.exports = { crearServidor };
