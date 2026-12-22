// ============================================================
//  /api/casos-panel.js
//
//  La pantalla que ve la empresa externa para seguir sus casos.
//  Es una página web servida desde acá, no un archivo suelto en
//  la raíz del repo: así todo lo de la integración vive en api/.
//
//  Dirección:  https://nippon-prepull.vercel.app/api/casos-panel
//
//  No lleva ninguna clave adentro. Quien entra escribe la suya y
//  la página consulta /api/casos-service-pack-estado con ella.
//  Sin clave no muestra absolutamente nada.
//
//  Para cambiar el diseño o los textos se edita el HTML de abajo
//  y se vuelve a subir este archivo. No hay nada más que tocar.
// ============================================================

export const config = { maxDuration: 10 };

const PAGINA = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Casos Service Pack · Nippon Car</title>
<style>
  :root{
    color-scheme: light;
    --plane:#f9f9f9; --surface:#ffffff;
    --ink-1:#191919; --ink-2:#666666;
    --rule:#e7e7e7; --edge:rgba(11,11,11,0.10);
    --good:#0aac23; --warn:#fbb315; --info:#257de0; --quiet:#8a8a8a;
    --good-ink:#006c10;
    --r:10px;
  }
  @media (prefers-color-scheme: dark){
    :root{
      color-scheme: dark;
      --plane:#0b0b0b; --surface:#191919;
      --ink-1:#efefef; --ink-2:#9c9c9c;
      --rule:#303030; --edge:rgba(255,255,255,0.10);
      --good:#0aac23; --warn:#fbb315; --info:#338ced; --quiet:#9c9c9c;
      --good-ink:#53c556;
    }
  }
  *{box-sizing:border-box}
  body{margin:0;background:var(--plane);color:var(--ink-1);
       font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
  .wrap{max-width:1180px;margin:0 auto;padding:28px 20px 64px}
  h1{font-size:21px;margin:0 0 2px;font-weight:650;letter-spacing:-.01em}
  .sub{color:var(--ink-2);font-size:13.5px;margin:0}
  @media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
</style>
</head>
<body>
<div class="wrap">

<style>
  header.top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:22px;flex-wrap:wrap}
  .salir{background:none;border:1px solid var(--edge);color:var(--ink-2);border-radius:8px;
         padding:6px 11px;font-size:12.5px;cursor:pointer;font-family:inherit}
  .salir:hover{color:var(--ink-1);border-color:var(--ink-2)}
</style>
<header class="top">
  <div>
    <h1>Casos Service Pack</h1>
    <p class="sub">Estado de los casos derivados a Nippon Car</p>
  </div>
  <button class="salir" id="salir" hidden>Olvidar clave</button>
</header>

