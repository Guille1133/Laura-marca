# Laura Restrepo · Landing

Landing para agendar llamadas de diagnóstico con Laura Restrepo, sanadora energética y mentora de dones espirituales.

> Dios te dio el regalo, te toca a ti monetizarlo.

## Estructura

```
index.html               → landing para agendar llamada (/)
styles.css               → estilos compartidos (colores y fuentes en :root)
script.js                → animaciones al hacer scroll + Calendly
masterclass/index.html   → página de captura de la masterclass (/masterclass)
masterclass/gracias.html → página de gracias (/masterclass/gracias)
masterclass/masterclass.js → fecha, cuenta regresiva, formulario, WhatsApp
quiz/                    → quiz "¿Cuál es tu don?" que invita a agendar la llamada con Laura (/quiz)
presentacion/            → presentación comercial del programa EXPANSIÓN (/presentacion)
regalo/                  → regalo de la masterclass "La Física Cuántica del Dinero": plan de 5 días + Calendly (/regalo)
admision/                → formulario de admisión: se abre desde el link personal del alumno (/admision?alumno=<id>)
bienvenida/              → página de onboarding individual de cada alumno: mapa, mentorías y fechas (/bienvenida/<id>)
azul-navegante/          → formulario de onboarding de Azul Navegante (/azul-navegante)
api/registro.js          → envía los inscritos a n8n, que los guarda en Notion
api/admision.js          → guarda la admisión en la ficha del alumno en Notion ("Admisión Expansión · Alumnos"), sin n8n
api/alumno.js            → lee y guarda en Notion el mapa de cada alumno
alumnos/ y api/alumnos.js → lista con clave de los links de onboarding, para Laura (/alumnos)
quiz-resultados/         → panel con clave: visitas, registros y agendas del quiz (/quiz-resultados)
api/quiz-visita.js       → seguimiento del quiz en Notion ("Quiz Expansión · Visitas") y datos del panel
alta/ y api/alta.js      → panel con clave para dar de alta alumnos: crea su ficha con el pago y da su link personal (/alta)
ruta/ y api/ruta.js      → ruta del programa de cada alumno (/ruta/<id>): contenido y respuestas en su ficha de Notion
api/azul-navegante.js    → guarda en Notion cada formulario de Azul Navegante
assets/                  → fotos de Laura
```

## Masterclass: pendientes

- [ ] Confirmar hora y zona horaria (`masterclass/index.html` y `MASTERCLASS_START` en `masterclass.js`)
- [x] Grupo de WhatsApp en la página de gracias (`WHATSAPP_GROUP_URL` en `masterclass.js`)

## Inscritos

Cada inscripción crea una fila en la base de Notion **Inscritos Masterclass · Laura**
(flujo de n8n "Azul Navegante — Inscritos Masterclass"). Para Excel: en Notion, ••• → Exportar → CSV.

## Onboarding individual

Todo alumno entra por `/alta`: Laura carga el pago y se crea su ficha en **Admisión Expansión · Alumnos**.
Su link personal es `/bienvenida/<id>`: mientras "Admisión enviada" está vacía lo lleva al formulario
(`/admision?alumno=<id>`), que guarda las respuestas en esa misma ficha; después muestra su página privada.
El pago no se le muestra al alumno.

Cada fila de la base de Notion **Admisión Expansión · Alumnos** tiene su propia página:
`/bienvenida/<id de la fila>` (columna "Página de onboarding", se genera sola). Fechas, avances y meta
se guardan en la columna "Mapa (no editar)" con el flujo de n8n "Azul Navegante — Página de alumno Expansión";
"Próxima mentoría" y "Mentorías realizadas" se actualizan a la vez. El link es la llave: quien lo tenga puede editar.

El alumno recibe su link al terminar la admisión y Laura los tiene todos en `/alumnos`, con clave
(variables `EQUIPO_CLAVE` y `NOTION_TOKEN` en Vercel).

## Ruta del programa

`/ruta/<id>` (mismo id que `/bienvenida/<id>`) es la presentación de 18 pasos para diseñar el programa del alumno,
cómoda en el celular. Su contenido es personal, así que no está en el repo (que es público): es el primer bloque
de código HTML de la página del alumno en Notion. Lo que escribe se guarda en su ficha ("Ruta · respuestas" para
leer y "Ruta (no editar)" para la página). En `/bienvenida/<id>` aparece el botón a su ruta cuando tiene una.

## Azul Navegante

`/azul-navegante` es el formulario de onboarding que se envía después de la compra: una pregunta por pantalla, con
borrador en el navegador. Al enviarlo, `/api/azul-navegante` crea la fila en la base de Notion
**Azul Navegante · Participantes** (dentro de "Equipo Laura") con `NOTION_TOKEN`, sin n8n.
Las preguntas se editan en `PASOS` (`azul-navegante/azul-navegante.js`); cada respuesta nueva necesita su columna en la API.

## Quiz

`/quiz` revela el don de la persona (sanación, visión, canalización o guía) y la invita
a agendar la llamada (Calendly). Registra sus datos con `/api/registro`: además de nombre, correo y WhatsApp envía a n8n
`source: "quiz"` y los campos `quiz_don`, `quiz_prioridad` (Alta/Media/Baja), `quiz_etapa`,
`quiz_monetizar`, `quiz_consciencia`, `quiz_ocupacion`, `quiz_ingresos` y `quiz_inversion`.
Las preguntas y textos están en `quiz/quiz.js`.

`quiz/seguimiento.js` cuenta cada persona una vez por día en la base **Quiz Expansión · Visitas** (dentro de
"Equipo Laura"): abrió el quiz, empezó, se registró y agendó (Calendly avisa a la página al confirmar la llamada).
El origen sale de `?utm_source=` o de la página anterior: en los links de Instagram conviene usar
`/quiz?utm_source=instagram`. Los números se ven en `/quiz-resultados` (misma clave que `/alumnos`).

## Landing: pendientes

- [x] Link de Calendly en `script.js` (`CALENDLY_URL`)
- [x] Foto principal en `assets/laura.jpg` (vertical, 4:5)
- [x] Foto secundaria en `assets/laura-about.jpg` (cuadrada)
- [x] Testimonios reales (capturas originales en `Testimonios/`, fuera de git)
- [x] Historia de Laura en la sección "Sobre mí"
- [x] Llamada: gratuita, 30 minutos
- [x] Dominio: expansiondonesespirituales.com

## Ver en local

Abre `index.html` en el navegador, o:

```bash
npx serve .
```

## Deploy

Vercel publica cada push a `main` en https://expansiondonesespirituales.com (DNS en Namecheap: `A @ 216.198.79.1` y `CNAME www 7502c633041f213d.vercel-dns-017.com`; `www` redirige al dominio raíz). El dominio anterior, azulnavegante.com, venció; si se renueva, redirige al nuevo.
