// Admisión de Expansión. Cada alumno tiene una ficha en Notion "Admisión Expansión · Alumnos" que crea
// Laura desde /alta; el alumno abre su link /bienvenida/<id> y completa aquí su admisión. Sus respuestas
// quedan en una página "📋 Respuestas de admisión" dentro de su ficha (como los formularios de AION); en
// las columnas solo se actualizan nombre, correo, WhatsApp y "Admisión enviada".
// Variable en Vercel: NOTION_TOKEN (con la base conectada).
//   GET  ?id=<id>        → { estado: "pendiente" | "completa", nombre }
//   POST { id, ... }     → guarda las respuestas (una sola vez)
const ADMISION = "41d37f977de6817abd9fd93296d62b3e";

const texto = (v, max = 1900) => String(v || "").trim().slice(0, max);
const PAGINA = "📋 Respuestas de admisión";

// Cada respuesta del formulario con la pregunta que vio el alumno, en el orden del formulario
const PREGUNTAS = [
  ["nacimiento", "¿Qué día llegaste a este mundo?"],
  ["nacio", "¿Dónde naciste?"],
  ["vive", "¿Dónde vives hoy?"],
  ["ocupacion", "¿A qué te dedicas hoy?"],
  ["estudios", "¿Qué camino de estudio has recorrido?"],
  ["que_estudio", "¿Qué estudiaste?"],
  ["ingresos", "Hoy, ¿cuánto recibes al mes gracias a tus dones?"],
  ["dones", "¿Qué dones sientes que Dios puso en ti?"],
  ["proposito", "¿Cuál sientes que es tu propósito de vida?"],
  ["dios", "¿Cómo vives hoy tu relación con Dios?"],
  ["por_que", "¿Qué te hizo decir sí a Expansión?"],
  ["conexion", "¿Qué fue lo que más conectó contigo de Laura?"],
  ["como_conocio", "¿Cómo llegaste a Laura?"],
  ["resultado", "¿Qué resultado concreto quieres lograr en Expansión?"],
  ["cambiaria", "¿Qué cambiaría en tu vida cuando lo logres?"],
  ["bloqueos", "¿Qué es lo que más te está frenando hoy?"],
  ["reto", "Tu mayor reto en este momento"],
  ["aprende", "¿Cómo aprendes con más facilidad?"],
  ["tiempo", "¿Cuánto tiempo a la semana puedes regalarle a tu expansión?"],
  ["intencion", "Tu oración o intención"],
  ["extra", "¿Hay algo más que Laura deba saber de ti?"],
];

function respuesta(b, k) {
  if (k === "nacimiento") return b.nacimiento.split("-").reverse().join("/");
  if (Array.isArray(b[k])) return b[k].slice(0, 12).map((v) => texto(v, 100)).filter(Boolean).join(", ");
  return texto(b[k], 6000);
}

const plano = (t) => {
  const out = [];
  for (let i = 0; i < t.length; i += 1900) out.push({ type: "text", text: { content: t.slice(i, i + 1900) } });
  return out;
};
const bloque = (tipo, rich) => ({ object: "block", type: tipo, [tipo]: { rich_text: rich } });

function bloques(b, nombre, cuando) {
  const fecha = new Date(cuando).toLocaleString("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });
  const out = [
    bloque("heading_2", plano(PAGINA)),
    bloque("paragraph", [{ type: "text", text: { content: `${nombre} · enviada el ${fecha} (hora de Colombia)` }, annotations: { italic: true } }]),
  ];
  for (const [k, pregunta] of PREGUNTAS) {
    const r = respuesta(b, k);
    if (r) out.push(bloque("paragraph", [{ type: "text", text: { content: `${pregunta}: ` }, annotations: { bold: true } }, ...plano(r)]));
  }
  return out;
}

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
  if (r.status === 404 || r.status === 400) return null; // id que no existe
  if (!r.ok) throw new Error(`Notion ${r.status} ${datos.code || ""} ${datos.message || ""}`);
  return datos;
}

// La ficha del alumno, solo si es de la base de admisión
async function ficha(id) {
  if (!/^[0-9a-f]{32}$/.test(id || "")) return null;
  const p = await notion("GET", `pages/${id}`);
  if (!p || p.archived || (p.parent?.database_id || "").replace(/-/g, "") !== ADMISION) return null;
  return p;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).send("Método no permitido");
  }
  if (!process.env.NOTION_TOKEN) return res.status(503).send("No configurado");

  const b = (req.method === "GET" ? req.query : req.body) || {};
  try {
    const p = await ficha(String(b.id || ""));
    if (!p) return res.status(404).json({ ok: false });
    const enviada = Boolean(p.properties["Admisión enviada"]?.date);

    if (req.method === "GET") {
      const nombre = (p.properties.Nombre?.title || []).map((t) => t.plain_text).join("").trim();
      return res.status(200).json({ estado: enviada ? "completa" : "pendiente", nombre });
    }

    // Un link de alumno sirve para una sola admisión
    if (enviada) return res.status(409).json({ ok: true, id: b.id });
    if (
      !texto(b.name) ||
      !/^\S+@\S+\.\S+$/.test(b.email || "") ||
      String(b.phone || "").replace(/\D/g, "").length < 7 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(b.nacimiento || "")
    ) {
      return res.status(400).send("Datos inválidos");
    }

    // Primero se marca como enviada (así un doble toque no crea dos páginas); si la página falla, se desmarca
    const cuando = new Date().toISOString();
    await notion("PATCH", `pages/${b.id}`, {
      properties: {
        Nombre: { title: [{ text: { content: texto(b.name, 200) } }] },
        Correo: { email: texto(b.email, 200) },
        WhatsApp: { phone_number: texto(b.phone, 50) },
        "Admisión enviada": { date: { start: cuando } },
      },
    });
    try {
      const contenido = bloques(b, texto(b.name, 200), cuando);
      const pagina = await notion("POST", "pages", {
        parent: { page_id: b.id },
        properties: { title: { title: [{ text: { content: PAGINA } }] } },
        children: contenido.slice(0, 100),
      });
      if (!pagina) throw new Error("no se creó la página de respuestas");
    } catch (e) {
      await notion("PATCH", `pages/${b.id}`, { properties: { "Admisión enviada": { date: null } } }).catch(() => {});
      throw e;
    }
    return res.status(200).json({ ok: true, id: b.id });
  } catch (e) {
    console.error("admision", e.message);
    return res.status(502).send("No se pudo enviar");
  }
};
