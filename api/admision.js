// Admisión de Expansión. Cada alumno tiene una ficha en Notion "Admisión Expansión · Alumnos" que crea
// Laura desde /alta; el alumno abre su link /bienvenida/<id>, completa aquí su admisión y sus respuestas
// se guardan en esa misma ficha. Variable en Vercel: NOTION_TOKEN (con la base conectada).
//   GET  ?id=<id>        → { estado: "pendiente" | "completa", nombre }
//   POST { id, ... }     → guarda las respuestas en la ficha (una sola vez)
const ADMISION = "41d37f977de6817abd9fd93296d62b3e";

const texto = (v, max = 1900) => String(v || "").trim().slice(0, max);
const limpio = (v) => texto(v, 100).replace(/,/g, "");
const rico = (v) => ({ rich_text: texto(v) ? [{ text: { content: texto(v) } }] : [] });
const opcion = (v) => ({ select: limpio(v) ? { name: limpio(v) } : null });
const varias = (v) => ({
  multi_select: (Array.isArray(v) ? v : []).slice(0, 12).map(limpio).filter(Boolean).map((name) => ({ name })),
});

// Respuesta del formulario → columna de la ficha
const TEXTOS = {
  nacio: "Nació en", vive: "Vive en", ocupacion: "Ocupación", que_estudio: "Qué estudió",
  proposito: "Propósito de vida", dios: "Relación con Dios", por_que: "Por qué Expansión",
  resultado: "Resultado esperado", cambiaria: "Qué cambiaría en su vida", reto: "Mayor reto",
  intencion: "Intención", extra: "A tener en cuenta",
};
const OPCIONES = {
  estudios: "Estudios", ingresos: "Ingresos con su don", como_conocio: "Cómo conoció a Laura",
  aprende: "Aprende mejor", tiempo: "Tiempo semanal",
};
const LISTAS = { dones: "Dones", conexion: "Conexión con Laura", bloqueos: "Bloqueos" };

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

    const properties = {
      Nombre: { title: [{ text: { content: texto(b.name, 200) } }] },
      Correo: { email: texto(b.email, 200) },
      WhatsApp: { phone_number: texto(b.phone, 50) },
      "Fecha de nacimiento": { date: { start: b.nacimiento } },
      "Admisión enviada": { date: { start: new Date().toISOString() } },
    };
    Object.entries(TEXTOS).forEach(([k, col]) => (properties[col] = rico(b[k])));
    Object.entries(OPCIONES).forEach(([k, col]) => (properties[col] = opcion(b[k])));
    Object.entries(LISTAS).forEach(([k, col]) => (properties[col] = varias(b[k])));

    await notion("PATCH", `pages/${b.id}`, { properties });
    return res.status(200).json({ ok: true, id: b.id });
  } catch (e) {
    console.error("admision", e.message);
    return res.status(502).send("No se pudo enviar");
  }
};
