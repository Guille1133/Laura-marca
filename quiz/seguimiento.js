// Seguimiento del quiz: cuenta quién lo abre, lo empieza, se registra y agenda (Notion "Quiz Expansión · Visitas").
// Una misma persona cuenta una vez por día. Si algo falla, el quiz sigue funcionando igual.
const seguimiento = (() => {
  const CLAVE = "quiz-visita-v1";
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  let guardado = {};
  try { guardado = JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch {}
  if (guardado.dia !== hoy) guardado = { dia: hoy, pasos: {} };
  const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(guardado)); } catch {} };

  const enviar = (cuerpo) =>
    fetch("/api/quiz-visita", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
      keepalive: true,
    });

  // De dónde viene: ?utm_source=… o la página anterior (Instagram, Google…)
  const origen = () => {
    const utm = new URLSearchParams(location.search).get("utm_source");
    if (utm) return utm;
    try {
      const host = new URL(document.referrer).hostname.replace(/^www\.|^l\.|^lm\./, "");
      if (host && host !== location.hostname) return host;
    } catch {}
    return "Directo";
  };

  const listo = guardado.id
    ? Promise.resolve(guardado.id)
    : enviar({ paso: "visita", origen: origen(), celular: matchMedia("(max-width: 760px)").matches })
        .then((r) => (r.ok ? r.json() : {}))
        .then(({ id }) => {
          if (id) { guardado.id = id; guardar(); }
          return id;
        })
        .catch(() => null);

  // Marca un paso una sola vez
  return (paso, datos = {}) =>
    listo.then((id) => {
      if (!id || guardado.pasos[paso]) return;
      guardado.pasos[paso] = true;
      guardar();
      return enviar({ paso, id, ...datos }).catch(() => {});
    });
})();
