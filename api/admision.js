// Formulario de admisión de Expansión (/admision): manda las respuestas a n8n
// (flujo "Azul Navegante — Admisión Expansión"), que crea la fila en Notion
// "Admisión Expansión · Alumnos".
const WEBHOOK_URL = "https://n8n.webcraftia.com/webhook/azul-expansion-admision";

const TEXTOS = [
  "nacio", "vive", "ocupacion", "estudios", "que_estudio", "ingresos", "proposito", "dios",
  "por_que", "como_conocio", "resultado", "cambiaria", "reto", "aprende", "tiempo", "intencion", "extra",
];
const LISTAS = ["dones", "conexion", "bloqueos"];

const texto = (v, max = 1900) => String(v || "").trim().slice(0, max);

// Si el alumno llegó con su link de alta (/admision?alta=<id>), se anota su página de onboarding
// en esa fila de "Ventas · Expansión". Nunca frena la admisión: si falla, queda en el registro.
const VENTAS = "42137f977de681bcb242f4cd23b0f16d";
async function vincularAlta(alta, id, phone) {
  if (!process.env.NOTION_TOKEN || !/^[0-9a-f]{32}$/.test(alta || "")) return;
  const notion = async (metodo, ruta, cuerpo) => {
    const r = await fetch(`https://api.notion.com/v1/${ruta}`, {
      method: metodo,
      headers: { Authorization: `Bearer ${process.env.NOTION_TOKEN}`, "Notion-Version": "2022-06-28", "Content-Type": "application/json" },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
    if (!r.ok) throw new Error(`Notion ${r.status}`);
    return r.json();
  };
  try {
    const p = await notion("GET", `pages/${alta}`);
    // Solo filas de Ventas que todavía no tienen página (un link de alta sirve una vez)
    if ((p.parent?.database_id || "").replace(/-/g, "") !== VENTAS || p.archived || p.properties.Onboarding?.url) return;
    const properties = { Onboarding: { url: `https://expansiondonesespirituales.com/bienvenida/${id}` } };
    if (!p.properties.WhatsApp?.phone_number) properties.WhatsApp = { phone_number: phone };
    await notion("PATCH", `pages/${alta}`, { properties });
  } catch (e) {
    console.error("admision alta", alta, e.message);
  }
}

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).send("Método no permitido");
  }

  const b = req.body || {};
  if (
    !texto(b.name) ||
    !/^\S+@\S+\.\S+$/.test(b.email || "") ||
    String(b.phone || "").replace(/\D/g, "").length < 7 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(b.nacimiento || "")
  ) {
    return res.status(400).send("Datos inválidos");
  }

  const datos = {
    name: texto(b.name, 200),
    email: texto(b.email, 200),
    phone: texto(b.phone, 50),
    nacimiento: b.nacimiento,
  };
  TEXTOS.forEach((k) => (datos[k] = texto(b[k])));
  LISTAS.forEach((k) => (datos[k] = (Array.isArray(b[k]) ? b[k] : []).slice(0, 12).map((v) => texto(v, 100))));

  const response = await fetch(WEBHOOK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(datos),
  });

  if (!response.ok) {
    console.error("n8n", response.status, await response.text());
    return res.status(502).send("No se pudo enviar");
  }

  // El id de la fila en Notion es el link de la página de onboarding del alumno (/bienvenida/<id>)
  const { id } = await response.json().catch(() => ({}));
  if (/^[0-9a-f]{32}$/.test(id)) await vincularAlta(b.alta, id, datos.phone);
  return res.status(200).json({ ok: true, ...(/^[0-9a-f]{32}$/.test(id) && { id }) });
};
