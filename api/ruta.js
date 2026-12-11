// Ruta del programa de cada alumno (/ruta/<id>). El contenido (las pantallas, en HTML) vive en la ficha del
// alumno en Notion "Admisión Expansión · Alumnos", dentro de un bloque de código HTML; así la historia de
// cada alumno no queda en el repositorio, que es público. Lo que el alumno escribe se guarda en la misma
// ficha: "Ruta (no editar)" (para la página) y "Ruta · respuestas" (para leer en Notion).
// Variable en Vercel: NOTION_TOKEN (con la base conectada).
//   GET  ?id=<id>                    → { nombre, contenido, datos }
//   GET  ?id=<id>&existe=1           → { existe }
//   POST { id, cambios, resumen }    → guarda solo lo que cambió
//   POST { id, enviar: true, ... }   → además marca "Ruta enviada" con la fecha (se puede volver a enviar)
const ADMISION = "41d37f977de6817abd9fd93296d62b3e";
const DATOS = "Ruta (no editar)";
const RESUMEN = "Ruta · respuestas";
const ENVIADA = "Ruta enviada";
const MAX_JSON = 150000;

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

// El primer bloque de código HTML de la página es el contenido de su ruta
async function contenido(id) {
  let cursor;
  do {
    const r = await notion("GET", `blocks/${id}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ""}`);
    if (!r) return "";
    const bloque = r.results.find((b) => b.type === "code" && b.code.language === "html");
    if (bloque) return texto(bloque.code.rich_text);
    cursor = r.has_more ? r.next_cursor : null;
  } while (cursor);
  return "";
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
    await notion("PATCH", `pages/${b.id}`, { properties });
    return res.status(200).json({ ok: true, ...(enviada && { enviada }) });
  } catch (e) {
    console.error("ruta", e.message);
    return res.status(502).json({ ok: false });
  }
};
