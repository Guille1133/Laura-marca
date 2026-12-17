// Ruta del programa (/ruta/<id>): las pantallas vienen de la ficha del alumno en Notion (vía /api/ruta) y todo lo
// que se escribe se guarda ahí mismo, así se ve igual desde el celular o el computador y Laura lo lee en su ficha.
(() => {
  const ID = (location.pathname.match(/^\/ruta\/([0-9a-f]{32})\/?$/) || [])[1];
  const $ = (s) => document.querySelector(s);
  const LOCAL = `ruta-pendiente:${ID}`; // cambios que todavía no llegaron al servidor
  let S = [];
  let cur = 0;
  let data = {};
  let nombre = "";
  let enviada = "";

  function pantalla(cual) {
    document.querySelectorAll("[data-pantalla]").forEach((el) => (el.hidden = el.dataset.pantalla !== cual));
    $("#bar").hidden = cual !== "ruta";
  }

  // ---------- Guardado ----------
  let pendientes = {};
  try { pendientes = JSON.parse(localStorage.getItem(LOCAL)) || {}; } catch {}
  let reloj, enviando = false, tmrEstado;

  function estado(texto, error = false) {
    const e = $("[data-estado]");
    e.textContent = texto;
    e.classList.toggle("error", error);
    e.classList.add("on");
    clearTimeout(tmrEstado);
    if (!error) tmrEstado = setTimeout(() => e.classList.remove("on"), 1600);
  }

  function cambiar(k, v) {
    data[k] = v;
    pendientes[k] = v;
    try { localStorage.setItem(LOCAL, JSON.stringify(pendientes)); } catch {}
    clearTimeout(reloj);
    reloj = setTimeout(enviar, 1200);
    if (!/^e\d+$/.test(k)) marcarPagina(); // los textos editados no van en la página de respuestas
  }

  // ---------- Página de respuestas en Notion: se actualiza sola un rato después de escribir, o al salir ----------
  const PAGINA = `ruta-pagina:${ID}`; // quedan respuestas que todavía no están en la página
  const ESPERA = 60000;
  let relojPagina, version = 0, paginaEnCurso = null;

  function marcarPagina() {
    version++;
    try { localStorage.setItem(PAGINA, "1"); } catch {}
    if (!relojPagina) relojPagina = setTimeout(actualizarPagina, ESPERA);
  }

  function actualizarPagina(saliendo = false) {
    if (paginaEnCurso || !relojPagina) return paginaEnCurso;
    clearTimeout(relojPagina);
    relojPagina = null;
    const v = version;
    paginaEnCurso = (async () => {
      let ok = false;
      try {
        const body = JSON.stringify({ id: ID, pagina: true, respuestas: respuestas(!enviada) });
        const r = await fetch("/api/ruta", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          keepalive: saliendo === true && new Blob([body]).size < 50000,
        });
        ok = r.ok;
      } catch {}
      paginaEnCurso = null;
      if (ok && v === version) {
        try { localStorage.removeItem(PAGINA); } catch {}
      } else if (!relojPagina) relojPagina = setTimeout(actualizarPagina, ESPERA);
    })();
    return paginaEnCurso;
  }

  async function enviar() {
    if (enviando || !Object.keys(pendientes).length) return true;
    enviando = true;
    const lote = pendientes;
    pendientes = {};
    estado("Guardando…");
    try {
      const r = await fetch("/api/ruta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: ID, cambios: lote, resumen: resumen() }),
        keepalive: true,
      });
      if (!r.ok) throw new Error(r.status);
      try { localStorage.setItem(LOCAL, JSON.stringify(pendientes)); } catch {}
      estado("✓ Guardado");
      return true;
    } catch {
      pendientes = { ...lote, ...pendientes };
      estado("Sin conexión: se guardará cuando vuelva", true);
      clearTimeout(reloj);
      reloj = setTimeout(enviar, 8000);
      return false;
    } finally {
      enviando = false;
      if (Object.keys(pendientes).length) { clearTimeout(reloj); reloj = setTimeout(enviar, 1200); }
    }
  }
  const alSalir = () => { enviar(); actualizarPagina(true); };
  addEventListener("pagehide", alSalir);
  document.addEventListener("visibilitychange", () => document.hidden && alSalir());

  // ---------- Armar las pantallas ----------
  function montar(html) {
    // El contenido viene de Notion; igual se sacan scripts y atributos on* por las dudas
    const plantilla = document.createElement("template");
    plantilla.innerHTML = html;
    plantilla.content.querySelectorAll("script, iframe, object, embed").forEach((n) => n.remove());
    plantilla.content.querySelectorAll("*").forEach((n) =>
      [...n.attributes].forEach((a) => /^on/i.test(a.name) && n.removeAttribute(a.name))
    );
    $("#stage").replaceChildren(plantilla.content);
    S = [...document.querySelectorAll("#stage .s")];

    // Pie de cada paso, como en la presentación
    S.forEach((s, i) => {
      if (i === 0) return;
      const f = document.createElement("div");
      f.className = "foot";
      f.innerHTML = `<span><i>EXPANSIÓN</i> · De Navegante a Arquitecto</span><span></span>`;
      f.lastElementChild.textContent = `${nombre} · ${i + 1}`;
      s.appendChild(f);
    });

    // En el celular cada celda muestra el encabezado de su columna
    document.querySelectorAll("#stage table").forEach((t) => {
      const titulos = [...t.querySelectorAll("tr:first-child th")].map((th) => th.textContent.trim());
      t.querySelectorAll("tr").forEach((tr) => [...tr.children].forEach((td, i) => td.tagName === "TD" && titulos[i] && td.setAttribute("data-th", titulos[i])));
    });

    // Campos
    document.querySelectorAll("#stage [data-k]").forEach((el) => {
      const k = el.dataset.k;
      if (typeof data[k] === "string") el.value = data[k];
      if (el.type === "number") el.inputMode = "decimal";
      el.addEventListener("input", () => {
        cambiar(k, el.value);
        if (el.tagName === "TEXTAREA") crecer(el);
        calc();
      });
    });

    // Opciones para elegir (una por grupo)
    document.querySelectorAll("#stage [data-pills]").forEach((g) => {
      const k = `pill_${g.dataset.pills}`;
      [...g.children].forEach((p) => {
        p.setAttribute("role", "button");
        p.tabIndex = 0;
        if (data[k] === p.textContent) p.classList.add("sel");
        const elegir = () => {
          const on = !p.classList.contains("sel");
          [...g.children].forEach((x) => x.classList.remove("sel"));
          if (on) p.classList.add("sel");
          cambiar(k, on ? p.textContent : "");
        };
        p.addEventListener("click", elegir);
        p.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), elegir()));
      });
    });

    // Textos que se pueden modificar (se activan desde el índice); se guardan como texto simple
    const ED = [...document.querySelectorAll("#stage .s h2, #stage .s > p, #stage .card h3, #stage .card p, #stage .card li, #stage .pat strong, #stage .pat span, #stage .tl > div, #stage td:not(.r), #stage .quote, #stage .cover2 p, #stage .cover2 h1, #stage .cover2 h2")]
      .filter((el) => !el.querySelector("input, textarea"));
    ED.forEach((el, i) => {
      const k = `e${i}`;
      el.dataset.e = k;
      if (typeof data[k] === "string") el.textContent = data[k];
      el.addEventListener("input", () => cambiar(k, el.innerText));
    });

    // Índice
    $("[data-pasos]").innerHTML = "";
    S.forEach((s, i) => {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.innerHTML = `<span>${i + 1}</span>`;
      b.append(s.dataset.t || `Paso ${i + 1}`);
      b.addEventListener("click", () => { ir(i); cerrarMenu(); });
      li.append(b);
      $("[data-pasos]").append(li);
    });

    agregarEnvio();
    calc();
    let inicio = 0;
    try { inicio = Number(localStorage.getItem(`ruta-paso:${ID}`)) || 0; } catch {}
    ir(inicio, false);
  }

  // ---------- Enviar a Laura (al final del último paso) ----------
  const fechaLinda = (v) =>
    new Date(v).toLocaleString("es-CO", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

  function agregarEnvio() {
    const caja = document.createElement("div");
    caja.className = "envio";
    caja.innerHTML = `<button type="button" class="boton boton--oro boton--grande" data-enviar>Enviar mi ruta a Laura</button>
      <p class="envio__nota" data-envio-nota role="status"></p>`;
    S[S.length - 1].insertBefore(caja, S[S.length - 1].querySelector(".foot"));
    notaEnvio();
    caja.querySelector("[data-enviar]").addEventListener("click", enviarALaura);
  }

  function notaEnvio(texto) {
    const nota = $("[data-envio-nota]");
    nota.classList.remove("error");
    nota.textContent = texto || (enviada
      ? `Puedes seguir cambiándola y volver a enviarla. Último envío: ${fechaLinda(enviada)}`
      : "Cuando termines, envíala. Después puedes seguir editándola.");
  }

  async function enviarALaura() {
    const boton = $("[data-enviar]");
    boton.disabled = true;
    boton.textContent = "Enviando…";
    clearTimeout(reloj);
    try {
      // Primero lo que falta guardar; después la marca de envío
      if (!(await enviar())) throw new Error("sin conexión");
      await paginaEnCurso;
      const v = version;
      const r = await fetch("/api/ruta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: ID, enviar: true, resumen: resumen(), respuestas: respuestas() }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.enviada) throw new Error(r.status);
      enviada = d.enviada;
      if (v === version) {
        clearTimeout(relojPagina);
        relojPagina = null;
        try { localStorage.removeItem(PAGINA); } catch {}
      }
      notaEnvio("✓ Listo, Laura ya tiene tu ruta. Puedes seguir cambiándola cuando quieras.");
      boton.textContent = "Volver a enviar";
    } catch {
      const nota = $("[data-envio-nota]");
      nota.textContent = "No se pudo enviar. Revisa tu conexión e inténtalo de nuevo; lo que escribiste no se pierde.";
      nota.classList.add("error");
      boton.textContent = enviada ? "Volver a enviar" : "Enviar mi ruta a Laura";
    } finally {
      boton.disabled = false;
    }
  }

  // ---------- Calculadora ----------
  const fmt = (n) => `USD ${Math.round(n).toLocaleString("es-CO")}`;
  function calc() {
    const tabla = document.getElementById("calc");
    if (!tabla) return;
    let t = 0;
    tabla.querySelectorAll("tr").forEach((tr, i) => {
      if (!i) return;
      const ins = tr.querySelectorAll("input");
      const v = (+ins[0]?.value || 0) * (+ins[1]?.value || 0);
      t += v;
      const r = tr.querySelector(".r");
      if (r) r.textContent = fmt(v);
    });
    const tot = document.getElementById("ctot"), net = document.getElementById("cnet");
    if (tot) tot.textContent = fmt(t);
    if (net) net.textContent = fmt(t * 0.7);
  }

  // Los cuadros crecen con lo que se escribe
  function crecer(t) {
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight + 2}px`;
  }

  // ---------- Navegación ----------
  function ir(i, arriba = true) {
    cur = Math.max(0, Math.min(S.length - 1, i));
    S.forEach((s, j) => s.classList.toggle("on", j === cur));
    S[cur].querySelectorAll("textarea").forEach(crecer);
    $("[data-num]").textContent = `${cur + 1} / ${S.length} · Índice`;
    $("[data-prev]").disabled = cur === 0;
    $("[data-next]").disabled = cur === S.length - 1;
    document.querySelectorAll("[data-pasos] button").forEach((b, j) => (j === cur ? b.setAttribute("aria-current", "step") : b.removeAttribute("aria-current")));
    try { localStorage.setItem(`ruta-paso:${ID}`, cur); } catch {}
    if (arriba) scrollTo({ top: 0 });
  }
  $("[data-prev]").addEventListener("click", () => ir(cur - 1));
  $("[data-next]").addEventListener("click", () => ir(cur + 1));
  addEventListener("keydown", (e) => {
    if (/TEXTAREA|INPUT/.test(document.activeElement.tagName) || document.activeElement.isContentEditable) return;
    if (e.key === "ArrowRight" || e.key === "PageDown") ir(cur + 1);
    if (e.key === "ArrowLeft" || e.key === "PageUp") ir(cur - 1);
    if (e.key === "Escape") cerrarMenu();
  });
  addEventListener("resize", () => S[cur]?.querySelectorAll("textarea").forEach(crecer));

  const abrirMenu = () => { $("#menu").hidden = false; $("[data-pasos] [aria-current]")?.focus(); };
  const cerrarMenu = () => ($("#menu").hidden = true);
  $("[data-num]").addEventListener("click", () => ($("#menu").hidden ? abrirMenu() : cerrarMenu()));
  $("[data-cerrar-menu]").addEventListener("click", cerrarMenu);

  $("[data-editar]").addEventListener("change", (e) => {
    const on = e.target.checked;
    document.body.classList.toggle("editando", on);
    document.querySelectorAll("#stage [data-e]").forEach((el) => (el.contentEditable = on ? "true" : "false"));
    $("[data-edit-hint]").hidden = !on;
    cerrarMenu();
  });

  // ---------- Copiar respuestas ----------
  // Las respuestas paso por paso (para la página de Notion). Antes de enviar van solo las que escribió o eligió;
  // al enviar van todas, también las propuestas que ya venían escritas.
  function respuestas(soloEscritas = false) {
    return S.map((s, i) => {
      const items = [];
      s.querySelectorAll("[data-k]").forEach((el) => {
        if (soloEscritas && typeof data[el.dataset.k] !== "string") return;
        const l = el.closest(".f")?.querySelector("label")?.textContent || el.closest("tr")?.firstElementChild?.textContent || el.dataset.k;
        items.push({ label: l.trim(), valor: (el.value || "").trim() });
      });
      s.querySelectorAll("[data-pills]").forEach((g) => {
        const sel = g.querySelector(".sel");
        const titulo = g.closest(".card")?.querySelector("h3")?.textContent || g.closest(".f")?.querySelector("label")?.textContent || "Elegido";
        items.push({ label: titulo.replace(/ · toca para elegir$/, "").trim(), valor: sel ? sel.textContent : "" });
      });
      return { titulo: s.dataset.t || `Paso ${i + 1}`, items };
    }).filter((p) => p.items.some((it) => it.valor));
  }

  function resumen() {
    const out = [];
    S.forEach((s, i) => {
      const it = [];
      s.querySelectorAll("[data-k]").forEach((el) => {
        const v = (el.value || "").trim();
        if (!v) return;
        const l = el.closest(".f")?.querySelector("label")?.textContent || el.closest("tr")?.firstElementChild?.textContent || el.dataset.k;
        it.push(`• ${l.trim()}: ${v}`);
      });
      s.querySelectorAll("[data-pills] .sel").forEach((p) => it.push(`• ${p.textContent}`));
      if (it.length) out.push(`${i + 1}. ${s.dataset.t}\n${it.join("\n")}`);
    });
    return `${nombre} · Ruta de su programa\n\n${out.join("\n\n") || "(todavía no hay respuestas)"}`;
  }
  $("[data-copiar]").addEventListener("click", async () => {
    const txt = resumen();
    try {
      await navigator.clipboard.writeText(txt);
      estado("✓ Copiado: pégalo en un mensaje");
    } catch {
      window.prompt("Copia el texto:", txt);
    }
    cerrarMenu();
  });

  // ---------- Carga ----------
  async function cargar() {
    pantalla("cargando");
    try {
      const r = await fetch(`/api/ruta?id=${ID}`);
      if (r.status === 404) return pantalla("sin-link");
      if (!r.ok) throw new Error(r.status);
      const d = await r.json();
      nombre = d.nombre || "";
      enviada = d.enviada || "";
      data = { ...(d.datos || {}), ...pendientes }; // lo que quedó sin enviar gana
      document.title = `${nombre ? `${nombre} · ` : ""}Ruta de su programa · Expansión`;
      pantalla("ruta");
      montar(d.contenido);
      if (Object.keys(pendientes).length) enviar();
      let falta = false;
      try { falta = Boolean(localStorage.getItem(PAGINA)); } catch {}
      if (falta || Object.keys(pendientes).length) marcarPagina();
    } catch {
      pantalla("error");
    }
  }
  $("[data-reintentar]").addEventListener("click", cargar);

  if (ID) cargar();
  else pantalla("sin-link");
})();
