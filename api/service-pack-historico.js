// ============================================================
//  /api/service-pack-historico.js
//
//  Histórico de contratos de Service Pack.
//
//  Para qué: antes de ofrecerle un Service Pack a un cliente,
//  saber si ese auto ya tiene uno. Lee tsp_contratos, que es
//  donde Nippon Car registra las ventas, sin importar si salieron
//  de un caso derivado, de citas o del mostrador.
//
//  OJO: esto NO es lo mismo que /api/casos-service-pack-estado.
//  Aquel devuelve el estado de los casos a contactar; este
//  devuelve los contratos vendidos.
//
//  Es de solo lectura. No crea, no modifica y no borra nada.
//
//  Dos formas de usarlo:
//    · por patente   → ?dominio=AB123CD,AF209IO   (hasta 200)
//    · el histórico  → sin dominio, paginado con ?pagina=
//
//  No se exponen las observaciones internas ni quién cargó el
//  contrato: son notas del equipo de Nippon Car.
//
//  Variables de entorno (las mismas que los otros endpoints):
//    CASOS_API_KEY
//    SUPABASE_URL
//    SUPABASE_SERVICE_ROLE_KEY
// ============================================================

export const config = { maxDuration: 30 };

const MAX_DOMINIOS = 200;
const LIMITE_DEF   = 200;
const LIMITE_MAX   = 1000;

const TZ = "-03:00";

