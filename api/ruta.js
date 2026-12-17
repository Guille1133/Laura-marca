// Ruta del programa de cada alumno (/ruta/<id>). El contenido (las pantallas, en HTML) vive en la ficha del
// alumno en Notion "Admisión Expansión · Alumnos", dentro de un bloque de código HTML; así la historia de
// cada alumno no queda en el repositorio, que es público. Mientras escribe, se guarda solo en la columna
// "Ruta (no editar)" (para la página); para leer, la página "🧭 Ruta de su programa" se crea y se actualiza sola.
// Variable en Vercel: NOTION_TOKEN (con la base conectada).
//   GET  ?id=<id>                    → { nombre, contenido, datos }
//   GET  ?id=<id>&existe=1           → { existe }
//   POST { id, cambios }             → guarda solo lo que cambió
//   POST { id, pagina: true, respuestas } → crea o actualiza, dentro de la página del alumno, la página
//        "🧭 Ruta de su programa" con sus respuestas (como los formularios de AION)
//   POST { id, enviar: true, respuestas } → lo mismo y además marca "Ruta enviada" con la fecha
const ADMISION = "41d37f977de6817abd9fd93296d62b3e";
const DATOS = "Ruta (no editar)";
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

const textoBloque = (b) => `${b.type}|${(b[b.type]?.rich_text || []).map((t) => t.plain_text ?? t.text?.content ?? "").join("")}`;

async function hijos(id) {
  const out = [];
  let cursor;
  do {
    const r = await notion("GET", `blocks/${id}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ""}`);
    if (!r) throw new Error("no se pudo leer la página");
    out.push(...r.results);
    cursor = r.has_more ? r.next_cursor : null;
  } while (cursor);
  return out;
}

async function agregar(id, bloques, despues) {
  for (let i = 0; i < bloques.length; i += 100) {
    const r = await notion("PATCH", `blocks/${id}/children`, { children: bloques.slice(i, i + 100), ...(despues && { after: despues }) });
    if (!r) throw new Error("no se pudo escribir la página");
    if (despues) despues = r.results[Math.min(100, bloques.length - i) - 1].id;
  }
}

// Crea la página o la actualiza en el lugar: el link no cambia y solo se tocan los bloques distintos
async function guardarPagina(id, nombre, respuestas, enviada) {
  const pagina = (await hijos(id)).find((b) => b.type === "child_page" && b.child_page.title.startsWith(PAGINA));
  if (!pagina && !respuestas.length && !enviada) return;

  const fecha = (v) => new Date(v).toLocaleString("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });
  const estado = `actualizada el ${fecha(Date.now())} (hora de Colombia) · ${enviada ? `enviada el ${fecha(enviada)}` : "todavía no la envió: es lo que lleva escrito"}`;
  const cursiva = (t) => bloque("paragraph", [{ type: "text", text: { content: t }, annotations: { italic: true } }]);
  const bloques = [
    bloque("heading_2", plano(PAGINA)),
    cursiva(`${nombre ? `${nombre} · ` : ""}${estado}`),
    cursiva("Esta página se actualiza sola. Las notas propias van en otra página, porque acá se borran."),
  ];
  respuestas.forEach((paso) => {
    bloques.push(bloque("heading_3", plano(paso.titulo)));
    paso.items.forEach((it) => bloques.push(bloque("paragraph", [negrita(`${it.label}: `), ...plano(it.valor)])));
  });
  if (respuestas.length === 0) bloques.push(bloque("paragraph", plano("(todavía no hay respuestas)")));

  if (!pagina) {
    const nueva = await notion("POST", "pages", {
      parent: { page_id: id },
      properties: { title: { title: [{ text: { content: PAGINA } }] } },
      children: bloques.slice(0, 100),
    });
    if (!nueva) throw new Error("no se pudo crear la página");
    return agregar(nueva.id, bloques.slice(100));
  }

  const viejos = (await hijos(pagina.id)).filter((b) => b.type !== "child_page" && b.type !== "child_database");
  const igual = (a, b) => textoBloque(a) === textoBloque(b);
  let fin = 0; // bloques iguales al final
  while (fin < Math.min(viejos.length, bloques.length) && igual(viejos[viejos.length - 1 - fin], bloques[bloques.length - 1 - fin])) fin++;
  const antes = viejos.slice(0, viejos.length - fin);
  const ahora = bloques.slice(0, bloques.length - fin);
  let n = 0;
  for (; n < Math.min(antes.length, ahora.length) && antes[n].type === ahora[n].type; n++) {
    if (igual(antes[n], ahora[n])) continue;
    const { type } = ahora[n];
    if (!(await notion("PATCH", `blocks/${antes[n].id}`, { [type]: ahora[n][type] }))) throw new Error("no se pudo actualizar la página");
  }
  // Sin un bloque de referencia al principio se reescribe todo al final
  if (n === 0) {
    await agregar(pagina.id, bloques);
    for (const b of viejos) await notion("DELETE", `blocks/${b.id}`);
    return;
  }
  await agregar(pagina.id, ahora.slice(n), antes[n - 1].id);
  for (const b of antes.slice(n)) await notion("DELETE", `blocks/${b.id}`);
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
    const conPagina = b.enviar === true || b.pagina === true;
    if ((!claves.length && !conPagina) || claves.length > 200) return res.status(400).json({ ok: false });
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

    // Sin cambios no se reescriben los datos: mientras se arma la página puede haber entrado otro guardado
    const properties = claves.length ? { [DATOS]: { rich_text: trozos(json) } } : {};
    const enviada = b.enviar === true ? new Date().toISOString() : "";
    if (enviada) properties[ENVIADA] = { date: { start: enviada } };
    if (conPagina) {
      const respuestas = validarRespuestas(b.respuestas ?? []);
      if (!respuestas) return res.status(400).json({ ok: false });
      await guardarPagina(b.id, texto(p.properties.Nombre?.title).trim(), respuestas, enviada || p.properties[ENVIADA]?.date?.start || "");
    }
    if (Object.keys(properties).length) await notion("PATCH", `pages/${b.id}`, { properties });
    return res.status(200).json({ ok: true, ...(enviada && { enviada }) });
  } catch (e) {
    console.error("ruta", e.message);
    return res.status(502).json({ ok: false });
  }
};
