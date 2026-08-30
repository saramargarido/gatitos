/* Seguimiento de peso de gatitos — vanilla JS, sin dependencias.
   Fuente de verdad: data.json en el repositorio.
   Ediciones: estado en memoria + borrador en localStorage hasta exportar. */

const LS_KEY = 'gatitos-borrador-v1';

/* Límites de variación plausible, en proporción del peso previo. Un umbral fijo en
   gramos no vale a todas las edades: 25 g/día es enorme para un recién nacido de
   130 g y normal para uno de 600 g. Los valores salen del historial real de esta
   camada (subidas hasta +21 %/día, bajadas hasta −5 %).

   La subida se mide POR DÍA, porque el crecimiento se acumula: +200 g en dos
   semanas es normal y en un día no lo es. La bajada se mide en TOTAL, sin dividir
   entre días: repartir una caída enorme entre muchos días la disimularía (592 g →
   60 g en 13 días son solo −7 %/día, pero es un error de tecleo evidente). */
const SUBIDA_MAX_DIARIA = 0.25;
const BAJADA_MAX_TOTAL = 0.10;

let base = null;      // contenido de data.json tal como se descargó
let estado = null;    // copia de trabajo con las ediciones
let grafico = null;
let modoEdicion = false;
let snapshot = null;  // estado al entrar en edición, para poder cancelar
let filtroGatito = null; // null = todos; si no, id del gatito

const $ = (id) => document.getElementById(id);

/* ---------- Utilidades de fechas ---------- */

function parseFecha(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a, m - 1, d);
}

