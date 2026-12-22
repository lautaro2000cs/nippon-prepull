// ============================================================
//  /api/casos-service-pack-estado.js
//
//  La contracara de /api/casos-service-pack: acá la empresa
//  externa PREGUNTA cómo quedó cada caso que mandó.
//
//  Es de solo lectura. No crea, no modifica y no borra nada.
//
//  Devuelve únicamente los casos que entraron por API (los que
//  tienen id_externo). Los casos que carga a mano la gente de
//  citas no se exponen acá.
//
//  Tampoco se exponen los datos internos: quién lo tomó, los
//  comentarios de seguimiento ni el teléfono. Solo en qué estado
//  quedó y si el cliente contrató o no.
//
//  Variables de entorno (las mismas que ya usa el otro endpoint):
//    CASOS_API_KEY
//    SUPABASE_URL
//    SUPABASE_SERVICE_ROLE_KEY
// ============================================================

export const config = { maxDuration: 30 };

const MAX_IDS    = 200;   // ids por consulta
const LIMITE_DEF = 100;   // casos devueltos si no piden otra cosa
const LIMITE_MAX = 500;
const DIAS_DEF   = 30;    // ventana si no mandan ids ni fechas

// Zona horaria de la concesionaria. Las fechas que mandan se
// interpretan como día argentino, no UTC.
const TZ = "-03:00";

