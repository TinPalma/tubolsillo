const STORAGE_KEY = "bolsillos_sueldo_v1";

const BOLSILLOS_INICIALES = [
  { id: "comida", nombre: "Comida del mes", porcentaje: 0, saldo: 0 },
  { id: "hogar", nombre: "Hogar y cuentas", porcentaje: 0, saldo: 0 },
  { id: "transporte", nombre: "Transporte", porcentaje: 0, saldo: 0 },
  { id: "ahorro", nombre: "Ahorro", porcentaje: 0, saldo: 0 },
  { id: "ocio", nombre: "Gustos y ocio", porcentaje: 0, saldo: 0 }
];

const $ = (id) => document.getElementById(id);

function estadoInicial() {
  return {
    sueldoBase: 0,
    bolsillos: BOLSILLOS_INICIALES.map((b) => ({ ...b })),
    movimientos: [],
    historialMeses: []
  };
}

function normalizarEstado(raw) {
  const sueldoBase = Math.max(0, Math.round(Number(raw?.sueldoBase) || 0));
  const origen = Array.isArray(raw?.bolsillos) && raw.bolsillos.length
    ? raw.bolsillos
    : estadoInicial().bolsillos;

  let restante = sueldoBase;
  const bolsillos = origen.map((b) => {
    const saldo = Math.min(Math.max(0, Math.round(Number(b.saldo) || 0)), restante);
    restante = Math.max(0, restante - saldo);
    return {
      id: String(b.id),
      nombre: String(b.nombre),
      porcentaje: Math.max(0, Math.min(100, Number(b.porcentaje) || 0)),
      saldo
    };
  });

  return {
    sueldoBase,
    bolsillos,
    movimientos: Array.isArray(raw?.movimientos) ? raw.movimientos : [],
    historialMeses: Array.isArray(raw?.historialMeses) ? raw.historialMeses : []
  };
}

let estado = cargarEstado();

function cargarEstado() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizarEstado(JSON.parse(raw)) : estadoInicial();
  } catch {
    return estadoInicial();
  }
}

function guardarEstado() {
  estado = normalizarEstado(estado);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(estado));
}

function clp(valor) {
  return new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP",
    maximumFractionDigits: 0
  }).format(Math.round(valor || 0));
}

const totalAsignado = () =>
  estado.bolsillos.reduce((acc, b) => acc + Math.max(0, Number(b.saldo) || 0), 0);

const sinAsignar = () => Math.max(0, estado.sueldoBase - totalAsignado());

function recalcularPorcentajes() {
  estado.bolsillos.forEach((b) => {
    b.porcentaje = estado.sueldoBase > 0
      ? Math.max(0, Math.min(100, Math.round((b.saldo / estado.sueldoBase) * 100)))
      : 0;
  });
}

function addMov(tipo, bolsilloId, bolsillo, monto, nota, origenId = null) {
  estado.movimientos.unshift({
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
    tipo,
    bolsilloId,
    origenId,
    bolsillo,
    monto: Math.round(monto),
    nota: nota.trim(),
    fecha: new Date().toLocaleDateString("es-CL")
  });
}

function guardarSueldo() {
  const nuevo = Math.round(Number($("sueldoInput").value));
  if (Number.isNaN(nuevo) || nuevo < 0) return alert("Ingresa un sueldo válido.");
  if (nuevo < totalAsignado()) {
    return alert(`No puede ser menor a lo ya asignado (${clp(totalAsignado())}).`);
  }

  estado.sueldoBase = nuevo;
  recalcularPorcentajes();
  addMov("sueldo", null, "Sueldo base", nuevo, "Actualización de sueldo base");
  guardarEstado();
  render();
}

function asignarPorcentaje() {
  const pct = Number($("porcentajeInput").value);
  if (estado.sueldoBase <= 0) return alert("Primero guarda tu sueldo base.");
  if (Number.isNaN(pct) || pct <= 0 || pct > 100) return alert("Ingresa un % entre 1 y 100.");

  const disponible = sinAsignar();
  const monto = Math.round((estado.sueldoBase * pct) / 100);
  if (monto <= 0) return alert("Monto muy pequeño para asignar.");
  if (monto > disponible) return alert(`Solo quedan ${clp(disponible)} por asignar.`);

  const b = estado.bolsillos.find((item) => item.id === $("bolsilloAsignarSelect").value);
  if (!b) return;

  b.saldo += monto;
  recalcularPorcentajes();
  addMov("asignacion", b.id, b.nombre, monto, `${pct}% del sueldo base`);
  $("porcentajeInput").value = "";
  guardarEstado();
  render();
}

