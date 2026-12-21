// ============================================================
//  /api/casos-service-pack.js
//
//  Endpoint para que una empresa externa cargue los casos a
//  contactar para el Service Pack. Los casos entran al portal
//  como PENDIENTES, en la sección "Asignación de casos", y de ahí
//  los toma la asesora de citas.
//
//  La empresa NUNCA toca la base: manda un POST acá, este endpoint
//  valida y recién entonces escribe con la clave de servicio.
//
//  Variables de entorno necesarias en Vercel:
//    CASOS_API_KEY              ← NUEVA. La clave que se le da a la empresa.
//    SUPABASE_URL               ← ya existe
//    SUPABASE_SERVICE_ROLE_KEY  ← ya existe
//
//  Antes de usarlo hay que correr tsp-casos-api.sql (agrega la
//  columna id_externo que evita los duplicados).
//
//  MODO PRUEBA: agregando ?prueba=1 (o "prueba": true en el body)
//  hace TODO el control -validaciones, sucursales, duplicados- y
//  responde exactamente lo mismo, pero NO guarda nada. Sirve para
//  que la empresa pruebe la integración sin ensuciar el portal.
// ============================================================

export const config = { maxDuration: 60 };

const MAX_CASOS = 500;

// Sucursales válidas en el portal
const SUCURSALES = ["Roca", "Perticone", "Aguado", "Añelo", "Bariloche"];

// Cómo nombran ellos las sucursales vs cómo se llaman acá
const ALIAS_SUCURSAL = {
  casacentral: "Perticone",
  central: "Perticone",
  neuquen: "Perticone",
  nqn: "Perticone",
  generalroca: "Roca",
  roca: "Roca",
  aguado: "Aguado",
  anelo: "Añelo",
  bariloche: "Bariloche",
  sancarlosdebariloche: "Bariloche",
};

const norm = (s) =>
  String(s == null ? "" : s)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

function canonSucursal(valor) {
  const n = norm(valor);
  if (!n) return null;
  const exacta = SUCURSALES.find((s) => norm(s) === n);
  if (exacta) return exacta;
  return ALIAS_SUCURSAL[n] || null;
}