// ── Clave ────────────────────────────────────────────────────
function claveValida(recibida, esperada) {
  if (!recibida || !esperada) return false;
  const a = String(recibida), b = String(esperada);
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

// ── Supabase REST ────────────────────────────────────────────
function sbHeaders(extra) {
  return Object.assign({
    apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: "Bearer " + process.env.SUPABASE_SERVICE_ROLE_KEY,
    "Content-Type": "application/json",
  }, extra || {});
}

// Devuelve las filas y, si se pidió, cuántas hay en total.
// El total viene en el header Content-Range, con formato "0-199/1284".
async function sbGet(query, conTotal) {
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${query}`, {
    method: "GET",
    headers: sbHeaders(conTotal ? { Prefer: "count=exact" } : null),
  });
  if (!res.ok) throw new Error(`consulta ${res.status}: ${await res.text()}`);
  const filas = await res.json();

  let total = null;
  const rango = res.headers.get("content-range");
  if (rango) {
    const t = String(rango).split("/")[1];
    if (t && t !== "*") total = parseInt(t, 10);
  }
  return { filas, total };
}

const listaIn = (vals) =>
  "(" + vals.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(",") + ")";

// ── Parámetros ───────────────────────────────────────────────
const esFecha = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "").trim());

function leerDominios(v) {
  if (v == null) return [];
  const crudo = Array.isArray(v) ? v : String(v).split(",");
  const vistos = new Set();
  const salida = [];
  for (const x of crudo) {
    const t = String(x).trim().toUpperCase().replace(/\s+/g, "");
    if (!t || vistos.has(t)) continue;
    vistos.add(t);
    salida.push(t);
  }
  return salida;
}

// ── Armado de la respuesta ───────────────────────────────────
function salida(c) {
  const servicios = Array.isArray(c.tsp_servicios) ? c.tsp_servicios : [];
  // "cantidad" es lo pactado; los servicios son las filas que existen.
  const incluidos = Number.isFinite(c.cantidad) ? c.cantidad
                  : (servicios.length || null);
  const usados    = servicios.filter((s) => s && s.realizado).length;
  const restantes = incluidos == null ? null : Math.max(0, incluidos - usados);

  return {
    cliente:              c.cliente,
    dominio:              c.dominio,
    chasis:               c.chasis || null,
    modelo:               c.modelo || null,
    sucursal:             c.sucursal || null,
    fecha_contrato:       c.fecha_contrato || null,
    servicios_incluidos:  incluidos,
    servicios_usados:     usados,
    servicios_restantes:  restantes,
    // Lo que de verdad importa antes de pasar un precio
    tiene_pack:           true,
    pack_con_saldo:       restantes == null ? null : restantes > 0,
  };
}

// ── Handler ──────────────────────────────────────────────────
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "x-api-key, content-type");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Vary", "Origin");
  if (req.method === "OPTIONS") return res.status(204).end();

  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({
      ok: false,
      error: "Usá GET. POST sirve solo si la lista de dominios es muy larga.",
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
    let body = req.body;
    if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = null; } }
    const p = (body && typeof body === "object" && !Array.isArray(body))
      ? { ...req.query, ...body }
      : req.query;

    const dominios = leerDominios(p.dominio ?? p.dominios ?? p.patente);
    if (dominios.length > MAX_DOMINIOS) {
      return res.status(400).json({
        ok: false,
        error: `Máximo ${MAX_DOMINIOS} dominios por consulta. Mandaste ${dominios.length}: partila en tandas.`,
      });
    }

    const desde = p.desde ? String(p.desde).trim() : null;
    const hasta = p.hasta ? String(p.hasta).trim() : null;
    if (desde && !esFecha(desde)) {
      return res.status(400).json({ ok: false, error: "desde tiene que ser una fecha AAAA-MM-DD" });
    }
    if (hasta && !esFecha(hasta)) {
      return res.status(400).json({ ok: false, error: "hasta tiene que ser una fecha AAAA-MM-DD" });
    }

    let limite = parseInt(p.limite ?? p.limit, 10);
    if (!Number.isFinite(limite) || limite < 1) limite = LIMITE_DEF;
    if (limite > LIMITE_MAX) limite = LIMITE_MAX;

    let pagina = parseInt(p.pagina ?? p.page, 10);
    if (!Number.isFinite(pagina) || pagina < 0) pagina = 0;

    // ── Consulta ─────────────────────────────────────────────
    const campos = "cliente,dominio,chasis,modelo,sucursal,fecha_contrato,cantidad,tsp_servicios(realizado)";
    const partes = [
      `select=${encodeURIComponent(campos)}`,
      "order=fecha_contrato.desc",
    ];

    if (dominios.length) {
      // Consulta puntual: traemos los pedidos, sin paginar
      partes.push(`dominio=in.${encodeURIComponent(listaIn(dominios))}`);
      partes.push(`limit=${MAX_DOMINIOS}`);
    } else {
      // Histórico: paginado
      partes.push(`limit=${limite}`);
      partes.push(`offset=${pagina * limite}`);
      if (desde) partes.push(`fecha_contrato=gte.${encodeURIComponent(desde)}`);
      if (hasta) partes.push(`fecha_contrato=lte.${encodeURIComponent(hasta)}`);
      if (p.sucursal) partes.push(`sucursal=eq.${encodeURIComponent(String(p.sucursal).trim())}`);
    }

    const { filas, total } = await sbGet(
      `tsp_contratos?${partes.join("&")}`,
      !dominios.length
    );

    const contratos = (filas || []).map(salida);

    const resumen = {
      contratos: contratos.length,
      con_saldo: contratos.filter((c) => c.pack_con_saldo === true).length,
      terminados: contratos.filter((c) => c.pack_con_saldo === false).length,
    };

    const respuesta = { ok: true, devueltos: contratos.length, resumen, contratos };

    if (dominios.length) {
      // Qué patentes preguntaron y no tienen contrato: esas SÍ se pueden
      // contactar con precio.
      const hallados = new Set(contratos.map((c) => String(c.dominio || "").toUpperCase()));
      respuesta.consultados = dominios.length;
      respuesta.sin_pack = dominios.filter((d) => !hallados.has(d));
    } else {
      respuesta.total = total;
      respuesta.pagina = pagina;
      respuesta.por_pagina = limite;
      if (total != null) {
        respuesta.paginas = Math.ceil(total / limite);
        if ((pagina + 1) * limite < total) {
          respuesta.siguiente = `?pagina=${pagina + 1}&limite=${limite}`;
        }
      }
      if (desde) respuesta.desde = desde;
      if (hasta) respuesta.hasta = hasta;
    }

    return res.status(200).json(respuesta);
  } catch (err) {
    const msg = String(err && err.message ? err.message : err);
    if (/tsp_contratos|tsp_servicios/.test(msg) && /relation|does not exist|schema/i.test(msg)) {
      return res.status(500).json({
        ok: false,
        error: "No se encuentra la tabla de contratos. Revisar el módulo Service Pack del portal.",
      });
    }
    return res.status(500).json({ ok: false, error: `Error del servidor: ${msg}` });
  }
}