function registrarGasto() {
  const monto = Math.round(Number($("gastoMontoInput").value));
  const nota = $("gastoNotaInput").value.trim() || "Gasto sin nota";
  if (Number.isNaN(monto) || monto <= 0) return alert("Ingresa un monto mayor a 0.");

  const b = estado.bolsillos.find((item) => item.id === $("bolsilloGastoSelect").value);
  if (!b) return;
  if (monto > b.saldo) return alert(`Saldo insuficiente en ${b.nombre} (${clp(b.saldo)}).`);

  b.saldo -= monto;
  addMov("gasto", b.id, b.nombre, monto, nota);
  $("gastoMontoInput").value = "";
  $("gastoNotaInput").value = "";
  guardarEstado();
  render();
}

function traspasarSaldo() {
  const origenVal = $("traspasoOrigenSelect").value;
  const destinoId = $("traspasoDestinoSelect").value;
  const monto = Math.round(Number($("traspasoMontoInput").value));
  const nota = $("traspasoNotaInput").value.trim();

  if (Number.isNaN(monto) || monto <= 0) return alert("Ingresa un monto mayor a 0.");
  const destino = estado.bolsillos.find((b) => b.id === destinoId);
  if (!destino) return;

  if (origenVal === "sin_asignar") {
    if (monto > sinAsignar()) return alert(`Solo tienes ${clp(sinAsignar())} por asignar.`);
    destino.saldo += monto;
    recalcularPorcentajes();
    addMov(
      "traspaso_asignacion",
      destino.id,
      destino.nombre,
      monto,
      nota ? `Desde sueldo sin asignar · ${nota}` : "Desde sueldo sin asignar"
    );
  } else {
    if (origenVal === destino.id) return alert("Elige bolsillos distintos.");
    const origen = estado.bolsillos.find((b) => b.id === origenVal);
    if (!origen) return;
    if (monto > origen.saldo) return alert(`${origen.nombre} solo tiene ${clp(origen.saldo)}.`);

    origen.saldo -= monto;
    destino.saldo += monto;
    recalcularPorcentajes();
    addMov(
      "traspaso_bolsillo",
      destino.id,
      destino.nombre,
      monto,
      nota ? `Desde ${origen.nombre} · ${nota}` : `Desde ${origen.nombre}`,
      origen.id
    );
  }

  $("traspasoMontoInput").value = "";
  $("traspasoNotaInput").value = "";
  guardarEstado();
  render();
}

function crearBolsillo() {
  const nombre = $("nuevoBolsilloInput").value.trim();
  if (!nombre) return alert("Escribe un nombre para el bolsillo.");
  if (estado.bolsillos.some((b) => b.nombre.toLowerCase() === nombre.toLowerCase())) {
    return alert("Ya existe un bolsillo con ese nombre.");
  }

  const baseId = nombre
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-") || "bolsillo";

  let id = baseId;
  let n = 2;
  while (estado.bolsillos.some((b) => b.id === id)) id = `${baseId}-${n++}`;

  estado.bolsillos.push({ id, nombre, porcentaje: 0, saldo: 0 });
  $("nuevoBolsilloInput").value = "";
  guardarEstado();
  render();
}

function eliminarBolsillo(id) {
  if (estado.bolsillos.length <= 1) return alert("Debe quedar al menos un bolsillo.");
  const idx = estado.bolsillos.findIndex((b) => b.id === id);
  if (idx === -1) return;

  const b = estado.bolsillos[idx];
  if (b.saldo > 0 && !confirm(`¿Eliminar "${b.nombre}"? Sus ${clp(b.saldo)} volverán a por asignar.`)) {
    return;
  }

  estado.bolsillos.splice(idx, 1);
  guardarEstado();
  render();
}

