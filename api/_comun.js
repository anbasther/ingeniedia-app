// Funciones compartidas por las rutas de /api. El guion bajo del nombre
// hace que Vercel no lo publique como ruta.
const { Redis } = require("@upstash/redis");

// Todas las suscripciones viven en un solo hash: endpoint → suscripción (JSON).
const CLAVE_SUSCRIPCIONES = "ingeniedia:suscripciones";
const MAX_SUSCRIPCIONES = 20000; // tope de seguridad (v1.0.1: subido desde 500 para el lanzamiento público)
// Último resultado de cada aviso programado, para revisarlo en /resultados.
const CLAVE_ULTIMO_AVISO = "ingeniedia:ultimo-aviso";

function baseDeDatos() {
  // Acepta los nombres de variables que crea la integración de Upstash en Vercel.
  const url   = process.env.UPSTASH_REDIS_REST_URL   || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new Error("Falta conectar la base de datos (Upstash) en Vercel.");
  return new Redis({ url, token });
}

// v1.0.2 · Recorre todas las suscripciones de a poco (HSCAN de 500 en 500) y las
// procesa en lotes de 50 envíos a la vez. Antes se leían todas de una vez
// (HGETALL), lo que con miles de teléfonos supera el tamaño máximo de respuesta
// de Upstash, y se enviaban todas al mismo tiempo.
async function recorrerSuscripciones(db, fn, { lote = 50 } = {}) {
  const vistos = new Set();
  let cursor = "0";
  do {
    const [sig, campos] = await db.hscan(CLAVE_SUSCRIPCIONES, cursor, { count: 500 });
    const pares = [];
    for (let i = 0; i + 1 < campos.length; i += 2) {
      const endpoint = String(campos[i]);
      if (vistos.has(endpoint)) continue;        // HSCAN puede repetir un campo
      vistos.add(endpoint);
      const v = campos[i + 1];
      try { pares.push([endpoint, typeof v === "string" ? JSON.parse(v) : v]); } catch {}
    }
    for (let i = 0; i < pares.length; i += lote)
      await Promise.all(pares.slice(i, i + lote).map(([e, s]) => fn(e, s)));
    cursor = String(sig);
  } while (cursor !== "0");
}

// Fecha de hoy en Chile, AAAA-MM-DD, sin importar la zona del servidor.
function hoyEnChile(fecha = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(fecha);
}

// Opiniones de la etapa de prueba. Son anónimas: solo texto, fecha y artículo.
// Lo enviado desde la app con ?simular (pruebas del docente) va a claves aparte,
// para no mezclarlo con lo que envían los probadores.
const CLAVES_OPINION = {
  comentarios: { real: "ingeniedia:comentarios", simulada: "ingeniedia:comentarios-simulados" },
  encuesta:    { real: "ingeniedia:encuesta",    simulada: "ingeniedia:encuesta-simulada" },
  sondeo:      { real: "ingeniedia:sondeo",      simulada: "ingeniedia:sondeo-simulado" },
  piloto:      { real: "ingeniedia:encuesta-piloto", simulada: "ingeniedia:encuesta-piloto-simulada" }, // v0.7.1
};
const MAX_REGISTROS = 50000; // tope de seguridad por lista (v1.0.2: subido desde 5000 para el lanzamiento público)

// Conteos anónimos por artículo (v0.6.3): un hash con campos "AAAA-MM-DD:tipo".
// Solo números, sin ningún dato del teléfono ni de la persona.
const CLAVES_INTERACCIONES = { real: "ingeniedia:interacciones", simulada: "ingeniedia:interacciones-simuladas" };
const TIPOS_INTERACCION = ["lectura", "me-gusta", "no-me-gusta", "quiz-correcta", "quiz-incorrecta"];

const FECHA_VALIDA = /^\d{4}-\d{2}-\d{2}$/;

// Cuerpo de la petición como objeto, venga como texto o ya interpretado.
function cuerpo(req) {
  if (typeof req.body === "string") { try { return JSON.parse(req.body || "{}"); } catch { return {}; } }
  return req.body || {};
}

// Agrega un registro al final de una lista, respetando el tope.
async function agregar(db, clave, registro) {
  if ((await db.llen(clave)) >= MAX_REGISTROS) return false;
  await db.rpush(clave, JSON.stringify(registro));
  return true;
}

module.exports = { baseDeDatos, hoyEnChile, CLAVE_SUSCRIPCIONES, MAX_SUSCRIPCIONES, CLAVE_ULTIMO_AVISO, recorrerSuscripciones,
                   CLAVES_OPINION, CLAVES_INTERACCIONES, TIPOS_INTERACCION, FECHA_VALIDA, cuerpo, agregar };
