// Ruta del programa de cada alumno (/ruta/<id>). El contenido (las pantallas, en HTML) vive en la ficha del
// alumno en Notion "Admisión Expansión · Alumnos", dentro de un bloque de código HTML; así la historia de
// cada alumno no queda en el repositorio, que es público. Lo que el alumno escribe se guarda en la misma
// ficha: "Ruta (no editar)" (para la página) y "Ruta · respuestas" (para leer en Notion).
// Variable en Vercel: NOTION_TOKEN (con la base conectada).
//   GET  ?id=<id>                    → { nombre, contenido, datos }
//   GET  ?id=<id>&existe=1           → { existe }
//   POST { id, cambios, resumen }    → guarda solo lo que cambió
//   POST { id, enviar: true, respuestas, ... } → además marca "Ruta enviada" con la fecha y crea, dentro de la
//        página del alumno, la página "🧭 Ruta de su programa" con sus respuestas (como los formularios de AION).
//        Si vuelve a enviar, esa página se reemplaza por la nueva.
const ADMISION = "41d37f977de6817abd9fd93296d62b3e";
const DATOS = "Ruta (no editar)";
const RESUMEN = "Ruta · respuestas";
const ENVIADA = "Ruta enviada";
const MAX_JSON = 150000;
const PAGINA = "🧭 Ruta de su programa";