function eliminarMovimiento(id) {
  const idx = estado.movimientos.findIndex((m) => m.id === id);
  if (idx === -1) return;
  const m = estado.movimientos[idx];

  if (m.tipo === "gasto") {
    const b = estado.bolsillos.find((x) => x.id === m.bolsilloId || x.nombre === m.bolsillo);
    if (b) b.saldo += m.monto;
  } else if (m.tipo === "asignacion" || m.tipo === "traspaso_asignacion") {
    const b = estado.bolsillos.find((x) => x.id === m.bolsilloId || x.nombre === m.bolsillo);
    if (b) {
      b.saldo = Math.max(0, b.saldo - m.monto);
      recalcularPorcentajes();
    }
  } else if (m.tipo === "traspaso_bolsillo") {
    const dest = estado.bolsillos.find((x) => x.id === m.bolsilloId);
    const orig = estado.bolsillos.find((x) => x.id === m.origenId);
    if (dest) dest.saldo = Math.max(0, dest.saldo - m.monto);
    if (orig) orig.saldo += m.monto;
    recalcularPorcentajes();
  }

  estado.movimientos.splice(idx, 1);
  guardarEstado();
  render();
}

function resumenMes() {
  const gastadoMap = {};
  estado.movimientos.forEach((m) => {
    if (m.tipo === "gasto") {
      const k = m.bolsilloId || m.bolsillo;
      gastadoMap[k] = (gastadoMap[k] || 0) + m.monto;
    }
  });

  const totalGastado = Object.values(gastadoMap).reduce((a, b) => a + b, 0);
  const detalleBolsillos = estado.bolsillos.map((b) => {
    const gastado = gastadoMap[b.id] || gastadoMap[b.nombre] || 0;
    const estimado = estado.sueldoBase > 0 ? Math.round((estado.sueldoBase * b.porcentaje) / 100) : gastado + b.saldo;
    return {
      nombre: b.nombre,
      asignado: Math.max(estimado, gastado + b.saldo),
      gastado,
      restanteAlCierre: b.saldo
    };
  });

  const ahora = new Date();
  const mesTexto = ahora.toLocaleDateString("es-CL", { month: "long", year: "numeric" });

  return {
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
    etiqueta: mesTexto.charAt(0).toUpperCase() + mesTexto.slice(1),
    sueldoBase: estado.sueldoBase,
    totalGastado,
    saldoRestanteBolsillos: totalAsignado(),
    cantidadMovimientos: estado.movimientos.length,
    detalleBolsillos
  };
}

function iniciarNuevoMes() {
  const txt = $("nuevoMesSueldoInput").value.trim();
  let sueldoMes = estado.sueldoBase;

  if (txt !== "") {
    const n = Math.round(Number(txt));
    if (Number.isNaN(n) || n < 0) return alert("Ingresa un sueldo válido.");
    sueldoMes = n;
  }

  const sumaPct = estado.bolsillos.reduce((a, b) => a + (Number(b.porcentaje) || 0), 0);
  if (sumaPct > 100) return alert(`Los porcentajes suman ${sumaPct}% (máximo 100%).`);

  if (!confirm(`¿Iniciar nuevo mes con ${clp(sueldoMes)}? Se guardará este mes en Estadísticas.`)) {
    return;
  }

  if (estado.movimientos.length > 0 || totalAsignado() > 0 || estado.sueldoBase > 0) {
    estado.historialMeses.unshift(resumenMes());
  }

  estado.sueldoBase = sueldoMes;
  estado.movimientos = [];

  let restante = sueldoMes;
  estado.bolsillos = estado.bolsillos.map((b) => {
    const pct = Math.max(0, Math.min(100, Number(b.porcentaje) || 0));
    const calc = sueldoMes > 0 ? Math.round((sueldoMes * pct) / 100) : 0;
    const saldo = Math.min(calc, restante);
    restante = Math.max(0, restante - saldo);
    return { ...b, porcentaje: pct, saldo };
  });

  if (sueldoMes > 0) addMov("sueldo", null, "Sueldo base", sueldoMes, "Inicio de nuevo mes");
  $("nuevoMesSueldoInput").value = "";
  guardarEstado();
  render();
  cambiarTab("bolsillos");
}

