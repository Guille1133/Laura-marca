// Resultados del quiz (/quiz-resultados): visitas, registros y agendas, desde /api/quiz-visita (con clave).
const $ = (s) => document.querySelector(s);
const fecha = (v) =>
  new Date(v).toLocaleString("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "–");

let periodo = "semana";

function ver(cual) {
  $("[data-cargando]").hidden = cual !== "cargando";
  $("[data-entrada]").hidden = cual !== "entrada";
  $("[data-panel]").hidden = cual !== "panel";
  $("[data-salir]").hidden = cual !== "panel";
}
const pedir = (cuerpo) =>
  fetch(`/api/quiz-visita${cuerpo ? "" : `?periodo=${periodo}`}`, cuerpo && {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });

// Se arma con textContent: los nombres los escribe cada persona en el quiz
function el(tag, clase, texto) {
  const n = document.createElement(tag);
  if (clase) n.className = clase;
  if (texto !== undefined) n.textContent = texto;
  return n;
}

function pintar(d) {
  const pasos = [
    ["Abrieron el quiz", d.visitas, ""],
    ["Lo empezaron", d.empezaron, `${pct(d.empezaron, d.visitas)} de las visitas`],
    ["Se registraron", d.registrados, `${pct(d.registrados, d.empezaron)} de quienes empezaron`],
    ["Agendaron la llamada", d.agendaron, `${pct(d.agendaron, d.registrados)} de los registrados`],
  ];
  $("[data-embudo]").replaceChildren(...pasos.map(([nombre, n, nota]) => {
    const li = el("li");
    li.append(el("span", "embudo__n", n.toLocaleString("es-CO")), el("span", "embudo__nombre", nombre));
    if (nota) li.append(el("span", "embudo__nota", nota));
    return li;
  }));

  const lista = $("[data-personas]");
  if (!d.personas.length) lista.replaceChildren(el("li", "vacio", "Nadie se registró en este período."));
  else lista.replaceChildren(...d.personas.map((p) => {
    const li = el("li", "persona");
    const cabeza = el("div", "persona__cabeza");
    cabeza.append(el("strong", "", p.nombre || "Sin nombre"), el("span", p.agendo ? "estado estado--si" : "estado", p.agendo ? "Agendó" : "Sin agendar"));
    const datos = el("p", "alumno__datos");
    [fecha(p.fecha), p.don, p.prioridad && `Prioridad ${p.prioridad.toLowerCase()}`].filter(Boolean).forEach((t) => datos.append(el("span", "", t)));
    li.append(cabeza, datos);
    return li;
  }));

  $("[data-origenes]").replaceChildren(...(d.origenes.length ? d.origenes : [["Sin visitas todavía", 0]]).map(([o, n]) => {
    const li = el("li");
    li.append(el("span", "", o), el("b", "", n ? String(n) : ""));
    return li;
  }));
}

async function cargar() {
  $("[data-estado]").textContent = "Actualizando…";
  try {
    const r = await pedir();
    const d = await r.json().catch(() => ({}));
    if (r.ok) {
      pintar(d);
      $("[data-estado]").textContent = "";
      return ver("panel");
    }
    if (r.status === 401) {
      $("[data-error]").textContent = d.error || "";
      return ver("entrada");
    }
    $("[data-estado]").textContent = d.error || "No se pudo actualizar. Inténtalo de nuevo.";
    if ($("[data-panel]").hidden) { $("[data-error]").textContent = $("[data-estado]").textContent; ver("entrada"); }
  } catch {
    $("[data-estado]").textContent = "Sin conexión. Inténtalo de nuevo.";
    if ($("[data-panel]").hidden) { $("[data-error]").textContent = "Sin conexión. Inténtalo de nuevo."; ver("entrada"); }
  }
}

document.querySelectorAll("[data-periodo]").forEach((b) =>
  b.addEventListener("click", () => {
    periodo = b.dataset.periodo;
    document.querySelectorAll("[data-periodo]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    cargar();
  })
);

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

cargar();