async function notion(metodo, ruta, cuerpo) {
  const r = await fetch(`https://api.notion.com/v1/${ruta}`, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${process.env.NOTION_TOKEN}`,
      "Notion-Version": "2022-06-28",
      "Content-Type": "application/json",
    },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const datos = await r.json().catch(() => ({}));
  if (r.status === 404 || r.status === 400) return null;
  if (!r.ok) throw new Error(`Notion ${r.status} ${datos.code || ""} ${datos.message || ""}`);
  return datos;
}

const texto = (rich) => (rich || []).map((t) => t.plain_text).join("");
// Notion guarda hasta 2000 caracteres por trozo y 100 trozos por propiedad
const trozos = (s) => {
  const out = [];
  for (let i = 0; i < s.length && out.length < 100; i += 1900) out.push({ text: { content: s.slice(i, i + 1900) } });
  return out;
};

async function ficha(id) {
  if (!/^[0-9a-f]{32}$/.test(id || "")) return null;
  const p = await notion("GET", `pages/${id}`);
  if (!p || p.archived || (p.parent?.database_id || "").replace(/-/g, "") !== ADMISION) return null;
  return p;
}

// El primer bloque de código HTML de la página es el contenido de su ruta. Puede estar suelto o adentro de un
// desplegable ("⚙️ Contenido de la ruta (no tocar)"); no se entra en subpáginas.
async function contenido(id, nivel = 0) {
  let cursor;
  const anidados = [];
  do {
    const r = await notion("GET", `blocks/${id}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ""}`);
    if (!r) return "";
    for (const b of r.results) {
      if (b.type === "code" && b.code.language === "html") return texto(b.code.rich_text);
      if (b.has_children && b.type !== "child_page" && b.type !== "child_database") anidados.push(b.id);
    }
    cursor = r.has_more ? r.next_cursor : null;
  } while (cursor);
  if (nivel < 2) {
    for (const hijo of anidados) {
      const html = await contenido(hijo, nivel + 1);
      if (html) return html;
    }
  }
  return "";
}

// ---------- Página de respuestas (dentro de la página del alumno) ----------
const negrita = (t) => ({ type: "text", text: { content: t }, annotations: { bold: true } });
const plano = (t) => {
  const out = [];
  for (let i = 0; i < t.length; i += 1900) out.push({ type: "text", text: { content: t.slice(i, i + 1900) } });
  return out;
};
const bloque = (tipo, rich) => ({ object: "block", type: tipo, [tipo]: { rich_text: rich } });

function validarRespuestas(r) {
  if (!Array.isArray(r) || r.length > 40) return null;
  const limpio = [];
  for (const paso of r) {
    if (!paso || typeof paso.titulo !== "string" || !Array.isArray(paso.items) || paso.items.length > 60) return null;
    const items = [];
    for (const it of paso.items) {
      if (!it || typeof it.label !== "string" || typeof it.valor !== "string") return null;
      if (it.valor.trim()) items.push({ label: it.label.trim().slice(0, 200), valor: it.valor.trim().slice(0, 8000) });
    }
    if (items.length) limpio.push({ titulo: paso.titulo.trim().slice(0, 200), items });
  }
  return limpio;
}

async function crearPagina(id, nombre, respuestas, cuando) {
  // La versión anterior (si la hay) va a la papelera de Notion: queda una sola, la última enviada
  let cursor;
  do {
    const r = await notion("GET", `blocks/${id}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ""}`);
    if (!r) break;
    for (const b of r.results) {
      if (b.type === "child_page" && b.child_page.title.startsWith(PAGINA)) await notion("PATCH", `pages/${b.id}`, { archived: true });
    }
    cursor = r.has_more ? r.next_cursor : null;
  } while (cursor);

  const fecha = new Date(cuando).toLocaleString("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });
  const bloques = [
    bloque("heading_2", plano(PAGINA)),
    bloque("paragraph", [{ type: "text", text: { content: `${nombre ? `${nombre} · ` : ""}enviada el ${fecha} (hora de Colombia)` }, annotations: { italic: true } }]),
  ];
  respuestas.forEach((paso) => {
    bloques.push(bloque("heading_3", plano(paso.titulo)));
    paso.items.forEach((it) => bloques.push(bloque("paragraph", [negrita(`${it.label}: `), ...plano(it.valor)])));
  });
  if (respuestas.length === 0) bloques.push(bloque("paragraph", plano("(todavía no hay respuestas)")));

  const pagina = await notion("POST", "pages", {
    parent: { page_id: id },
    properties: { title: { title: [{ text: { content: PAGINA } }] } },
    children: bloques.slice(0, 100),
  });
  for (let i = 100; pagina && i < bloques.length; i += 100) {
    await notion("PATCH", `blocks/${pagina.id}/children`, { children: bloques.slice(i, i + 100) });
  }
}

function leerDatos(p) {
  try {
    const d = JSON.parse(texto(p.properties[DATOS]?.rich_text));
    return d && typeof d === "object" && !Array.isArray(d) ? d : {};
  } catch {
    return {};
  }
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ ok: false });
  }
  if (!process.env.NOTION_TOKEN) return res.status(503).json({ ok: false });

  const b = (req.method === "GET" ? req.query : req.body) || {};
  try {
    const p = await ficha(String(b.id || ""));
    if (!p) return res.status(404).json({ ok: false });

    if (req.method === "GET") {
      const html = await contenido(b.id);
      if (b.existe) return res.status(200).json({ existe: Boolean(html) });
      if (!html) return res.status(404).json({ ok: false });
      const nombre = texto(p.properties.Nombre?.title).trim();
      return res.status(200).json({ nombre, contenido: html, datos: leerDatos(p), enviada: p.properties[ENVIADA]?.date?.start || "" });
    }

    // Guardar: se mezclan los cambios con lo que ya había (si dos personas escriben, cada campo queda con lo último)
    const cambios = b.cambios ?? {};
    if (typeof cambios !== "object" || Array.isArray(cambios)) return res.status(400).json({ ok: false });
    const claves = Object.keys(cambios);
    if ((!claves.length && b.enviar !== true) || claves.length > 200) return res.status(400).json({ ok: false });
    const datos = leerDatos(p);
    for (const k of claves) {
      const v = cambios[k];
      if (!/^[a-z0-9_]{1,40}$/i.test(k) || (typeof v !== "string" && v !== null) || (v && v.length > 8000)) {
        return res.status(400).json({ ok: false });
      }
      if (v === null) delete datos[k];
      else datos[k] = v;
    }
    datos._t = Date.now();
    const json = JSON.stringify(datos);
    if (json.length > MAX_JSON) return res.status(413).json({ ok: false });

    const properties = { [DATOS]: { rich_text: trozos(json) } };
    if (typeof b.resumen === "string") properties[RESUMEN] = { rich_text: trozos(b.resumen.slice(0, 180000)) };
    const enviada = b.enviar === true ? new Date().toISOString() : "";
    if (enviada) properties[ENVIADA] = { date: { start: enviada } };
    if (enviada) {
      const respuestas = validarRespuestas(b.respuestas ?? []);
      if (!respuestas) return res.status(400).json({ ok: false });
      await crearPagina(b.id, texto(p.properties.Nombre?.title).trim(), respuestas, enviada);
    }
    await notion("PATCH", `pages/${b.id}`, { properties });
    return res.status(200).json({ ok: true, ...(enviada && { enviada }) });
  } catch (e) {
    console.error("ruta", e.message);
    return res.status(502).json({ ok: false });
  }
};
