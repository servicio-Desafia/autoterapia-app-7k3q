// Agenda local: archivo .ics con título neutro, próximas fechas y pendientes.
// No importa nada de otros módulos. Sin red, sin HTML, sin efectos al importar.
// El archivo de calendario nunca lleva temas, tareas, notas ni nombre del psicólogo.

const BARRA = String.fromCharCode(92);
const CRLF = "\r\n";
const TITULO_POR_DEFECTO = "Cita";
const RE_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
const RE_HORA = /^(\d{2}):(\d{2})$/;
const TAREA_CERRADA = ["entregada", "vista_por_psicologo", "cerrada", "descartada"];
const ROTULO_TIPO = {
  sesion: "Cita de sesión",
  seguimiento: "Cita de seguimiento",
  aplicacion_test: "Cita para un test",
  revision_fase: "Cita de revisión de fase",
  otra: "Cita",
};

const dos = (n) => String(n).padStart(2, "0");

function partesFecha(fecha) {
  const m = typeof fecha === "string" ? RE_FECHA.exec(fecha) : null;
  if (!m) return null;
  const a = Number(m[1]);
  const mes = Number(m[2]);
  const d = Number(m[3]);
  const f = new Date(Date.UTC(a, mes - 1, d));
  if (f.getUTCFullYear() !== a || f.getUTCMonth() !== mes - 1 || f.getUTCDate() !== d) return null;
  return { a, mes, d };
}

function partesHora(hora) {
  const m = typeof hora === "string" ? RE_HORA.exec(hora) : null;
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return { h, mi };
}

function aCompacto(ms) {
  const f = new Date(ms);
  return (
    String(f.getUTCFullYear()).padStart(4, "0") + dos(f.getUTCMonth() + 1) + dos(f.getUTCDate()) +
    "T" + dos(f.getUTCHours()) + dos(f.getUTCMinutes()) + dos(f.getUTCSeconds()) + "Z"
  );
}

function msUTC(fecha, hora, desfaseMin) {
  const pf = partesFecha(fecha);
  const ph = partesHora(hora);
  if (!pf) throw new RangeError("Fecha no válida");
  if (!ph) throw new RangeError("Hora no válida");
  const desfase = Number(desfaseMin);
  if (!Number.isFinite(desfase)) throw new RangeError("Desfase no válido");
  // getTimezoneOffset = UTC menos local; la hora UTC es la local más ese desfase.
  return Date.UTC(pf.a, pf.mes - 1, pf.d, ph.h, ph.mi + desfase);
}

/** Escapa texto para un valor TEXT de iCalendar: barra, punto y coma, coma y saltos. */
export function escaparTexto(texto) {
  return String(texto ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, BARRA + ";")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
}

/** Dobla una línea a 75 octetos. La continuación empieza con un espacio y cuenta dentro de los 75. */
export function doblarLinea(linea) {
  const codif = new TextEncoder();
  const salida = [];
  let actual = "";
  let octetos = 0;
  for (const c of String(linea)) {
    const n = codif.encode(c).length;
    const tope = salida.length === 0 ? 75 : 74;
    if (octetos + n > tope) {
      salida.push(actual);
      actual = "";
      octetos = 0;
    }
    actual += c;
    octetos += n;
  }
  salida.push(actual);
  return salida.join(CRLF + " ");
}

/** Convierte fecha y hora locales a UTC con formato AAAAMMDDTHHMMSSZ. */
export function fechaUTC(fecha, hora, desfaseMin) {
  return aCompacto(msUTC(fecha, hora, desfaseMin));
}

function tituloDe(config) {
  const t = typeof config?.titulo_calendario === "string" ? config.titulo_calendario.trim() : "";
  return t.length >= 1 && t.length <= 40 ? t : TITULO_POR_DEFECTO;
}