function fechaCorta(iso) {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

function fechaLarga(iso) {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

function diasEntre(isoA, isoB) {
  return Math.round((parseFecha(isoB) - parseFecha(isoA)) / 86400000);
}

function hoyISO() {
  const f = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${f.getFullYear()}-${p(f.getMonth() + 1)}-${p(f.getDate())}`;
}

/* ---------- Estado y serialización ---------- */

function clonar(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function pesosOrdenados(datos) {
  return [...datos.pesos].sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
}

/* Objeto limpio con orden de claves fijo, para exportar y comparar. */
function normalizar(datos) {
  return {
    meta: {
      titulo: datos.meta.titulo,
      fechaNacimiento: datos.meta.fechaNacimiento,
      fechaRescate: datos.meta.fechaRescate,
      descripcion: datos.meta.descripcion,
      horaPesaje: datos.meta.horaPesaje
    },
    gatitos: datos.gatitos.map((g) => ({ id: g.id, nombre: g.nombre, color: g.color })),
    pesos: pesosOrdenados(datos).map((fila) => {
      const valores = {};
      for (const g of datos.gatitos) {
        const v = fila.valores[g.id];
        if (v && typeof v.g === 'number') {
          valores[g.id] = v.estimado ? { g: v.g, estimado: true } : { g: v.g };
        }
      }
      return { fecha: fila.fecha, valores };
    })
  };
}

/* Serializa a mano para que cada peso ocupe una línea: JSON.stringify con sangría
   expandiría { "g": 130 } a tres líneas y haría ilegibles los diffs de git. */
function serializar(datos) {
  const n = normalizar(datos);
  const txt = (v) => JSON.stringify(v);

  // Se descartan los campos ausentes: si no, JSON.stringify(undefined) devolvería
  // undefined y el archivo exportado saldría con JSON inválido.
  const meta = Object.entries(n.meta)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `    ${txt(k)}: ${txt(v)}`)
    .join(',\n');

  const gatitos = n.gatitos
    .map((g) => `    { "id": ${txt(g.id)}, "nombre": ${txt(g.nombre)}, "color": ${txt(g.color)} }`)
    .join(',\n');

  const pesos = n.pesos
    .map((fila) => {
      const valores = Object.entries(fila.valores)
        .map(([id, v]) => {
          const cuerpo = v.estimado ? `{ "g": ${v.g}, "estimado": true }` : `{ "g": ${v.g} }`;
          return `        ${txt(id)}: ${cuerpo}`;
        })
        .join(',\n');
      const bloque = valores ? `{\n${valores}\n      }` : '{}';
      return `    {\n      "fecha": ${txt(fila.fecha)},\n      "valores": ${bloque}\n    }`;
    })
    .join(',\n');

  return `{\n  "meta": {\n${meta}\n  },\n  "gatitos": [\n${gatitos}\n  ],\n  "pesos": [\n${pesos}\n  ]\n}\n`;
}

function hayCambios() {
  return serializar(estado) !== serializar(base);
}

function guardarBorrador() {
  if (hayCambios()) {
    localStorage.setItem(LS_KEY, JSON.stringify({ guardado: Date.now(), datos: estado }));
  } else {
    localStorage.removeItem(LS_KEY);
  }
}

/* ---------- Consultas sobre los datos ---------- */

function valorEn(fila, idGatito) {
  const v = fila.valores[idGatito];
  return v && typeof v.g === 'number' ? v : null;
}

/* Última fila anterior a `fechaISO` con valor para el gatito. */
function valorAnterior(idGatito, fechaISO) {
  const filas = pesosOrdenados(estado).filter((f) => f.fecha < fechaISO);
  for (let i = filas.length - 1; i >= 0; i--) {
    const v = valorEn(filas[i], idGatito);
    if (v) return { fecha: filas[i].fecha, ...v };
  }
  return null;
}

function serieGatito(idGatito) {
  return pesosOrdenados(estado)
    .map((f) => ({ fecha: f.fecha, valor: valorEn(f, idGatito) }))
    .filter((p) => p.valor);
}

/* Ganancia media: (último − primero) / días transcurridos. */
function gananciaMedia(idGatito) {
  const serie = serieGatito(idGatito);
  if (serie.length < 2) return null;
  const primero = serie[0];
  const ultimo = serie[serie.length - 1];
  const dias = diasEntre(primero.fecha, ultimo.fecha);
  return dias > 0 ? (ultimo.valor.g - primero.valor.g) / dias : null;
}

/* ---------- Render: cabecera ---------- */

function renderCabecera() {
  const edad = diasEntre(estado.meta.fechaNacimiento, hoyISO());
  $('subtitulo').textContent =
    `Día ${edad} de vida · nacidos el ${fechaLarga(estado.meta.fechaNacimiento)}`;
  $('descripcion').textContent = estado.meta.descripcion;
}

/* ---------- Render: tarjetas ---------- */

function renderTarjetas() {
  const cont = $('tarjetas');
  cont.innerHTML = '';
  const edad = diasEntre(estado.meta.fechaNacimiento, hoyISO());

  for (const g of estado.gatitos) {
    const serie = serieGatito(g.id);
    const ultimo = serie[serie.length - 1] || null;
    const previo = serie.length > 1 ? serie[serie.length - 2] : null;

    let pesoHTML = '—';
    if (ultimo) {
      pesoHTML = `${ultimo.valor.g} g${ultimo.valor.estimado ? '<span class="est">*</span>' : ''}`;
    }

    let gananciaHTML = 'sin datos previos';
    if (ultimo && previo) {
      const dif = ultimo.valor.g - previo.valor.g;
      const dias = diasEntre(previo.fecha, ultimo.fecha);
      const clase = dif >= 0 ? 'ganancia-pos' : 'ganancia-neg';
      const signo = dif >= 0 ? '+' : '';
      // Con pesajes irregulares el total no se puede comparar entre gatitos:
      // si el intervalo es mayor de un día se muestra también el ritmo diario.
      const sufijo =
        dias > 1
          ? ` en ${dias} días · ${signo}${(dif / dias).toFixed(1)} g/día`
          : ' desde el anterior';
      gananciaHTML = `<span class="${clase}">${signo}${dif} g</span>${sufijo}`;
    }

    // Cuándo fue el último pesaje: con pesaje irregular, saber si el dato es de
    // hoy o de hace una semana cambia cómo se lee la tarjeta.
    let desde = '';
    if (ultimo) {
      const d = diasEntre(ultimo.fecha, hoyISO());
      desde = d <= 0 ? 'pesado hoy' : d === 1 ? 'pesado ayer' : `pesado hace ${d} días`;
      if (d >= 3) desde = `<span class="pesaje-viejo">${desde}</span>`;
    }

    const el = document.createElement('article');
    el.className = 'tarjeta';
    el.style.setProperty('--color-gatito', g.color);
    el.innerHTML = `
      <div class="nombre"><span class="punto"></span>${g.nombre}</div>
      <p class="peso">${pesoHTML}</p>
      <div class="detalle">${gananciaHTML}</div>
      <div class="detalle">${edad} días de vida · ${desde}</div>
    `;
    cont.appendChild(el);
  }
}

/* ---------- Render: estadísticas ---------- */

function renderEstadisticas() {
  const ul = $('estadisticas');
  ul.innerHTML = '';
  const ganancias = [];

  for (const g of estado.gatitos) {
    const gan = gananciaMedia(g.id);
    if (gan !== null) ganancias.push(gan);
    const li = document.createElement('li');
    li.innerHTML = `
      <span class="punto" style="background:${g.color}"></span>
      ${g.nombre}
      <span class="valor">${gan === null ? '—' : `+${gan.toFixed(1)} g/día`}</span>
    `;
    ul.appendChild(li);
  }

  if (ganancias.length) {
    const media = ganancias.reduce((s, v) => s + v, 0) / ganancias.length;
    const li = document.createElement('li');
    li.className = 'media-camada';
    li.innerHTML = `Media de la camada <span class="valor">+${media.toFixed(1)} g/día</span>`;
    ul.appendChild(li);
  }
}

/* ---------- Render: filtros del gráfico ---------- */

/* Texto legible sobre un fondo de color (fórmula de luminancia relativa). */
function textoSobre(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, v, a] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  const lum = 0.2126 * r + 0.7152 * v + 0.0722 * a;
  return lum > 0.45 ? '#2d2a26' : '#ffffff';
}

function renderFiltros() {
  const cont = $('filtros-grafico');
  cont.innerHTML = '';

  const opciones = [{ id: null, nombre: 'Todos', color: null }, ...estado.gatitos];

  for (const op of opciones) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip' + (filtroGatito === op.id ? ' activo' : '');
    btn.setAttribute('aria-pressed', filtroGatito === op.id ? 'true' : 'false');
    if (op.color) {
      btn.style.setProperty('--color-chip', op.color);
      btn.style.setProperty('--texto-chip', textoSobre(op.color));
      btn.innerHTML = `<span class="punto" style="background:${op.color}"></span>${op.nombre}`;
    } else {
      btn.textContent = op.nombre;
    }
    btn.addEventListener('click', () => {
      filtroGatito = op.id;
      renderFiltros();
      renderGrafico();
    });
    cont.appendChild(btn);
  }
}

/* ---------- Render: gráfico ---------- */

function renderGrafico() {
  const filas = pesosOrdenados(estado);
  const visibles = filtroGatito
    ? estado.gatitos.filter((g) => g.id === filtroGatito)
    : estado.gatitos;

  // Eje X lineal en días de vida: los pesajes ya no son diarios, así que la
  // separación entre puntos debe ser proporcional al tiempo transcurrido.
  const dia = (f) => diasEntre(estado.meta.fechaNacimiento, f.fecha);

  const datasets = visibles.map((g) => {
    const puntos = [];
    const estimados = [];
    for (const f of filas) {
      const v = valorEn(f, g.id);
      if (!v) continue;
      puntos.push({ x: dia(f), y: v.g, fecha: f.fecha, estimado: Boolean(v.estimado) });
      estimados.push(Boolean(v.estimado));
    }
    return {
      label: g.nombre,
      data: puntos,
      borderColor: g.color,
      backgroundColor: g.color,
      tension: 0.25,
      pointRadius: estimados.map((e) => (e ? 4.5 : 2.5)),
      pointHitRadius: 12,
      pointBackgroundColor: estimados.map((e) => (e ? '#ffffff' : g.color)),
      pointBorderColor: g.color,
      pointBorderWidth: estimados.map((e) => (e ? 2 : 1))
    };
  });

  // Media de la camada por fecha (solo valores presentes)
  const medias = [];
  for (const f of filas) {
    const vals = estado.gatitos
      .map((g) => valorEn(f, g.id))
      .filter(Boolean)
      .map((v) => v.g);
    if (vals.length) {
      medias.push({ x: dia(f), y: vals.reduce((s, v) => s + v, 0) / vals.length, fecha: f.fecha });
    }
  }
  datasets.push({
    label: 'Media camada',
    data: medias,
    borderColor: '#9e9e9e',
    borderDash: [6, 4],
    borderWidth: 1.5,
    pointRadius: 0,
    tension: 0.25
  });

  const config = {
    type: 'line',
    data: { datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      parsing: false,
      interaction: { mode: 'nearest', axis: 'x', intersect: false },
      plugins: {
        legend: {
          labels: { boxWidth: 12, boxHeight: 12, font: { size: 11 } }
        },
        tooltip: {
          callbacks: {
            title(items) {
              const p = items[0].raw;
              return `${fechaLarga(p.fecha)} · día ${p.x}`;
            },
            label(ctx) {
              if (ctx.dataset.label === 'Media camada') {
                return ` Media: ${ctx.parsed.y.toFixed(1)} g`;
              }
              const marca = ctx.raw.estimado ? ' (estimado)' : '';
              return ` ${ctx.dataset.label}: ${ctx.parsed.y} g${marca}`;
            }
          }
        }
      },
      scales: {
        y: {
          title: { display: true, text: 'Peso (g)' },
          ticks: { font: { size: 11 } }
        },
        x: {
          type: 'linear',
          title: { display: true, text: 'Días de vida' },
          ticks: {
            font: { size: 11 },
            maxRotation: 45,
            callback: (v) => (Number.isInteger(v) ? v : '')
          }
        }
      }
    }
  };

  if (grafico) {
    grafico.data = config.data;
    grafico.options = config.options;
    grafico.update();
  } else {
    grafico = new Chart($('grafico'), config);
  }
}

/* ---------- Render: tabla editable ---------- */

function renderTabla() {
  const thead = $('tabla-pesos').querySelector('thead');
  const tbody = $('tabla-pesos').querySelector('tbody');

  thead.innerHTML = `
    <tr>
      <th>Fecha</th>
      ${estado.gatitos
        .map((g) => `<th><span class="punto" style="background:${g.color}"></span>${g.nombre}</th>`)
        .join('')}
      ${modoEdicion ? '<th></th>' : ''}
    </tr>
  `;

  tbody.innerHTML = '';
  for (const fila of pesosOrdenados(estado)) {
    const tr = document.createElement('tr');
    tr.dataset.fecha = fila.fecha;

    const tdFecha = document.createElement('td');
    tdFecha.className = 'fecha';
    tdFecha.textContent = fechaCorta(fila.fecha);
    tr.appendChild(tdFecha);

    for (const g of estado.gatitos) {
      const v = valorEn(fila, g.id);

      // Modo lectura: texto plano, sin campos editables
      if (!modoEdicion) {
        const td = document.createElement('td');
        td.className = 'celda-valor' + (v ? '' : ' vacia');
        td.innerHTML = v ? `${v.g}${v.estimado ? '<span class="est">*</span>' : ''}` : '—';
        tr.appendChild(td);
        continue;
      }

      const td = document.createElement('td');
      td.className = 'celda-peso';

      const input = document.createElement('input');
      input.type = 'number';
      input.inputMode = 'numeric';
      input.min = '0';
      input.step = '1';
      input.value = v ? v.g : '';
      input.setAttribute('aria-label', `${g.nombre} — ${fechaLarga(fila.fecha)}`);
      // Se confirma en cada pulsación, no solo en `change`: en iOS el primer toque
      // sobre "Guardar" puede limitarse a cerrar el teclado y no llegar al botón.
      input.addEventListener('input', () => {
        avisarSalto(input, g.id, fila.fecha);
        cambiarPeso(input, g.id, fila.fecha);
      });
      td.appendChild(input);

      const btnEst = document.createElement('button');
      btnEst.type = 'button';
      btnEst.className = 'btn-estimado' + (v && v.estimado ? ' activo' : '');
      btnEst.textContent = '*';
      btnEst.title = 'Marcar como estimado';
      btnEst.setAttribute('aria-label', `Marcar estimado: ${g.nombre} — ${fechaLarga(fila.fecha)}`);
      btnEst.setAttribute('aria-pressed', v && v.estimado ? 'true' : 'false');
      btnEst.addEventListener('click', () => alternarEstimado(g.id, fila.fecha));
      td.appendChild(btnEst);

      tr.appendChild(td);
    }

    if (modoEdicion) {
      const tdBorrar = document.createElement('td');
      const btnBorrar = document.createElement('button');
      btnBorrar.type = 'button';
      btnBorrar.className = 'btn-borrar-fila';
      btnBorrar.textContent = '✕';
      btnBorrar.title = 'Borrar fila';
      btnBorrar.setAttribute('aria-label', `Borrar fila del ${fechaLarga(fila.fecha)}`);
      btnBorrar.addEventListener('click', () => borrarFila(fila.fecha));
      tdBorrar.appendChild(btnBorrar);
      tr.appendChild(tdBorrar);
    }

    tbody.appendChild(tr);
  }

  // Los pesajes ya no son diarios: lo más probable es que estés apuntando el de hoy
  $('nueva-fecha').value = hoyISO();
}

/* ---------- Ediciones ---------- */

function filaPorFecha(fechaISO) {
  return estado.pesos.find((f) => f.fecha === fechaISO);
}

function cambiarPeso(input, idGatito, fechaISO) {
  const fila = filaPorFecha(fechaISO);
  if (!fila) return;
  const texto = input.value.trim();

  if (texto === '') {
    delete fila.valores[idGatito]; // celda vacía = sin pesaje
  } else {
    const n = Number(texto);
    if (!Number.isFinite(n) || n < 0) return;
    const previo = fila.valores[idGatito];
    fila.valores[idGatito] = { g: n };
    if (previo && previo.estimado) fila.valores[idGatito].estimado = true;
  }
  trasEdicion();
}

function alternarEstimado(idGatito, fechaISO) {
  const fila = filaPorFecha(fechaISO);
  const v = fila && fila.valores[idGatito];
  if (!v || typeof v.g !== 'number') return; // sin valor no hay nada que marcar
  if (v.estimado) delete v.estimado;
  else v.estimado = true;
  trasEdicion();
  renderTabla(); // refresca el estado visual del botón
}

function borrarFila(fechaISO) {
  if (!confirm(`¿Borrar la fila del ${fechaLarga(fechaISO)}?`)) return;
  estado.pesos = estado.pesos.filter((f) => f.fecha !== fechaISO);
  trasEdicion();
  renderTabla();
}

function anadirDia() {
  const fecha = $('nueva-fecha').value;
  if (!fecha) return;
  if (filaPorFecha(fecha)) {
    alert(`Ya existe una fila para el ${fechaLarga(fecha)}.`);
    return;
  }
  estado.pesos.push({ fecha, valores: {} });
  trasEdicion();
  renderTabla();
  // Enfoca el primer input de la fila nueva
  const tr = document.querySelector(`tr[data-fecha="${fecha}"]`);
  if (tr) {
    tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const primero = tr.querySelector('input');
    if (primero) primero.focus();
  }
}

/* Aviso de salto poco plausible mientras se teclea. No bloquea. */
function avisarSalto(input, idGatito, fechaISO) {
  const celda = input.parentElement;
  const previoMsj = celda.querySelector('.msj-salto');
  if (previoMsj) previoMsj.remove();
  input.classList.remove('aviso-salto');

  const n = Number(input.value);
  if (input.value.trim() === '' || !Number.isFinite(n)) return;

  const previo = valorAnterior(idGatito, fechaISO);
  if (!previo) return;

  const dias = Math.max(1, diasEntre(previo.fecha, fechaISO));
  const variacion = (n - previo.g) / previo.g; // proporción acumulada

  let motivo = null;
  if (variacion / dias > SUBIDA_MAX_DIARIA) motivo = '¿Error?';
  else if (variacion < -BAJADA_MAX_TOTAL) motivo = '¿Bajada real?';
  if (!motivo) return;

  input.classList.add('aviso-salto');
  const msj = document.createElement('span');
  msj.className = 'msj-salto';
  const cuando = dias === 1 ? fechaCorta(previo.fecha) : `${fechaCorta(previo.fecha)}, ${dias} d`;
  msj.textContent = `${motivo} ${previo.g} g el ${cuando}`;
  celda.appendChild(msj);
}

/* Tras cada edición: refrescar vistas sin tocar la tabla, para no perder el foco
   del input. En modo edición no se persiste nada: solo al pulsar "Guardar". */
function trasEdicion() {
  renderTarjetas();
  renderEstadisticas();
  renderGrafico();
}

/* ---------- Modo edición ---------- */

function entrarEdicion() {
  modoEdicion = true;
  snapshot = clonar(estado);
  renderTabla();
  actualizarUIEdicion();
}

function guardarEdicion() {
  modoEdicion = false;
  snapshot = null;
  guardarBorrador();
  renderTabla();
  actualizarUIEdicion();
}

function cancelarEdicion() {
  const huboCambios = serializar(estado) !== serializar(snapshot);
  if (huboCambios && !confirm('Se perderán los cambios de esta edición. ¿Salir igualmente?')) return;
  estado = clonar(snapshot);
  modoEdicion = false;
  snapshot = null;
  renderTarjetas();
  renderEstadisticas();
  renderGrafico();
  renderTabla();
  actualizarUIEdicion();
}

/* ---------- Barra inferior ---------- */

/* Muestra la barra de edición, o la de cambios sin exportar, o ninguna. */
function actualizarUIEdicion() {
  const cambios = hayCambios();
  $('barra-edicion').classList.toggle('oculto', !modoEdicion);
  $('barra-cambios').classList.toggle('oculto', modoEdicion || !cambios);
  $('barra-inferior').classList.toggle('oculto', !modoEdicion && !cambios);
  $('controles-edicion').classList.toggle('oculto', !modoEdicion);
  $('seccion-tabla').classList.toggle('editando', modoEdicion);
  $('btn-editar').classList.toggle('oculto', modoEdicion);
}

function mostrarBannerBorrador(guardadoMs) {
  const f = new Date(guardadoMs);
  const p = (n) => String(n).padStart(2, '0');
  $('banner-borrador-texto').textContent =
    `Borrador local recuperado (${p(f.getDate())}/${p(f.getMonth() + 1)} ` +
    `${p(f.getHours())}:${p(f.getMinutes())}). Aún no está en data.json.`;
  $('banner-borrador').classList.remove('oculto');
}

/* ---------- Exportar ---------- */

function descargarJSON() {
  const blob = new Blob([serializar(estado)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'data.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function copiarJSON(boton) {
  const texto = serializar(estado);
  const original = boton.textContent;
  try {
    await navigator.clipboard.writeText(texto);
    boton.textContent = '✓ Copiado';
  } catch {
    // Fallback para contextos sin Clipboard API
    const ta = document.createElement('textarea');
    ta.value = texto;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    boton.textContent = '✓ Copiado';
  }
  setTimeout(() => (boton.textContent = original), 1500);
}

/* ---------- Arranque ---------- */

function renderTodo() {
  renderCabecera();
  renderTarjetas();
  renderEstadisticas();
  renderFiltros();
  renderGrafico();
  renderTabla();
  actualizarUIEdicion();
}

async function init() {
  try {
    const resp = await fetch('data.json', { cache: 'no-store' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    base = await resp.json();
  } catch (e) {
    document.querySelector('main').innerHTML =
      `<section class="seccion"><h2>Error</h2>
       <p>No se pudo cargar <code>data.json</code> (${e.message}).
       Comprueba que el archivo existe en el repositorio.</p></section>`;
    return;
  }

  estado = clonar(base);

  // ¿Hay un borrador local con cambios pendientes?
  try {
    const crudo = localStorage.getItem(LS_KEY);
    if (crudo) {
      const borrador = JSON.parse(crudo);
      if (serializar(borrador.datos) !== serializar(base)) {
        estado = borrador.datos;
        mostrarBannerBorrador(borrador.guardado);
      } else {
        localStorage.removeItem(LS_KEY); // ya está en data.json
      }
    }
  } catch {
    localStorage.removeItem(LS_KEY);
  }

  renderTodo();

  $('btn-editar').addEventListener('click', entrarEdicion);
  $('btn-guardar').addEventListener('click', guardarEdicion);
  $('btn-cancelar').addEventListener('click', cancelarEdicion);
  $('btn-anadir-dia').addEventListener('click', anadirDia);
  $('btn-descargar').addEventListener('click', descargarJSON);
  $('btn-descargar-2').addEventListener('click', descargarJSON);
  $('btn-copiar').addEventListener('click', (e) => copiarJSON(e.currentTarget));
  $('btn-copiar-2').addEventListener('click', (e) => copiarJSON(e.currentTarget));

  // Los cambios en curso viven solo en memoria: avisa si se cierra la pestaña
  window.addEventListener('beforeunload', (e) => {
    if (modoEdicion && serializar(estado) !== serializar(snapshot)) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  $('btn-mantener-borrador').addEventListener('click', () => {
    $('banner-borrador').classList.add('oculto');
  });
  $('btn-descartar-borrador').addEventListener('click', () => {
    localStorage.removeItem(LS_KEY);
    estado = clonar(base);
    $('banner-borrador').classList.add('oculto');
    renderTodo();
  });
}

init();
