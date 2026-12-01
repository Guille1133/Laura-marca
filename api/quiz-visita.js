// Seguimiento del quiz (/quiz). Una fila por persona en Notion "Quiz Expansión · Visitas" (dentro de "Equipo Laura"),
// que se va marcando a medida que avanza: abrió el quiz → empezó → se registró → agendó la llamada.
//   POST { paso: "visita", origen, celular }          → crea la fila y devuelve su id
//   POST { paso: "empezo" | "registro" | "agendo", id } → marca esa fila
// GET y POST con { accion: "entrar" | "salir" } son del panel con clave /quiz-resultados (EQUIPO_CLAVE).
// Variable en Vercel: NOTION_TOKEN, con la base conectada a la integración.
const crypto = require("crypto");

const BASE = "42937f977de681ee8a1dc85749ca5b6e";
const PRIORIDADES = ["Alta", "Media", "Baja"];
const DIAS_SESION = 30;
const PERIODOS = { hoy: 1, semana: 7, mes: 30, todo: 0 };

const texto = (v, max = 100) => String(v ?? "").trim().slice(0, max);
const rico = (t) => ({ rich_text: t ? [{ text: { content: t } }] : [] });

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
  if (!r.ok) throw new Error(`Notion ${r.status} ${datos.code || ""} ${datos.message || ""}`);
  return datos;
}

// ---------- Sesión del panel (misma clave que /alumnos y /equipo) ----------
const igual = (a, b) => {
  const h = (v) => crypto.createHash("sha256").update(String(v)).digest();
  return crypto.timingSafeEqual(h(a), h(b));
};
const firma = (vence) => crypto.createHmac("sha256", process.env.EQUIPO_CLAVE).update(`quiz:${vence}`).digest("hex");
const cookie = (valor, segundos) =>
  `quizpanel=${valor}; Path=/api/quiz-visita; Max-Age=${segundos}; HttpOnly; Secure; SameSite=Strict`;
function sesionValida(req) {
  const m = /(?:^|;\s*)quizpanel=(\d+)\.([0-9a-f]{64})/.exec(req.headers.cookie || "");
  return Boolean(m && Number(m[1]) > Date.now() && igual(m[2], firma(m[1])));
}

// ---------- Visitas ----------
async function crearVisita(b) {
  const ahora = new Date().toLocaleString("es-CO", {
    timeZone: "America/Bogota", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });
  const p = await notion("POST", "pages", {
    parent: { database_id: BASE },
    properties: {
      Visita: { title: [{ text: { content: ahora } }] },
      Origen: rico(texto(b.origen, 80) || "Directo"),
      Dispositivo: { select: { name: b.celular === true ? "Celular" : "Compu" } },
    },
  });
  return p.id;
}

async function marcar(b) {
  if (!/^[0-9a-f-]{32,36}$/.test(b.id || "")) return false;
  const properties = {};
  if (b.paso === "empezo") properties["Empezó"] = { checkbox: true };
  else if (b.paso === "registro") {
    Object.assign(properties, {
      "Empezó": { checkbox: true },
      "Se registró": { checkbox: true },
      Nombre: rico(texto(b.nombre, 120)),
      Don: rico(texto(b.don, 60)),
      Prioridad: { select: PRIORIDADES.includes(b.prioridad) ? { name: b.prioridad } : null },
    });
  } else if (b.paso === "agendo") properties["Agendó"] = { checkbox: true };
  else return false;
  // Solo se tocan filas de esta base
  const p = await notion("GET", `pages/${b.id}`);
  if ((p.parent?.database_id || "").replace(/-/g, "") !== BASE || p.archived) return false;
  await notion("PATCH", `pages/${b.id}`, { properties });
  return true;
}

// ---------- Resultados para el panel ----------
async function resultados(periodo) {
  const dias = PERIODOS[periodo] ?? 7;
  const desde = dias && new Date(Date.now() - dias * 86400000).toISOString();
  const filas = [];
  let cursor;
  do {
    const r = await notion("POST", `databases/${BASE}/query`, {
      page_size: 100,
      sorts: [{ timestamp: "created_time", direction: "descending" }],
      ...(desde && { filter: { timestamp: "created_time", created_time: { on_or_after: desde } } }),
      ...(cursor && { start_cursor: cursor }),
    });
    filas.push(...r.results);
    cursor = r.has_more ? r.next_cursor : null;
  } while (cursor && filas.length < 5000);

  const marca = (p, k) => p.properties[k]?.checkbox === true;
  const txt = (p, k) => (p.properties[k]?.rich_text || []).map((t) => t.plain_text).join("");
  const origenes = {};
  filas.forEach((p) => { const o = txt(p, "Origen") || "Directo"; origenes[o] = (origenes[o] || 0) + 1; });
  return {
    visitas: filas.length,
    empezaron: filas.filter((p) => marca(p, "Empezó")).length,
    registrados: filas.filter((p) => marca(p, "Se registró")).length,
    agendaron: filas.filter((p) => marca(p, "Agendó")).length,
    origenes: Object.entries(origenes).sort((a, b) => b[1] - a[1]).slice(0, 6),
    personas: filas.filter((p) => marca(p, "Se registró")).slice(0, 100).map((p) => ({
      nombre: txt(p, "Nombre"),
      don: txt(p, "Don"),
      prioridad: p.properties.Prioridad?.select?.name || "",
      agendo: marca(p, "Agendó"),
      fecha: p.created_time,
    })),
  };
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Método no permitido" });
  }
  if (!process.env.NOTION_TOKEN) return res.status(503).json({ error: "No configurado" });
  const b = (req.method === "POST" && req.body) || {};

  // Panel con clave
  if (req.method === "GET" || b.accion) {
    if ((process.env.EQUIPO_CLAVE || "").length < 12) return res.status(503).json({ error: "La página todavía no está configurada." });
    if (b.accion === "salir") {
      res.setHeader("Set-Cookie", cookie("", 0));
      return res.status(200).json({ ok: true });
    }
    if (b.accion === "entrar") {
      if (!igual(b.clave ?? "", process.env.EQUIPO_CLAVE)) {
        await new Promise((r) => setTimeout(r, 1500)); // frena los intentos seguidos
        return res.status(401).json({ error: "La clave no coincide." });
      }
      const vence = Date.now() + DIAS_SESION * 86400000;
      res.setHeader("Set-Cookie", cookie(`${vence}.${firma(vence)}`, DIAS_SESION * 86400));
      return res.status(200).json({ ok: true });
    }
    if (!sesionValida(req)) return res.status(401).json({ error: "" });
    try {
      return res.status(200).json(await resultados(String(req.query?.periodo || "semana")));
    } catch (e) {
      console.error("quiz-visita panel", e.message);
      return res.status(502).json({ error: "No se pudo conectar con Notion. Inténtalo de nuevo." });
    }
  }

  // Seguimiento desde el quiz (público): nunca frena a quien hace el quiz
  try {
    if (b.paso === "visita") return res.status(200).json({ id: await crearVisita(b) });
    return res.status((await marcar(b)) ? 200 : 400).json({ ok: true });
  } catch (e) {
    console.error("quiz-visita", e.message);
    return res.status(502).json({ ok: false });
  }
};