function entero(valor, min, max) {
  if (valor === "" || valor === null || valor === undefined) return null;
  const n = Number(valor);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

function limpiarId(id) { return String(id).replace(/[^A-Za-z0-9_.-]/g, ""); }

// Una cita reprogramada nace con otro id y `reemplaza_a`. En el calendario es el mismo evento:
// conserva el UID de la primera cita de la cadena y su SEQUENCE sube por encima del anterior.
function identidadDeCadena(cita, contexto) {
  const porId = new Map();
  for (const c of Array.isArray(contexto) ? contexto : []) if (c && c.id !== undefined) porId.set(c.id, c);
  const visto = new Set();
  const calcular = (c) => {
    const propia = entero(c.ics_secuencia, 0, 1000000) ?? 0;
    const previoId = typeof c.reemplaza_a === "string" && c.reemplaza_a !== "" ? c.reemplaza_a : null;
    if (previoId === null || visto.has(c.id)) return { uid: limpiarId(c.id), secuencia: propia };
    visto.add(c.id);
    const previo = porId.get(previoId);
    if (!previo) return { uid: limpiarId(previoId), secuencia: Math.max(propia, 2) };
    const base = calcular(previo);
    return { uid: base.uid, secuencia: Math.max(propia, base.secuencia + 1) };
  };
  return calcular(cita);
}

function bloqueEvento(cita, config, ahora, desfaseMin, contexto) {
  const titulo = escaparTexto(tituloDe(config));
  const inicio = msUTC(cita.fecha, cita.hora, desfaseMin);
  const duracion = entero(cita.duracion_min, 5, 480) ?? 50;
  const fin = inicio + duracion * 60000;
  const { uid, secuencia } = identidadDeCadena(cita, contexto);
  const cancelada = cita.estado === "cancelada" || cita.estado === "reprogramada";
  const lineas = [
    "BEGIN:VEVENT",
    "UID:" + uid + "@autoterapia.local",
    "SEQUENCE:" + secuencia,
    "DTSTAMP:" + aCompacto(ahora.getTime()),
    "DTSTART:" + aCompacto(inicio),
    "DTEND:" + aCompacto(fin),
    "SUMMARY:" + titulo,
    "STATUS:" + (cancelada ? "CANCELLED" : "CONFIRMED"),
  ];
  if (config?.ics_incluir_lugar === true) {
    const lugar = String(cita.lugar ?? "").trim();
    const enlace = String(cita.enlace ?? "").replace(/[\u0000-\u001f\u007f\s]/g, "");
    if (lugar) lineas.push("LOCATION:" + escaparTexto(lugar));
    if (enlace) lineas.push("URL:" + enlace);
  }
  const aviso = entero(cita.recordatorio_min, 0, 10080) ?? entero(config?.recordatorio_citas_min, 0, 10080) ?? 0;
  if (aviso > 0 && !cancelada) {
    lineas.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + titulo, "TRIGGER:-PT" + aviso + "M", "END:VALARM");
  }
  lineas.push("END:VEVENT");
  return lineas;
}

function envolver(bloques) {
  const lineas = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Autoterapia//Agenda local//ES", ...bloques.flat(), "END:VCALENDAR"];
  return lineas.map(doblarLinea).join(CRLF) + CRLF;
}

/** Un archivo .ics con una sola cita. */
export function eventoICS(cita, config, ahora, desfaseMin, contexto) {
  return envolver([bloqueEvento(cita, config ?? {}, ahora, desfaseMin, contexto ?? [cita])]);
}

/** Un archivo .ics con varias citas (las de estado válido para calendario). */
export function calendarioICS(citas, config, ahora, desfaseMin) {
  const lista = (citas ?? []).filter((c) => c && typeof c === "object");
  // La cita reemplazada no se emite: su evento lo continúa la nueva con el mismo UID.
  const reemplazadas = new Set(lista.filter((c) => typeof c.reemplaza_a === "string" && c.reemplaza_a !== "").map((c) => c.reemplaza_a));
  const bloques = lista
    .filter((c) => !(c.estado === "reprogramada" && reemplazadas.has(c.id)))
    .map((c) => bloqueEvento(c, config ?? {}, ahora, desfaseMin, lista));
  return envolver(bloques);
}

export function nombreArchivoICS(cita) {
  const f = partesFecha(cita?.fecha);
  return "cita_" + (f ? f.a + "-" + dos(f.mes) + "-" + dos(f.d) : "sin-fecha") + ".ics";
}

// ---------- próximas fechas y pendientes ----------

function hoyLocal(ahora) {
  return ahora.getFullYear() + "-" + dos(ahora.getMonth() + 1) + "-" + dos(ahora.getDate());
}