<style>
  .panel{background:var(--surface);border:1px solid var(--edge);border-radius:var(--r);padding:22px}
  .acceso{max-width:430px}
  .acceso h2{font-size:15px;margin:0 0 4px;font-weight:600}
  .acceso p{color:var(--ink-2);font-size:13px;margin:0 0 16px}
  label{display:block;font-size:12.5px;color:var(--ink-2);margin-bottom:5px}
  input[type=password],input[type=text],input[type=date],select{
    width:100%;padding:8px 10px;border:1px solid var(--edge);border-radius:8px;
    background:var(--surface);color:var(--ink-1);font:inherit;font-size:14px}
  input:focus,select:focus{outline:2px solid var(--info);outline-offset:-1px;border-color:transparent}
  .recordar{display:flex;align-items:center;gap:8px;margin:13px 0 17px;font-size:13px;color:var(--ink-2)}
  .recordar input{width:auto;margin:0}
  .btn{background:var(--ink-1);color:var(--surface);border:0;border-radius:8px;
       padding:9px 16px;font:inherit;font-size:14px;font-weight:550;cursor:pointer}
  .btn:hover{opacity:.88}
  .btn[disabled]{opacity:.5;cursor:default}
  .aviso{margin-top:13px;font-size:13px;color:#dc3c3d;display:none}
  .aviso.ver{display:block}
</style>
<section class="panel acceso" id="acceso">
  <h2>Acceso</h2>
  <p>Ingresá la clave de integración que les entregó Nippon Car.</p>
  <label for="clave">Clave</label>
  <input type="password" id="clave" autocomplete="off" spellcheck="false" placeholder="··································">
  <div class="recordar">
    <input type="checkbox" id="recordar">
    <label for="recordar" style="margin:0">Recordar en esta computadora</label>
  </div>
  <button class="btn" id="entrar">Entrar</button>
  <p class="aviso" id="aviso-acceso"></p>
</section>

<style>
  #tablero[hidden]{display:none}
  .filtros{display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap;margin-bottom:18px}
  .campo{display:flex;flex-direction:column;min-width:140px}
  .campo.ancho{flex:1;min-width:200px}
  .rango{display:flex;gap:6px}
  .rango button{background:var(--surface);border:1px solid var(--edge);color:var(--ink-2);
    border-radius:8px;padding:8px 11px;font:inherit;font-size:13px;cursor:pointer;white-space:nowrap}
  .rango button[aria-pressed=true]{border-color:var(--ink-1);color:var(--ink-1);font-weight:600}
</style>
<div id="tablero" hidden>

  <div class="filtros">
    <div class="campo">
      <label>Período</label>
      <div class="rango" id="rango">
        <button data-dias="7">7 días</button>
        <button data-dias="30" aria-pressed="true">30 días</button>
        <button data-dias="90">90 días</button>
        <button data-dias="0">Todo</button>
      </div>
    </div>
    <div class="campo">
      <label for="f-estado">Estado</label>
      <select id="f-estado">
        <option value="">Todos</option>
        <option value="pendiente">Pendientes</option>
        <option value="tomado">En gestión</option>
        <option value="cerrado">Cerrados</option>
      </select>
    </div>
    <div class="campo ancho">
      <label for="f-buscar">Buscar</label>
      <input type="text" id="f-buscar" placeholder="Cliente, patente, referencia o sucursal">
    </div>
    <button class="btn" id="actualizar">Actualizar</button>
  </div>

<style>
  .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(152px,1fr));gap:12px;margin-bottom:18px}
  .kpi{background:var(--surface);border:1px solid var(--edge);border-radius:var(--r);padding:14px 16px}
  .kpi .et{font-size:12px;color:var(--ink-2);margin-bottom:6px;display:flex;align-items:center;gap:6px}
  .kpi .vl{font-size:27px;font-weight:620;letter-spacing:-.02em;line-height:1.1}
  .kpi .pie{font-size:11.5px;color:var(--ink-2);margin-top:3px}
  .punto{width:8px;height:8px;border-radius:50%;flex:none}
  .barra{height:4px;border-radius:2px;background:var(--rule);margin-top:9px;overflow:hidden}
  .barra i{display:block;height:100%;background:var(--good);border-radius:2px}
</style>
  <div class="kpis" id="kpis"></div>

<style>
  .tabla-caja{background:var(--surface);border:1px solid var(--edge);border-radius:var(--r);overflow:hidden}
  .tabla-top{display:flex;justify-content:space-between;align-items:center;gap:12px;
             padding:13px 16px;border-bottom:1px solid var(--rule);flex-wrap:wrap}
  .tabla-top .cuenta{font-size:13px;color:var(--ink-2)}
  .desc{background:none;border:1px solid var(--edge);color:var(--ink-2);border-radius:8px;
        padding:6px 12px;font:inherit;font-size:13px;cursor:pointer}
  .desc:hover{color:var(--ink-1);border-color:var(--ink-2)}
  .scroll{overflow-x:auto}
  table{width:100%;border-collapse:collapse;font-size:13.5px}
  th{text-align:left;font-weight:600;color:var(--ink-2);font-size:12px;letter-spacing:.02em;
     text-transform:uppercase;padding:10px 16px;border-bottom:1px solid var(--rule);
     white-space:nowrap;cursor:pointer;user-select:none}
  th:hover{color:var(--ink-1)}
  th .fl{opacity:.45;font-size:10px}
  td{padding:11px 16px;border-bottom:1px solid var(--rule);vertical-align:top}
  tr:last-child td{border-bottom:0}
  .mono{font-variant-numeric:tabular-nums}
  .pat{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;letter-spacing:.03em}
  .chip{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;font-size:12.5px}
  .vacio{padding:46px 20px;text-align:center;color:var(--ink-2);font-size:14px}
  .cargando{padding:46px 20px;text-align:center;color:var(--ink-2);font-size:14px}
