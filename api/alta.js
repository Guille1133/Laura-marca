// Panel de alta de Expansión (/alta): Laura carga lo comercial de cada alumno nuevo y recibe su link
// personal de admisión (/admision?alta=<id>). Cada alta es una fila en Notion "Ventas · Expansión";
// cuando el alumno completa la admisión desde ese link, /api/admision llena "Onboarding" con su página.
// Variables en Vercel: EQUIPO_CLAVE (la misma de /alumnos) y NOTION_TOKEN (con la base conectada).
const crypto = require("crypto");

const VENTAS = "42137f977de681bcb242f4cd23b0f16d";
const DIAS_SESION = 30;
// Formas de pago de la presentación: número de cuotas
const CUOTAS = { "Pago único": 1, "3 cuotas": 3, "6 cuotas": 6 };
const FORMAS = [...Object.keys(CUOTAS), "Otro"];

class ErrorUsuario extends Error {}
const texto = (v, max = 200) => String(v ?? "").trim().slice(0, max);
const rico = (t) => ({ rich_text: t ? [{ text: { content: t } }] : [] });

// ---------- Sesión ----------
const igual = (a, b) => {
  const h = (v) => crypto.createHash("sha256").update(String(v)).digest();
  return crypto.timingSafeEqual(h(a), h(b));
};
const firma = (vence) => crypto.createHmac("sha256", process.env.EQUIPO_CLAVE).update(`alta:${vence}`).digest("hex");
const cookie = (valor, segundos) =>
  `alta=${valor}; Path=/api/alta; Max-Age=${segundos}; HttpOnly; Secure; SameSite=Strict`;
function sesionValida(req) {
  const m = /(?:^|;\s*)alta=(\d+)\.([0-9a-f]{64})/.exec(req.headers.cookie || "");
  return Boolean(m && Number(m[1]) > Date.now() && igual(m[2], firma(m[1])));
}

// ---------- Notion ----------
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

const hoy = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
const monto = (v, nombre) => {
  const n = Number(v || 0);
  if (!Number.isFinite(n) || n < 0 || n > 1e6) throw new ErrorUsuario(`Revisa ${nombre}.`);
  return Math.round(n * 100) / 100;
};

async function darDeAlta(b) {
  const nombre = texto(b.nombre, 120);
  if (!nombre) throw new ErrorUsuario("Falta el nombre.");
  if (!FORMAS.includes(b.forma)) throw new ErrorUsuario("Elige la forma de pago.");
  const total = monto(b.total, "el total");
  if (!total) throw new ErrorUsuario("Falta el total.");
  const pagado = monto(b.pagado, "lo pagado");
  if (pagado > total) throw new ErrorUsuario("Lo pagado no puede ser más que el total.");
  const cuotas = CUOTAS[b.forma] || Math.min(Math.max(Math.round(Number(b.cuotas) || 1), 1), 24);
  const saldado = pagado >= total;
  const pagadas = saldado ? cuotas : Math.min(cuotas, Math.floor(pagado / (total / cuotas) + 1e-9));
  const proximo = texto(b.proximo, 10);
  if (!saldado && proximo && !/^\d{4}-\d{2}-\d{2}$/.test(proximo)) throw new ErrorUsuario("Revisa la fecha del próximo pago.");
  const whatsapp = texto(b.whatsapp, 40);
  if (whatsapp && whatsapp.replace(/\D/g, "").length < 7) throw new ErrorUsuario("Revisa el WhatsApp.");

  const p = await notion("POST", "pages", {
    parent: { database_id: VENTAS },
    properties: {
      Alumno: { title: [{ text: { content: nombre } }] },
      Ingreso: { date: { start: hoy() } },
      "Forma de pago": { select: { name: b.forma } },
      "Total USD": { number: total },
      "Cobrado USD": { number: pagado },
      Cuotas: { number: cuotas },
      "Cuotas pagadas": { number: pagadas },
      "Próximo pago": { date: !saldado && proximo ? { start: proximo } : null },
      Medio: rico(texto(b.medio, 100)),
      Notas: rico(texto(b.notas, 500)),
      WhatsApp: { phone_number: whatsapp || null },
    },
  });
  return fila(p);
}

function fila(p) {
  const pr = p.properties;
  const txt = (k) => (pr[k]?.title || pr[k]?.rich_text || []).map((t) => t.plain_text).join("");
  return {
    id: p.id.replace(/-/g, ""),
    nombre: txt("Alumno"),
    ingreso: pr.Ingreso?.date?.start || p.created_time,
    forma: pr["Forma de pago"]?.select?.name || "",
    total: pr["Total USD"]?.number || 0,
    cobrado: pr["Cobrado USD"]?.number || 0,
    whatsapp: pr.WhatsApp?.phone_number || "",
    onboarding: pr.Onboarding?.url || "",
  };
}

async function altas() {
  const r = await notion("POST", `databases/${VENTAS}/query`, {
    page_size: 50,
    sorts: [{ timestamp: "created_time", direction: "descending" }],
  });
  return r.results.map(fila);
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Método no permitido" });
  }
  if ((process.env.EQUIPO_CLAVE || "").length < 12 || !process.env.NOTION_TOKEN) {
    return res.status(503).json({ error: "La página todavía no está configurada." });
  }

  const b = (req.method === "POST" && req.body) || {};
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
    if (req.method === "GET") return res.status(200).json({ altas: await altas() });
    if (b.accion === "alta") return res.status(200).json(await darDeAlta(b));
    return res.status(400).json({ error: "Pedido inválido." });
  } catch (e) {
    if (e instanceof ErrorUsuario) return res.status(400).json({ error: e.message });
    console.error("alta", e.message);
    return res.status(502).json({ error: "No se pudo conectar con Notion. Inténtalo de nuevo." });
  }
};