function sumarDias(fecha, dias) {
  const p = partesFecha(fecha);
  const f = new Date(Date.UTC(p.a, p.mes - 1, p.d + dias));
  return f.getUTCFullYear() + "-" + dos(f.getUTCMonth() + 1) + "-" + dos(f.getUTCDate());
}

function ordenar(items) {
  return items.sort((x, y) => {
    if (x.fecha !== y.fecha) return x.fecha < y.fecha ? -1 : 1;
    const hx = x.hora || "99:99";
    const hy = y.hora || "99:99";
    if (hx !== hy) return hx < hy ? -1 : 1;
    return x.clase < y.clase ? -1 : x.clase > y.clase ? 1 : 0;
  });
}

function itemCita(c) {
  return { clase: "cita", id: c.id, fecha: c.fecha, hora: c.hora, titulo: ROTULO_TIPO[c.tipo] ?? "Cita", estado: c.estado };
}

function itemTarea(t) {
  return { clase: "tarea", id: t.id, fecha: t.fecha_sugerida, hora: "", titulo: String(t.titulo ?? ""), estado: t.estado };
}

function seguimientosVigentes(seguimientos) {
  const ultimo = new Map();
  for (const s of seguimientos ?? []) {
    const clave = JSON.stringify(s?.objeto ?? null);
    const previo = ultimo.get(clave);
    const marca = String(s?.creado ?? s?.fecha ?? "");
    if (!previo || marca >= previo.marca) ultimo.set(clave, { s, marca });
  }
  return [...ultimo.values()].map((v) => v.s);
}

/** Fechas de los próximos `dias` días, hoy incluido: citas, fechas acordadas de tareas y seguimientos. */
export function proximas(citas, tareas, seguimientos, ahora, dias) {
  const desde = hoyLocal(ahora);
  const n = Number.isInteger(dias) && dias >= 0 ? dias : 0;
  const hasta = sumarDias(desde, n);
  const dentro = (f) => partesFecha(f) && f >= desde && f <= hasta;
  const items = [];
  for (const c of citas ?? []) {
    if ((c.estado === "propuesta" || c.estado === "confirmada") && dentro(c.fecha) && partesHora(c.hora)) items.push(itemCita(c));
  }
  for (const t of tareas ?? []) {
    if (!TAREA_CERRADA.includes(t.estado) && dentro(t.fecha_sugerida)) items.push(itemTarea(t));
  }
  for (const s of seguimientosVigentes(seguimientos)) {
    if (s.estado === "abierto" && dentro(s.fecha_proxima)) {
      items.push({ clase: "seguimiento", id: s.id, fecha: s.fecha_proxima, hora: "", titulo: "Seguimiento", estado: s.estado });
    }
  }
  return ordenar(items);
}

/**
 * Lo que quedó sin cerrar al abrir: citas confirmadas ya pasadas (falta registrar la sesión)
 * y tareas cuya fecha acordada ya pasó (quedan «para conversar», sin alerta).
 * `nuevo` es verdadero si el momento cayó después de la última apertura.
 */
export function pendientesAgenda(citas, tareas, ultimaApertura, ahora) {
  const hoy = hoyLocal(ahora);
  const desde = ultimaApertura instanceof Date ? ultimaApertura : null;
  const items = [];
  for (const c of citas ?? []) {
    if (c.estado !== "confirmada" || !partesFecha(c.fecha) || !partesHora(c.hora)) continue;
    const ph = partesHora(c.hora);
    const pf = partesFecha(c.fecha);
    const inicio = new Date(pf.a, pf.mes - 1, pf.d, ph.h, ph.mi);
    if (inicio.getTime() >= ahora.getTime()) continue;
    items.push({ ...itemCita(c), motivo: "registrar_sesion", nuevo: desde ? inicio.getTime() > desde.getTime() : true });
  }
  for (const t of tareas ?? []) {
    if (TAREA_CERRADA.includes(t.estado) || !partesFecha(t.fecha_sugerida) || t.fecha_sugerida >= hoy) continue;
    const pf = partesFecha(t.fecha_sugerida);
    const fin = new Date(pf.a, pf.mes - 1, pf.d + 1);
    items.push({ ...itemTarea(t), motivo: "para_conversar", nuevo: desde ? fin.getTime() > desde.getTime() : true });
  }
  return ordenar(items);
}