</style>
  <div class="tabla-caja">
    <div class="tabla-top">
      <span class="cuenta" id="cuenta">—</span>
      <button class="desc" id="bajar">Descargar para Excel</button>
    </div>
    <div class="scroll">
      <table>
        <thead><tr>
          <th data-col="id_externo">Referencia <span class="fl"></span></th>
          <th data-col="cliente">Cliente <span class="fl"></span></th>
          <th data-col="dominio">Patente <span class="fl"></span></th>
          <th data-col="sucursal">Sucursal <span class="fl"></span></th>
          <th data-col="estado">Estado <span class="fl"></span></th>
          <th data-col="resultado">Resultado <span class="fl"></span></th>
          <th data-col="recibido">Derivado <span class="fl">▼</span></th>
        </tr></thead>
        <tbody id="filas"></tbody>
      </table>
    </div>
  </div>

  <p class="sub" style="margin-top:14px">
    Solo se listan los casos derivados por API. Los que Nippon Car carga por su cuenta no aparecen acá.
  </p>
</div>

</div>

<script>
(function(){
  "use strict";

  var API   = "/api/casos-service-pack-estado";
  var LLAVE = "nc_casos_clave";

  var clave = "";
  var datos = [];
  var orden = { col: "recibido", desc: true };
  var dias  = 30;

  var $ = function(id){ return document.getElementById(id); };

  // --- Guardado local (puede no estar disponible) -----------
  function leerGuardada(){
    try { return localStorage.getItem(LLAVE) || ""; } catch(e){ return ""; }
  }
  function guardar(v){
    try { v ? localStorage.setItem(LLAVE, v) : localStorage.removeItem(LLAVE); } catch(e){}
  }

  // --- Formato ----------------------------------------------
  function fecha(iso){
    if(!iso) return "—";
    var d = new Date(iso);
    if(isNaN(d)) return "—";
    var p = function(n){ return String(n).padStart(2,"0"); };
    return p(d.getDate())+"/"+p(d.getMonth()+1)+"/"+String(d.getFullYear()).slice(2)+
           " "+p(d.getHours())+":"+p(d.getMinutes());
  }
  function esc(s){
    return String(s==null?"":s).replace(/[&<>"]/g, function(c){
      return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];
    });
  }
  function desdeDias(n){
    var d = new Date(Date.now() - n*86400000);
    return d.toISOString().slice(0,10);
  }

  // Cada estado lleva punto + palabra: el color nunca va solo.
  var ESTADOS = {
    pendiente: { txt:"Pendiente",  color:"var(--warn)" },
    tomado:    { txt:"En gestión", color:"var(--info)" },
    cerrado:   { txt:"Cerrado",    color:"var(--quiet)" }
  };

  function chipEstado(e){
    var m = ESTADOS[e] || { txt: e||"—", color:"var(--quiet)" };
    return '<span class="chip"><span class="punto" style="background:'+m.color+'"></span>'+esc(m.txt)+'</span>';
  }
  function chipResultado(c){
    if(c.estado !== "cerrado") return '<span style="color:var(--ink-2)">—</span>';
    if(c.resultado === "tomo")
      return '<span class="chip"><span class="punto" style="background:var(--good)"></span>'+
             '<span style="color:var(--good-ink);font-weight:600">Contrató</span></span>';
    if(c.resultado === "no_tomo")
      return '<span class="chip"><span class="punto" style="background:var(--quiet)"></span>No contrató</span>';
    return '<span style="color:var(--ink-2)">Sin dato</span>';
  }

  // --- Consulta ---------------------------------------------
  function consultar(){
    var qs = ["limite=500"];
    if(dias > 0) qs.push("desde="+desdeDias(dias));
    else         qs.push("desde=2000-01-01");
    var est = $("f-estado").value;
    if(est) qs.push("estado="+est);

    $("filas").innerHTML = '<tr><td colspan="7" class="cargando">Consultando…</td></tr>';
    $("actualizar").disabled = true;

    return fetch(API+"?"+qs.join("&"), { headers: { "x-api-key": clave } })
      .then(function(r){
        return r.json().catch(function(){ return { ok:false, error:"Respuesta ilegible del servidor" }; })
                .then(function(j){ return { status:r.status, cuerpo:j }; });
      })
      .then(function(r){
        $("actualizar").disabled = false;
        if(r.status === 401){ salir("La clave no es correcta."); return; }
        if(!r.cuerpo || r.cuerpo.ok !== true){
          $("filas").innerHTML = '<tr><td colspan="7" class="vacio">'+
            esc((r.cuerpo && r.cuerpo.error) || "No se pudo consultar.")+'</td></tr>';
          return;
        }
        datos = r.cuerpo.casos || [];
        pintar();
      })
      .catch(function(){
        $("actualizar").disabled = false;
        $("filas").innerHTML = '<tr><td colspan="7" class="vacio">'+
          'No se pudo conectar. Revisá la conexión y volvé a intentar.</td></tr>';
      });
  }

  // --- Pintado ----------------------------------------------
  function filtradas(){
    var q = $("f-buscar").value.trim().toLowerCase();
    var l = datos.slice();
    if(q){
      l = l.filter(function(c){
        return [c.id_externo,c.cliente,c.dominio,c.sucursal].some(function(v){
          return String(v||"").toLowerCase().indexOf(q) !== -1;
        });
      });
    }
    var col = orden.col, dir = orden.desc ? -1 : 1;
    l.sort(function(a,b){
      var x = a[col], y = b[col];
      if(x == null) return 1;
      if(y == null) return -1;
      return x > y ? dir : x < y ? -dir : 0;
    });
    return l;
  }

  function pintar(){
    var l = filtradas();

    var r = { pendiente:0, tomado:0, cerrado:0, tomo:0, no_tomo:0 };
    l.forEach(function(c){
      if(r[c.estado] !== undefined) r[c.estado]++;
      if(c.resultado === "tomo") r.tomo++;
      if(c.resultado === "no_tomo") r.no_tomo++;
    });
    var resueltos = r.tomo + r.no_tomo;
    var conv = resueltos ? Math.round(r.tomo*100/resueltos) : null;

    $("kpis").innerHTML =
      tile("Derivados", l.length, "en el período elegido", null, null) +
      tile("Pendientes", r.pendiente, "sin tomar todavía", "var(--warn)", null) +
      tile("En gestión", r.tomado, "con asesora asignada", "var(--info)", null) +
      tile("Contrataron", r.tomo, "cerrados con venta", "var(--good)", null) +
      tile("No contrataron", r.no_tomo, "cerrados sin venta", "var(--quiet)", null) +
      tile("Conversión", conv==null ? "—" : conv+"%",
           resueltos ? r.tomo+" de "+resueltos+" cerrados" : "sin casos cerrados",
           null, conv);

    $("cuenta").textContent = l.length === 0 ? "Sin casos"
      : l.length === 1 ? "1 caso" : l.length+" casos";

    if(!l.length){
      $("filas").innerHTML = '<tr><td colspan="7" class="vacio">'+
        'No hay casos para este filtro.</td></tr>';
      marcarOrden();
      return;
    }

    $("filas").innerHTML = l.map(function(c){
      return "<tr>"+
        '<td class="pat">'+esc(c.id_externo||"—")+"</td>"+
        "<td>"+esc(c.cliente)+"</td>"+
        '<td class="pat">'+esc(c.dominio)+"</td>"+
        "<td>"+esc(c.sucursal)+"</td>"+
        "<td>"+chipEstado(c.estado)+"</td>"+
        "<td>"+chipResultado(c)+"</td>"+
        '<td class="mono" style="color:var(--ink-2);white-space:nowrap">'+fecha(c.recibido)+"</td>"+
      "</tr>";
    }).join("");
    marcarOrden();
  }

  function tile(et, vl, pie, color, barra){
    return '<div class="kpi"><div class="et">'+
      (color ? '<span class="punto" style="background:'+color+'"></span>' : "")+
      esc(et)+'</div><div class="vl">'+esc(vl)+'</div>'+
      (barra!=null ? '<div class="barra"><i style="width:'+barra+'%"></i></div>' : "")+
      '<div class="pie">'+esc(pie)+"</div></div>";
  }

  function marcarOrden(){
    [].forEach.call(document.querySelectorAll("th[data-col]"), function(th){
      th.querySelector(".fl").textContent =
        th.dataset.col === orden.col ? (orden.desc ? "▼" : "▲") : "";
    });
  }

  // --- Descarga ---------------------------------------------
  function bajar(){
    var l = filtradas();
    if(!l.length) return;
    var cab = ["Referencia","Cliente","Patente","Sucursal","Estado","Resultado","Derivado","Actualizado"];
    var txt = function(c){
      return [
        c.id_externo||"", c.cliente||"", c.dominio||"", c.sucursal||"",
        (ESTADOS[c.estado]||{}).txt || c.estado || "",
        c.estado!=="cerrado" ? "" : c.resultado==="tomo" ? "Contrató"
          : c.resultado==="no_tomo" ? "No contrató" : "",
        fecha(c.recibido), fecha(c.actualizado)
      ];
    };
    var celda = function(v){ return '"'+String(v).replace(/"/g,'""')+'"'; };
    var cuerpo = [cab].concat(l.map(txt))
      .map(function(f){ return f.map(celda).join(";"); }).join("\\r\\n");

    // BOM para que Excel en español abra los acentos bien
    var blob = new Blob(["\\ufeff"+cuerpo], { type:"text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "casos-service-pack-"+new Date().toISOString().slice(0,10)+".csv";
    document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }

  // --- Entrar y salir ---------------------------------------
  function entrar(){
    var v = $("clave").value.trim();
    if(!v){ error("Escribí la clave."); return; }
    clave = v;
    if($("recordar").checked) guardar(v);
    $("acceso").hidden = true;
    $("tablero").hidden = false;
    $("salir").hidden = false;
    consultar();
  }
  function salir(msg){
    clave = ""; datos = [];
    guardar("");
    $("tablero").hidden = true;
    $("salir").hidden = true;
    $("acceso").hidden = false;
    $("clave").value = "";
    if(msg) error(msg); else error("");
    $("clave").focus();
  }
  function error(m){
    var e = $("aviso-acceso");
    e.textContent = m || "";
    e.classList.toggle("ver", !!m);
  }

  // --- Eventos ----------------------------------------------
  $("entrar").addEventListener("click", entrar);
  $("clave").addEventListener("keydown", function(e){ if(e.key === "Enter") entrar(); });
  $("salir").addEventListener("click", function(){ salir(""); });
  $("actualizar").addEventListener("click", consultar);
  $("f-estado").addEventListener("change", consultar);
  $("f-buscar").addEventListener("input", pintar);
  $("bajar").addEventListener("click", bajar);

  $("rango").addEventListener("click", function(e){
    var b = e.target.closest("button[data-dias]");
    if(!b) return;
    dias = parseInt(b.dataset.dias, 10);
    [].forEach.call(this.querySelectorAll("button"), function(x){
      x.setAttribute("aria-pressed", x === b ? "true" : "false");
    });
    consultar();
  });

  document.querySelector("thead").addEventListener("click", function(e){
    var th = e.target.closest("th[data-col]");
    if(!th) return;
    var c = th.dataset.col;
    if(orden.col === c) orden.desc = !orden.desc;
    else { orden.col = c; orden.desc = (c === "recibido"); }
    pintar();
  });

  // --- Arranque ---------------------------------------------
  var g = leerGuardada();
  if(g){
    $("clave").value = g;
    $("recordar").checked = true;
    entrar();
  } else {
    $("clave").focus();
  }
})();
</script>
</body>
</html>
`;

export default function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET");
    return res.status(405).end("Metodo no permitido");
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (req.method === "HEAD") return res.status(200).end();
  return res.status(200).end(PAGINA);
}
