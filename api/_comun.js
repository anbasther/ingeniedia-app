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
const MAX_REGISTROS = 5000; // tope de seguridad por lista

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

module.exports = { baseDeDatos, hoyEnChile, CLAVE_SUSCRIPCIONES, MAX_SUSCRIPCIONES, CLAVE_ULTIMO_AVISO,
                   CLAVES_OPINION, CLAVES_INTERACCIONES, TIPOS_INTERACCION, FECHA_VALIDA, cuerpo, agregar };