function exportarJSON() {
  const blob = new Blob(
    [JSON.stringify({ app: "bolsillos_sueldo", datos: normalizarEstado(estado) }, null, 2)],
    { type: "application/json" }
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `bolsillos-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function exportarExcel() {
  if (!window.XLSX) return alert("No se pudo cargar la librería de Excel.");

  const fecha = new Date().toISOString().slice(0, 10);
  const wb = XLSX.utils.book_new();

  const hojaBolsillos = XLSX.utils.json_to_sheet(
    estado.bolsillos.map((b) => ({
      Bolsillo: b.nombre,
      Porcentaje: `${b.porcentaje}%`,
      Saldo: b.saldo
    }))
  );
  XLSX.utils.book_append_sheet(wb, hojaBolsillos, "Bolsillos");

  const hojaMovimientos = XLSX.utils.json_to_sheet(
    estado.movimientos.map((m) => ({
      Fecha: m.fecha,
      Tipo: m.tipo,
      Bolsillo: m.bolsillo,
      Nota: m.nota,
      Monto: m.monto
    }))
  );
  XLSX.utils.book_append_sheet(wb, hojaMovimientos, "Movimientos");

  if (estado.historialMeses.length) {
    const hojaMeses = XLSX.utils.json_to_sheet(
      estado.historialMeses.map((mes) => ({
        Mes: mes.etiqueta,
        SueldoBase: mes.sueldoBase,
        TotalGastado: mes.totalGastado,
        SaldoRestante: mes.saldoRestanteBolsillos,
        Movimientos: mes.cantidadMovimientos
      }))
    );
    XLSX.utils.book_append_sheet(wb, hojaMeses, "Estadisticas");
  }

  XLSX.writeFile(wb, `bolsillos-${fecha}.xlsx`);
}

function exportarPDF() {
  const jsPDF = window.jspdf?.jsPDF;
  if (!jsPDF) return alert("No se pudo cargar la librería de PDF.");

  const doc = new jsPDF();
  const fecha = new Date().toISOString().slice(0, 10);
  let y = 16;

  doc.setFontSize(16);
  doc.text("Bolsillos por Sueldo - Reporte", 14, y);
  y += 8;

  doc.setFontSize(11);
  doc.text(`Sueldo base: ${clp(estado.sueldoBase)}   |   Por asignar: ${clp(sinAsignar())}`, 14, y);
  y += 10;

  doc.setFontSize(13);
  doc.text("Bolsillos", 14, y);
  y += 6;

  doc.setFontSize(10);
  estado.bolsillos.forEach((b) => {
    if (y > 275) { doc.addPage(); y = 16; }
    doc.text(`• ${b.nombre} (${b.porcentaje}%): ${clp(b.saldo)}`, 16, y);
    y += 6;
  });

  y += 6;
  doc.setFontSize(13);
  doc.text("Movimientos recientes", 14, y);
  y += 6;

  doc.setFontSize(10);
  if (!estado.movimientos.length) {
    doc.text("Sin movimientos registrados.", 16, y);
    y += 6;
  } else {
    estado.movimientos.slice(0, 25).forEach((m) => {
      if (y > 275) { doc.addPage(); y = 16; }
      const signo = m.tipo === "gasto" ? "-" : m.tipo === "traspaso_bolsillo" ? "⇄ " : "+";
      doc.text(`${m.fecha} | ${m.bolsillo} (${m.nota}): ${signo}${clp(m.monto)}`, 16, y);
      y += 6;
    });
  }

  doc.save(`bolsillos-${fecha}.pdf`);
}

$("exportarExcelBtn").addEventListener("click", exportarExcel);
$("exportarPdfBtn").addEventListener("click", exportarPDF);

function renderSelects() {
  const prev = {
    asig: $("bolsilloAsignarSelect").value,
    gasto: $("bolsilloGastoSelect").value,
    orig: $("traspasoOrigenSelect").value,
    dest: $("traspasoDestinoSelect").value
  };

  const opts = estado.bolsillos
    .map((b) => `<option value="${b.id}">${b.nombre} (${clp(b.saldo)})</option>`)
    .join("");

  $("bolsilloAsignarSelect").innerHTML = opts;
  $("bolsilloGastoSelect").innerHTML = opts;
  $("traspasoDestinoSelect").innerHTML = opts;
  $("traspasoOrigenSelect").innerHTML =
    `<option value="sin_asignar">Sueldo sin asignar (${clp(sinAsignar())})</option>${opts}`;

  if (estado.bolsillos.some((b) => b.id === prev.asig)) $("bolsilloAsignarSelect").value = prev.asig;
  if (estado.bolsillos.some((b) => b.id === prev.gasto)) $("bolsilloGastoSelect").value = prev.gasto;
  if (prev.orig === "sin_asignar" || estado.bolsillos.some((b) => b.id === prev.orig)) {
    $("traspasoOrigenSelect").value = prev.orig;
  }
  if (estado.bolsillos.some((b) => b.id === prev.dest)) $("traspasoDestinoSelect").value = prev.dest;
}

function renderBolsillos() {
  $("listaBolsillos").innerHTML = estado.bolsillos
    .map((b) => {
      const estimado = estado.sueldoBase > 0 ? Math.round((estado.sueldoBase * b.porcentaje) / 100) : 0;
      const pctRest = estimado > 0 ? Math.max(0, Math.min(100, Math.round((b.saldo / estimado) * 100))) : 0;
      const barra = pctRest <= 25 ? "bg-amber-500" : "bg-indigo-600";

      return `
        <li class="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 space-y-2">
          <div class="flex items-center justify-between gap-3">
            <div class="min-w-0">
              <strong class="text-sm font-bold text-slate-900">${b.nombre}</strong>
              <span class="ml-2 inline-flex rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">${b.porcentaje}%</span>
            </div>
            <div class="flex shrink-0 items-center gap-2.5">
              <strong class="text-base font-extrabold text-slate-900">${clp(b.saldo)}</strong>
              <button type="button" onclick="eliminarBolsillo('${b.id}')" class="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-200/80 text-xs font-bold text-slate-600 hover:bg-rose-100 hover:text-rose-700 cursor-pointer">✕</button>
            </div>
          </div>
          <div class="h-2 w-full overflow-hidden rounded-full bg-slate-200/90">
            <div class="h-full rounded-full transition-all duration-300 ${barra}" style="width:${pctRest}%"></div>
          </div>
        </li>`;
    })
    .join("");
}

function renderMovimientos() {
  if (!estado.movimientos.length) {
    $("listaMovimientos").innerHTML = `<li class="py-4 text-center text-sm text-slate-400">Sin movimientos aún.</li>`;
    return;
  }

  $("listaMovimientos").innerHTML = estado.movimientos
    .slice(0, 20)
    .map((m) => {
      const esGasto = m.tipo === "gasto";
      const esTraspaso = m.tipo === "traspaso_bolsillo";
      const signo = esGasto ? "-" : esTraspaso ? "⇄ " : "+";
      const color = esGasto ? "text-rose-600" : esTraspaso ? "text-indigo-600" : "text-emerald-600";

      return `
        <li class="flex items-center justify-between gap-3 py-3">
          <div class="min-w-0">
            <div class="truncate text-sm"><strong class="font-bold text-slate-900">${m.bolsillo}</strong> · <span class="text-slate-600">${m.nota}</span></div>
            <div class="text-xs text-slate-400">${m.fecha}</div>
          </div>
          <div class="flex shrink-0 items-center gap-2.5">
            <strong class="text-sm font-extrabold ${color}">${signo}${clp(m.monto)}</strong>
            <button type="button" onclick="eliminarMovimiento('${m.id}')" class="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer">✕</button>
          </div>
        </li>`;
    })
    .join("");
}

function renderEstadisticas() {
  const sel = $("estadisticaMesSelect");
  const prev = sel.value;
  sel.innerHTML = `<option value="actual">Mes actual</option>` + estado.historialMeses
    .map((m) => `<option value="${m.id}">${m.etiqueta} (${clp(m.totalGastado)})</option>`)
    .join("");
  if (prev === "actual" || estado.historialMeses.some((m) => m.id === prev)) sel.value = prev;

  const data = sel.value !== "actual"
    ? estado.historialMeses.find((m) => m.id === sel.value) || resumenMes()
    : resumenMes();

  const pctSueldo = data.sueldoBase > 0 ? Math.min(100, Math.round((data.totalGastado / data.sueldoBase) * 100)) : 0;

  $("resumenEstadisticaCards").innerHTML = `
    <div class="rounded-xl border border-slate-200/80 bg-slate-50 p-3.5">
      <p class="text-[11px] font-semibold uppercase text-slate-400">Sueldo base</p>
      <p class="mt-1 text-lg font-extrabold text-slate-900">${clp(data.sueldoBase)}</p>
    </div>
    <div class="rounded-xl border border-rose-200/80 bg-rose-50/70 p-3.5">
      <p class="text-[11px] font-semibold uppercase text-rose-700">Total gastado</p>
      <p class="mt-1 text-lg font-extrabold text-rose-700">${clp(data.totalGastado)}</p>
      <p class="text-[11px] text-rose-600">${pctSueldo}% del sueldo</p>
    </div>
    <div class="rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3.5">
      <p class="text-[11px] font-semibold uppercase text-emerald-700">Saldo en bolsillos</p>
      <p class="mt-1 text-lg font-extrabold text-emerald-700">${clp(data.saldoRestanteBolsillos)}</p>
      <p class="text-[11px] text-emerald-600">${data.cantidadMovimientos} movimientos</p>
    </div>`;

  $("listaEstadisticaBolsillos").innerHTML = (data.detalleBolsillos || [])
    .map((b) => {
      const ref = Math.max(b.asignado || 0, b.gastado + (b.restanteAlCierre || 0));
      const pct = ref > 0 ? Math.max(0, Math.min(100, Math.round((b.gastado / ref) * 100))) : 0;
      return `
        <li class="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 space-y-2">
          <div class="flex items-center justify-between gap-3">
            <div class="min-w-0">
              <strong class="text-sm font-bold text-slate-900">${b.nombre}</strong>
              <span class="ml-2 text-xs text-slate-500">Gastado: <strong class="text-rose-600">${clp(b.gastado)}</strong></span>
            </div>
            <span class="text-xs font-bold text-slate-700">Restante: ${clp(b.restanteAlCierre)}</span>
          </div>
          <div class="h-2 w-full overflow-hidden rounded-full bg-slate-200/90">
            <div class="h-full rounded-full bg-rose-500" style="width:${pct}%"></div>
          </div>
        </li>`;
    })
    .join("");
}
let eventoInstalacion = null;

const esIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;

const yaEstaInstalada = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  window.navigator.standalone === true;

function actualizarBannerInstalacion() {
  const box = $("instalarPwaBox");
  const btn = $("instalarPwaBtn");
  const texto = $("instalarPwaTexto");
  if (!box || !btn || !texto) return;

  if (yaEstaInstalada()) {
    box.classList.add("hidden");
    return;
  }

  if (eventoInstalacion) {
    texto.textContent = "Instálala en tu dispositivo para abrirla como aplicación independiente.";
    btn.classList.remove("hidden");
    box.classList.remove("hidden");
    return;
  }

  if (esIos()) {
    texto.textContent = "En iPhone/Safari: toca Compartir y luego «Añadir a pantalla de inicio».";
    btn.classList.add("hidden");
    box.classList.remove("hidden");
    return;
  }

  box.classList.add("hidden");
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  eventoInstalacion = e;
  actualizarBannerInstalacion();
});

window.addEventListener("appinstalled", () => {
  eventoInstalacion = null;
  actualizarBannerInstalacion();
});

$("instalarPwaBtn")?.addEventListener("click", async () => {
  if (!eventoInstalacion) return;
  eventoInstalacion.prompt();
  await eventoInstalacion.userChoice;
  eventoInstalacion = null;
  actualizarBannerInstalacion();
});

actualizarBannerInstalacion();

function render() {
  estado = normalizarEstado(estado);
  $("sueldoBaseTexto").textContent = clp(estado.sueldoBase);
  $("sinAsignarTexto").textContent = clp(sinAsignar());
  renderSelects();
  renderBolsillos();
  renderMovimientos();
  renderEstadisticas();
}

function cambiarTab(tab) {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    const activo = btn.dataset.tab === tab;
    btn.className = activo
      ? "tab-btn rounded-xl bg-indigo-600 px-2 py-2.5 text-xs font-bold text-white transition cursor-pointer"
      : "tab-btn rounded-xl px-2 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition cursor-pointer";
  });
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("hidden", panel.dataset.panel !== tab);
  });
}

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => cambiarTab(btn.dataset.tab));
});

$("guardarSueldoBtn").addEventListener("click", guardarSueldo);
$("asignarBtn").addEventListener("click", asignarPorcentaje);
$("gastarBtn").addEventListener("click", registrarGasto);
$("traspasarBtn").addEventListener("click", traspasarSaldo);
$("crearBolsilloBtn").addEventListener("click", crearBolsillo);
$("iniciarNuevoMesBtn").addEventListener("click", iniciarNuevoMes);
$("exportarJsonBtn").addEventListener("click", exportarJSON);
$("importarJsonInput").addEventListener("change", importarJSON);
$("estadisticaMesSelect").addEventListener("change", renderEstadisticas);

render();