// ── Clave ────────────────────────────────────────────────────
// Comparación sin filtrar la longitud por el tiempo de respuesta
function claveValida(recibida, esperada) {
  if (!recibida || !esperada) return false;
  const a = String(recibida), b = String(esperada);
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

// ── Supabase REST ────────────────────────────────────────────
function sbHeaders() {
  return {
    apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: "Bearer " + process.env.SUPABASE_SERVICE_ROLE_KEY,
    "Content-Type": "application/json",
  };
}

async function sbGet(query) {
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${query}`, {
    method: "GET",
    headers: sbHeaders(),
  });
  if (!res.ok) throw new Error(`consulta ${res.status}: ${await res.text()}`);
  return res.json();
}

const listaIn = (vals) =>
  "(" + vals.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(",") + ")";

// ── Cómo se le explica cada estado a quien consulta ──────────
const TEXTO_ESTADO = {
  pendiente: "Recibido. Todavía no lo tomó ninguna asesora.",
  tomado:    "Una asesora lo está gestionando.",
  cerrado:   "Gestión terminada.",
};

const TEXTO_RESULTADO = {
  tomo:    "El cliente contrató el Service Pack.",
  no_tomo: "El cliente no lo contrató.",
};

function salida(c) {
  const cerrado = c.estado === "cerrado";
  return {
    id_externo:      c.id_externo,
    cliente:         c.cliente,
    dominio:         c.dominio,
    sucursal:        c.sucursal,
    estado:          c.estado,
    estado_texto:    TEXTO_ESTADO[c.estado] || c.estado,
    resultado:       cerrado ? (c.resultado || null) : null,
    resultado_texto: cerrado ? (TEXTO_RESULTADO[c.resultado] || null) : null,
    recibido:        c.creado_en,
    actualizado:     c.actualizado_en || c.creado_en,
  };
}

// ── Parámetros ───────────────────────────────────────────────
const esFecha = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "").trim());

function leerIds(v) {
  if (v == null) return [];
  const crudo = Array.isArray(v) ? v : String(v).split(",");
  const vistos = new Set();
  const ids = [];
  for (const x of crudo) {
    const t = String(x).trim();
    if (!t || vistos.has(t)) continue;
    vistos.add(t);
    ids.push(t);
  }
  return ids;
}

function haceDias(n) {
  const d = new Date(Date.now() - n * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

// ── Handler ──────────────────────────────────────────────────
export default async function handler(req, res) {
  // Permite que una página web consulte este endpoint desde el
  // navegador. Sigue haciendo falta la clave: sin ella es 401.
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "x-api-key, content-type");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Vary", "Origin");
  if (req.method === "OPTIONS") return res.status(204).end();

  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({
      ok: false,
      error: "Usá GET. POST sirve solo si la lista de id_externo es muy larga.",
    });
  }

  const key = req.headers["x-api-key"] || req.query.key;
  if (!claveValida(key, process.env.CASOS_API_KEY)) {
    return res.status(401).json({
      ok: false,
      error: "No autorizado: falta la clave o es incorrecta",
    });
  }

  try {
    // Los parámetros pueden venir por URL o, en un POST, en el body
    let body = req.body;
    if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = null; } }
    const p = (body && typeof body === "object" && !Array.isArray(body))
      ? { ...req.query, ...body }
      : req.query;

    const ids = leerIds(p.id_externo ?? p.ids ?? p.id);
    if (ids.length > MAX_IDS) {
      return res.status(400).json({
        ok: false,
        error: `Máximo ${MAX_IDS} id_externo por consulta. Mandaste ${ids.length}: partila en tandas.`,
      });
    }

    const desde = p.desde ? String(p.desde).trim() : null;
    const hasta = p.hasta ? String(p.hasta).trim() : null;
    if (desde && !esFecha(desde)) {
      return res.status(400).json({ ok: false, error: 'desde tiene que ser una fecha AAAA-MM-DD' });
    }
    if (hasta && !esFecha(hasta)) {
      return res.status(400).json({ ok: false, error: 'hasta tiene que ser una fecha AAAA-MM-DD' });
    }

    const estado = p.estado ? String(p.estado).trim().toLowerCase() : null;
    if (estado && !["pendiente", "tomado", "cerrado"].includes(estado)) {
      return res.status(400).json({
        ok: false,
        error: `estado desconocido: "${estado}". Valores: pendiente, tomado, cerrado`,
      });
    }

    let limite = parseInt(p.limite ?? p.limit, 10);
    if (!Number.isFinite(limite) || limite < 1) limite = LIMITE_DEF;
    if (limite > LIMITE_MAX) limite = LIMITE_MAX;

    // ── Armado de la consulta ────────────────────────────────
    const campos = "id_externo,cliente,dominio,sucursal,estado,resultado,creado_en,actualizado_en";
    const partes = [
      `select=${campos}`,
      "id_externo=not.is.null",       // solo lo que entró por API
      "order=creado_en.desc",
      `limit=${limite}`,
    ];

    if (ids.length) {
      partes.push(`id_externo=in.${encodeURIComponent(listaIn(ids))}`);
    } else {
      // Sin ids, se acota por fecha para no barrer la tabla entera
      const d = desde || haceDias(DIAS_DEF);
      partes.push(`creado_en=gte.${encodeURIComponent(`${d}T00:00:00${TZ}`)}`);
    }
    if (hasta) {
      partes.push(`creado_en=lte.${encodeURIComponent(`${hasta}T23:59:59.999${TZ}`)}`);
    }
    if (estado) partes.push(`estado=eq.${estado}`);

    const filas = await sbGet(`tsp_casos?${partes.join("&")}`);
    const casos = (filas || []).map(salida);

    // Qué pidieron y no apareció
    const encontrados = new Set(casos.map((c) => String(c.id_externo)));
    const noEncontrados = ids.filter((x) => !encontrados.has(x));

    // Resumen rápido, para no tener que contar del lado de ellos
    const resumen = { pendiente: 0, tomado: 0, cerrado: 0, tomo: 0, no_tomo: 0 };
    for (const c of casos) {
      if (resumen[c.estado] !== undefined) resumen[c.estado]++;
      if (c.resultado === "tomo") resumen.tomo++;
      if (c.resultado === "no_tomo") resumen.no_tomo++;
    }

    const respuesta = {
      ok: true,
      devueltos: casos.length,
      resumen,
      casos,
    };

    if (ids.length) {
      respuesta.consultados = ids.length;
      respuesta.no_encontrados = noEncontrados;
    } else {
      respuesta.desde = desde || haceDias(DIAS_DEF);
      if (hasta) respuesta.hasta = hasta;
      if (casos.length === limite) {
        respuesta.aviso = `Se alcanzó el límite de ${limite}. Acotá el rango de fechas o subí "limite" para ver el resto.`;
      }
    }

    return res.status(200).json(respuesta);
  } catch (err) {
    const msg = String(err && err.message ? err.message : err);
    if (/id_externo/.test(msg) && /column|columna|does not exist/i.test(msg)) {
      return res.status(500).json({
        ok: false,
        error: "Falta la columna id_externo en la base. Hay que correr tsp-casos-api.sql.",
      });
    }
    return res.status(500).json({ ok: false, error: `Error del servidor: ${msg}` });
  }
}
