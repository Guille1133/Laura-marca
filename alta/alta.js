// Panel de alta (/alta): crea la ficha de cada alumno nuevo en Notion "Admisión Expansión · Alumnos"
// con lo comercial (vía /api/alta, con clave) y le da su link personal: /bienvenida/<id>. Con ese link el
// alumno completa su admisión y ahí mismo queda su página privada de Expansión.
const PLANES = { "Pago único": 2500, "3 cuotas": 2700, "6 cuotas": 2880 };
const CUOTAS = { "Pago único": 1, "3 cuotas": 3, "6 cuotas": 6 };

const $ = (s) => document.querySelector(s);
const usd = (n) => `USD ${Number(n || 0).toLocaleString("es-CO", { maximumFractionDigits: 2 })}`;
const fecha = (v) => new Date(`${v.slice(0, 10)}T12:00:00Z`).toLocaleDateString("es-CO", { timeZone: "UTC", day: "numeric", month: "short" });
const linkAlumno = (id) => `${location.origin}/bienvenida/${id}`;
const mensaje = (nombre, link) =>
  `Hola ${nombre} ✨ Te doy la bienvenida a Expansión. Este es tu link personal: primero completas tu formulario de admisión y ahí mismo queda tu página de Expansión, con tu mapa y tus mentorías. Guárdalo, es solo tuyo:\n${link}`;
const linkWhatsApp = (tel, texto) => {
  const n = String(tel || "").replace(/\D/g, "");
  return n.length >= 7 ? `https://wa.me/${n}?text=${encodeURIComponent(texto)}` : "";
};
// Un mes después; si el día no existe (31), cae en el último del mes
function unMesDespues() {
  const [a, m, d] = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" }).split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, m, Math.min(d, ultimo))).toISOString().slice(0, 10);
}

let altas = [];

// ---------- Pantallas ----------
function ver(cual) {
  $("[data-cargando]").hidden = cual !== "cargando";
  $("[data-entrada]").hidden = cual !== "entrada";
  $("[data-panel]").hidden = cual !== "panel";
  $("[data-salir]").hidden = cual !== "panel";
}
const pedir = (cuerpo) =>
  fetch("/api/alta", cuerpo && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });

async function cargar() {
  try {
    const r = await pedir();
    const d = await r.json().catch(() => ({}));
    if (r.ok) {
      altas = d.altas;
      pintarAltas();
      return ver("panel");
    }
    if (r.status !== 401) $("[data-error]").textContent = d.error || "No se pudo abrir el panel. Inténtalo de nuevo.";
  } catch {
    $("[data-error]").textContent = "Sin conexión. Inténtalo de nuevo.";
  }
  ver("entrada");
}

// ---------- Formulario ----------
const valor = (id) => $(`#${id}`).value.trim();
const forma = () => document.querySelector("[name=forma]:checked")?.value || "";

function actualizar() {
  const f = forma();
  $("[data-cuotas-campo]").hidden = f !== "Otro";
  const total = Number(valor("total")) || 0;
  const pagado = Number(valor("pagado")) || 0;
  const saldado = total > 0 && pagado >= total;
  $("[data-proximo-campo]").hidden = saldado;
  $("[data-resumen]").textContent = !total
    ? ""
    : saldado
      ? `Pagado completo: ${usd(total)}.`
      : `Queda por cobrar ${usd(Math.max(0, total - pagado))}.`;
}

document.querySelectorAll("[name=forma]").forEach((r) =>
  r.addEventListener("change", () => {
    const plan = PLANES[r.value];
    if (plan) {
      $("#total").value = plan;
      // Primera cuota sugerida como pago de hoy
      if (!valor("pagado")) $("#pagado").value = Math.round(plan / CUOTAS[r.value]);
    }
    if (!valor("proximo")) $("#proximo").value = unMesDespues();
    actualizar();
  })
);
["total", "pagado"].forEach((id) => $(`#${id}`).addEventListener("input", actualizar));
$("[data-form]").addEventListener("input", () => ($("[data-form-error]").textContent = ""));

function validar() {
  if (!valor("nombre")) return ["Falta el nombre.", "nombre"];
  const tel = valor("whatsapp");
  if (tel && tel.replace(/\D/g, "").length < 7) return ["Revisa el WhatsApp, con código de país.", "whatsapp"];
  if (!forma()) return ["Elige la forma de pago.", null];
  const total = Number(valor("total"));
  if (!(total > 0)) return ["Falta el total.", "total"];
  const pagado = Number(valor("pagado") || 0);
  if (pagado < 0 || pagado > total) return ["Lo pagado no puede ser más que el total.", "pagado"];
  if (forma() === "Otro" && !(Number(valor("cuotas")) >= 1)) return ["Indica en cuántas cuotas paga.", "cuotas"];
  return null;
}