// Compara la clave sin filtrar su longitud por el tiempo de respuesta
function claveValida(recibida, esperada) {
  if (!recibida || !esperada) return false;
  const a = String(recibida), b = String(esperada);
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

// --- Supabase REST -------------------------------------------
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

async function sbInsert(filas) {
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/tsp_casos`, {
    method: "POST",
    headers: { ...sbHeaders(), Prefer: "return=representation" },
    body: JSON.stringify(filas),
  });
  const txt = await res.text();
  if (!res.ok) throw new Error(`alta ${res.status}: ${txt}`);
  try { return JSON.parse(txt); } catch { return []; }
}

// Lista para el filtro in.(...) de PostgREST
const listaIn = (vals) =>
  "(" + vals.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(",") + ")";

// --- Validación de cada caso ---------------------------------
function revisarCaso(c, i) {
  const faltan = [];
  const cliente  = String(c.cliente ?? c.nombre ?? c.nombre_cliente ?? "").trim();
  const dominio  = String(c.dominio ?? c.patente ?? "").trim().toUpperCase().replace(/\s+/g, "");
  const telefono = String(c.telefono ?? c.tel ?? c.celular ?? "").trim();
  const sucRaw   = c.sucursal ?? c.sede ?? "";

  if (!cliente)  faltan.push("cliente");
  if (!dominio)  faltan.push("dominio");
  if (!telefono) faltan.push("telefono");
  if (!String(sucRaw).trim()) faltan.push("sucursal");
  if (faltan.length) {
    return { error: `faltan datos obligatorios: ${faltan.join(", ")}`, indice: i };
  }

  const sucursal = canonSucursal(sucRaw);
  if (!sucursal) {
    return {
      error: `sucursal desconocida: "${String(sucRaw).trim()}". Valores aceptados: ${SUCURSALES.join(", ")} (o "Casa Central" por Perticone)`,
      indice: i,
    };
  }
  if (dominio.length < 5 || dominio.length > 10) {
    return { error: `dominio con formato raro: "${dominio}"`, indice: i };
  }

  // Lo que el asesor ve antes de llamar
  const vehiculo = String(c.vehiculo ?? c.modelo ?? "").trim();
  const derivacion = String(c.fecha_derivacion ?? c.derivacion ?? "").trim();
  const libres = String(c.observaciones ?? c.obs ?? "").trim();
  const observaciones =
    [vehiculo, derivacion ? `derivado ${derivacion}` : "", libres]
      .filter(Boolean).join(" · ") || null;

  const idExterno = String(c.id_externo ?? c.id ?? c.referencia ?? "").trim() || null;

  return {
    indice: i,
    id_externo: idExterno,
    fila: {
      cliente,
      dominio,
      sucursal,
      telefono,
      observaciones,
      estado: "pendiente",
      id_externo: idExterno,
    },
  };
}

// --- Handler --------------------------------------------------
export default async function handler(req, res) {
  // Ping de conectividad, para que puedan probar sin cargar nada
  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      servicio: "Casos Service Pack · Nippon Car",
      listo: true,
      como_usar: "POST con la clave en el header x-api-key",
      modo_prueba: "Agregar ?prueba=1 para validar sin guardar nada",
    });
  }
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Método no permitido. Usá POST." });
  }

  const key = req.query.key || req.headers["x-api-key"];
  if (!claveValida(key, process.env.CASOS_API_KEY)) {
    return res.status(401).json({ ok: false, error: "No autorizado" });
  }

  // Modo prueba: controla todo pero no guarda
  const esPrueba =
    req.query.prueba === "1" || req.query.prueba === "true" ||
    (req.body && typeof req.body === "object" && req.body.prueba === true);

  try {
    // Aceptamos {casos:[...]}, un array suelto o un solo objeto
    let body = req.body;
    if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = null; } }
    if (!body) return res.status(400).json({ ok: false, error: "Body vacío o no es JSON válido" });

    let entrada = Array.isArray(body) ? body
                : Array.isArray(body.casos) ? body.casos
                : Array.isArray(body.data) ? body.data
                : (body.cliente || body.patente || body.dominio) ? [body]
                : null;

    if (!entrada) {
      return res.status(400).json({
        ok: false,
        error: 'Esperaba {"casos":[...]} con al menos un caso',
      });
    }
    if (!entrada.length) {
      return res.status(400).json({ ok: false, error: "La lista de casos vino vacía" });
    }
    if (entrada.length > MAX_CASOS) {
      return res.status(400).json({
        ok: false,
        error: `Máximo ${MAX_CASOS} casos por llamada. Mandaste ${entrada.length}: partilo en tandas.`,
      });
    }

    // 1) Validar y normalizar
    const rechazados = [], validos = [];
    entrada.forEach((c, i) => {
      const r = revisarCaso(c && typeof c === "object" ? c : {}, i);
      if (r.error) rechazados.push({ indice: i, motivo: r.error });
      else validos.push(r);
    });

    // 2) Duplicados dentro del mismo envío
    const duplicados = [];
    const vistosId = new Set(), vistosDom = new Set();
    const candidatos = [];
    for (const v of validos) {
      const kid = v.id_externo ? "I" + norm(v.id_externo) : null;
      const kdom = norm(v.fila.dominio);
      if ((kid && vistosId.has(kid)) || vistosDom.has(kdom)) {
        duplicados.push({
          id_externo: v.id_externo, dominio: v.fila.dominio,
          motivo: "repetido dentro del mismo envío",
        });
        continue;
      }
      if (kid) vistosId.add(kid);
      vistosDom.add(kdom);
      candidatos.push(v);
    }

    // 3) Duplicados contra lo que ya está en el portal
    if (candidatos.length) {
      const ids = candidatos.map((v) => v.id_externo).filter(Boolean);
      const doms = candidatos.map((v) => v.fila.dominio);

      const yaId = new Set();
      if (ids.length) {
        const r = await sbGet(
          `tsp_casos?select=id_externo&id_externo=in.${encodeURIComponent(listaIn(ids))}`
        );
        r.forEach((x) => x.id_externo && yaId.add(norm(x.id_externo)));
      }

      // Por patente sólo bloqueamos si hay un caso ABIERTO. Si el anterior
      // ya se cerró, el cliente puede volver a ser contactado más adelante.
      const yaDom = new Set();
      const rd = await sbGet(
        `tsp_casos?select=dominio,estado&estado=in.(pendiente,tomado)&dominio=in.${encodeURIComponent(listaIn(doms))}`
      );
      rd.forEach((x) => x.dominio && yaDom.add(norm(x.dominio)));

      for (let i = candidatos.length - 1; i >= 0; i--) {
        const v = candidatos[i];
        const porId = v.id_externo && yaId.has(norm(v.id_externo));
        const porDom = yaDom.has(norm(v.fila.dominio));
        if (porId || porDom) {
          duplicados.push({
            id_externo: v.id_externo,
            dominio: v.fila.dominio,
            motivo: porId ? "ese id_externo ya fue cargado" : "ya hay un caso abierto para esa patente",
          });
          candidatos.splice(i, 1);
        }
      }
    }

    // 4) Alta
    let cargados = [];
    if (esPrueba) {
      // No se escribe nada: se informa qué habría entrado
      cargados = candidatos.map((v) => ({
        id_externo: v.id_externo, cliente: v.fila.cliente,
        dominio: v.fila.dominio, sucursal: v.fila.sucursal,
      }));
    } else if (candidatos.length) {
      const origen = String(req.query.origen || process.env.CASOS_API_ORIGEN || "Carga automática").slice(0, 60);
      const filas = candidatos.map((v) => ({ ...v.fila, creado_por: origen }));
      const nuevos = await sbInsert(filas);
      cargados = (nuevos || []).map((n) => ({
        id: n.id, id_externo: n.id_externo, cliente: n.cliente,
        dominio: n.dominio, sucursal: n.sucursal,
      }));
      if (!cargados.length) {
        cargados = candidatos.map((v) => ({
          id_externo: v.id_externo, cliente: v.fila.cliente,
          dominio: v.fila.dominio, sucursal: v.fila.sucursal,
        }));
      }
    }

    return res.status(200).json({
      ok: true,
      modo: esPrueba ? "prueba" : "real",
      aviso: esPrueba ? "MODO PRUEBA: no se guardó nada en el portal" : undefined,
      recibidos: entrada.length,
      cargados: cargados.length,
      duplicados: duplicados.length,
      rechazados: rechazados.length,
      detalle: { cargados, duplicados, rechazados },
    });
  } catch (err) {
    const msg = String(err && err.message ? err.message : err);
    // Ayuda concreta si todavía no se corrió el SQL
    if (/id_externo/.test(msg) && /column|columna/i.test(msg)) {
      return res.status(500).json({
        ok: false,
        error: "Falta la columna id_externo. Correr tsp-casos-api.sql en Supabase.",
      });
    }
    console.error("casos-service-pack:", msg);
    return res.status(500).json({ ok: false, error: "Error al procesar la carga" });
  }
}