$("[data-form]").addEventListener("submit", async (e) => {
  e.preventDefault();
  const error = validar();
  $("[data-form-error]").textContent = error ? error[0] : "";
  if (error) return error[1] && $(`#${error[1]}`).focus();

  const boton = $("[data-registrar]");
  boton.disabled = true;
  boton.textContent = "Registrando…";
  try {
    const cuerpo = { accion: "alta", forma: forma() };
    ["nombre", "whatsapp", "total", "pagado", "cuotas", "proximo", "medio", "notas"].forEach((k) => (cuerpo[k] = valor(k)));
    if ($("[data-proximo-campo]").hidden) cuerpo.proximo = "";
    const r = await pedir(cuerpo);
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) return ver("entrada");
    if (!r.ok) throw new Error(d.error || "No se pudo registrar. Inténtalo de nuevo.");
    altas.unshift(d);
    pintarAltas();
    mostrarListo(d);
  } catch (err) {
    $("[data-form-error]").textContent = err.message === "Failed to fetch" ? "Sin conexión. Inténtalo de nuevo." : err.message;
  } finally {
    boton.disabled = false;
    boton.textContent = "Registrar y generar link";
  }
});

function mostrarListo(a) {
  const link = linkAlumno(a.id);
  const primerNombre = a.nombre.split(/\s+/)[0];
  $("[data-link]").value = link;
  $("[data-listo-titulo]").textContent = `Alta de ${primerNombre} lista`;
  const wa = linkWhatsApp(a.whatsapp, mensaje(primerNombre, link));
  $("[data-whatsapp]").hidden = !wa;
  $("[data-whatsapp]").href = wa || "#";
  $("[data-nota]").textContent = "";
  $("[data-form]").hidden = true;
  $("[data-listo]").hidden = false;
  window.scrollTo(0, 0);
  $("[data-listo-titulo]").focus({ preventScroll: true });
}

async function copiar(texto, nota) {
  try {
    await navigator.clipboard.writeText(texto);
    nota.textContent = "Link copiado ✓ Ya puedes pegarlo en WhatsApp.";
  } catch {
    nota.textContent = texto;
  }
}
$("[data-copiar]").addEventListener("click", () => copiar($("[data-link]").value, $("[data-nota]")));

$("[data-otra]").addEventListener("click", () => {
  $("[data-form]").reset();
  actualizar();
  $("[data-form-error]").textContent = "";
  $("[data-listo]").hidden = true;
  $("[data-form]").hidden = false;
  $("#nombre").focus();
});

// ---------- Altas recientes ----------
// Se arma con textContent: los nombres los escribe cada persona
function el(tag, clase, texto) {
  const n = document.createElement(tag);
  if (clase) n.className = clase;
  if (texto !== undefined) n.textContent = texto;
  return n;
}

function pintarAltas() {
  const lista = $("[data-altas]");
  if (!altas.length) return lista.replaceChildren(el("li", "vacio", "Todavía no diste de alta a nadie desde aquí."));
  lista.replaceChildren(...altas.map((a) => {
    const li = el("li", "alumno");
    const cabeza = el("div", "alta__cabeza");
    cabeza.append(
      el("h3", "", a.nombre),
      el("span", a.admision ? "estado estado--si" : "estado", a.admision ? "Admisión completa" : "Esperando admisión")
    );
    const datos = el("p", "alumno__datos");
    [fecha(a.fecha), a.forma, a.total && (a.cobrado >= a.total ? `Pagado ${usd(a.total)}` : `${usd(a.cobrado)} de ${usd(a.total)}`)]
      .filter(Boolean).forEach((t) => datos.append(el("span", "", t)));
    const acciones = el("div", "acciones");
    const link = linkAlumno(a.id);
    const nota = el("p", "conteo");
    nota.setAttribute("role", "status");
    const b = el("button", "accion", "Copiar su link");
    b.type = "button";
    b.addEventListener("click", () => copiar(link, nota));
    acciones.append(b);
    const wa = !a.admision && linkWhatsApp(a.whatsapp, mensaje(a.nombre.split(/\s+/)[0], link));
    if (wa) {
      const w = el("a", "accion", "Reenviar por WhatsApp");
      w.href = wa;
      w.target = "_blank";
      w.rel = "noopener";
      acciones.append(w);
    }
    if (a.admision) {
      const ir = el("a", "accion", "Abrir su página");
      ir.href = link;
      ir.target = "_blank";
      ir.rel = "noopener";
      acciones.append(ir);
    }
    li.append(cabeza, datos, acciones, nota);
    return li;
  }));
}

// ---------- Entrada ----------
$("[data-entrada]").addEventListener("submit", async (e) => {
  e.preventDefault();
  const boton = $("[data-entrar]");
  boton.disabled = true;
  $("[data-error]").textContent = "";
  try {
    const r = await pedir({ accion: "entrar", clave: $("[data-clave]").value });
    const d = await r.json().catch(() => ({}));
    if (r.ok) {
      $("[data-clave]").value = "";
      await cargar();
    } else $("[data-error]").textContent = d.error || "No se pudo entrar.";
  } catch {
    $("[data-error]").textContent = "Sin conexión. Inténtalo de nuevo.";
  }
  boton.disabled = false;
});

$("[data-salir]").addEventListener("click", async () => {
  await pedir({ accion: "salir" }).catch(() => {});
  location.reload();
});

actualizar();
cargar();
