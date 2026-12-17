// Dos repartos independientes y cuál de los dos está activo (lo elige logística; el repartidor lo sigue).
const CLAVES = { ejemplo: 'demo-reparto-ejemplo-v2', propio: 'demo-reparto-propio-v2' };
const CLAVE_ACTIVO = 'demo-reparto-activo-v2';
const CLAVE_GUIA = 'demo-reparto-guia-v2'; // la guía de inicio se muestra una vez, y de nuevo al reiniciar los datos
const activo = () => (localStorage.getItem(CLAVE_ACTIVO) === 'ejemplo' ? 'ejemplo' : 'propio');
const clave = () => CLAVES[activo()];
const PARQUE = window.CONFIG?.PARQUE ?? Datos.PARQUE_POR_DEFECTO;
const $ = (id) => document.getElementById(id);

let estado = leer();
let ocupado = false;
let vacioAntes; // para abrir el formulario solo cuando el reparto queda vacío
let borrador = null; // alta pendiente de confirmar

function leer(k = clave()) {
  try {
    const s = JSON.parse(localStorage.getItem(k));
    if (s?.version === 2) return s;
  } catch { /* datos dañados: se empieza de nuevo */ }
  const s = k === CLAVES.ejemplo ? Estado.ejemplo(PARQUE) : Estado.vacio(PARQUE);
  localStorage.setItem(k, JSON.stringify(s));
  return s;
}

const guardar = (k = clave(), s = estado) => localStorage.setItem(k, JSON.stringify(s));

function avisar(texto, error = false) {
  $('aviso').hidden = !texto;
  $('aviso').textContent = texto ?? '';
  $('aviso').classList.toggle('error', error);
}

function el(etiqueta, props = {}, ...hijos) {
  const e = Object.assign(document.createElement(etiqueta), props);
  e.append(...hijos);
  return e;
}

const ROLES = ['logistica', 'repartidor'];
const rol = () => (ROLES.includes(location.hash.slice(1)) ? location.hash.slice(1) : null);
const claseDe = (p) => (p.visitada ? 'visitada' : p.urgente ? 'urgente' : '');

// Aplica un cambio sobre el último estado guardado (puede haber otra pestaña) y recalcula si hace falta.
async function cambiar(accion) {
  estado = leer();
  const antes = new Set(estado.paradas.map((p) => p.pid));
  const reparto = activo();
  resaltado = null;
  const resultado = accion(estado);
  if (resultado.error) { avisar(resultado.error, true); render(); return false; }
  guardar();
  avisar();
  render();
  if (resultado.recalcular) {
    await recalcular();
    if (activo() === reparto && estado.calculada && !estado.desactualizada) anunciarRecalculo(antes);
  }
  return true;
}

// Con la ruta ya generada, agregar la recalcula sola: los botones lo dicen antes de tocarlos.
function textoBotones(yaPendiente = Boolean(Estado.pendienteDe(estado, $('cliente').value))) {
  const sola = estado.calculada && rol() === 'logistica';
  $('agregar').textContent = yaPendiente ? 'Actualizar pedido' : sola ? 'Agregar y recalcular la ruta' : 'Agregar a la ruta';
  $('confirmar').textContent = sola ? 'Confirmar y recalcular la ruta' : 'Confirmar ubicación';
}

// Tras un recálculo automático el orden puede cambiar sin que se note: se dice qué pasó y se marca la parada nueva.
let resaltado = null;
function anunciarRecalculo(antes) {
  const nueva = estado.paradas.find((p) => !antes.has(p.pid));
  if (nueva) {
    const lugar = estado.paradas.indexOf(nueva) + 1;
    avisar(`Ruta actualizada: ${Estado.cliente(estado, nueva.cid).nombre} quedó en el lugar ${lugar} de ${estado.paradas.length}.`);
    resaltado = nueva.pid;
  } else if ([...antes].some((pid) => !estado.paradas.some((p) => p.pid === pid))) {
    avisar('Ruta actualizada: se quitó la parada y se recalculó el orden.');
  } else avisar('Ruta actualizada: se recalculó el orden.');
  render();
  const fila = document.querySelector('#paradas li.nueva');
  fila?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  setTimeout(() => { resaltado = null; fila?.classList.remove('nueva'); }, 6000);
}

async function recalcular() {
  if (ocupado) return;
  ocupado = true;
  const k = clave(); // si logística cambia de reparto mientras Google responde, el resultado va al reparto que lo pidió
  render();
  avisar('Calculando el orden con Google…');
  const aviso = (texto, error) => { if (clave() === k) avisar(texto, error); }; // no mostrar en otro reparto lo que pasó en este
  let e = leer(k);
  try {
    const consulta = Estado.consulta(e, PARQUE);
    const { orden, tramos } = await Estado.planificar(consulta, Google.rutear);
    e = leer(k);
    if (Estado.aplicarRuta(e, consulta.huella, orden, tramos)) aviso();
    else {
      e.desactualizada = e.calculada;
      aviso('El reparto cambió mientras se calculaba. Tocá "Recalcular".', true);
    }
  } catch (err) {
    e = leer(k);
    e.desactualizada = e.calculada;
    aviso(`No se pudo calcular la ruta: ${err.message} ${e.calculada ? 'Se mantiene el último orden.' : 'Tocá "Generar ruta" para reintentar.'}`, true);
  }
  guardar(k, e);
  estado = leer();
  ocupado = false;
  render(true);
}

function ayudaDeRuta() {
  if (ocupado) return 'Google está calculando el orden de visita.';
  if (!Estado.pendientes(estado).length) return 'Sumá paradas arriba: Cargar pedido o tocá un punto del mapa.';
  if (!estado.calculada) return 'Google ordena las paradas saliendo y volviendo al parque industrial. Las urgentes van primero.';
  if (estado.desactualizada) return 'El orden quedó desactualizado. Tocá Recalcular para actualizar lista y mapa.';
  return 'La ruta está al día y se actualiza sola al sumar o quitar paradas.';
}

function mostrarEstadoMapa(texto, error = false) {
  $('mapa-estado').hidden = !texto;
  $('mapa-estado').textContent = texto || '';
  $('mapa-estado').classList.toggle('error', error);
}

function textoGuiaMapa() {
  if (borrador) return 'Ubicación a confirmar: mové el punto naranja y confirmá en la tarjeta del mapa';
  if (rol() === 'repartidor') {
    return estado.calculada
      ? 'Mapa listo. Arrastrá para mirar. Los números coinciden con la lista.'
      : 'Mapa listo. Todavía no se generó la ruta: vas a ver las paradas y, después, el recorrido.';
  }
  return 'Para agregar una parada o pedido que no corresponda a un cliente de la lista, tocá su ubicación en el mapa y completá los datos.';
}

function actualizarModoMapa() {
  $('mapa-modo').textContent = textoGuiaMapa();
  $('mapa-guia').classList.toggle('indicacion', rol() === 'logistica' && !borrador);
  $('mapa-guia').classList.toggle('confirmar', Boolean(borrador));
  $('leyenda-borrador').hidden = !borrador;
}

function renderResumen() {
  if (!estado.paradas.length) {
    return $('resumen').replaceChildren(el('div', {}, rol() === 'logistica'
      ? `Sin paradas todavía · ${estado.clientes.length} clientes para elegir`
      : 'Sin paradas todavía'));
  }
  const hechas = Estado.visitadas(estado).length;
  const fuera = estado.clientes.length - new Set(estado.paradas.map((p) => p.cid)).size;
  const resumen = `${estado.paradas.length} paradas · ${hechas} visitadas`;
  const lineas = [el('div', {}, rol() === 'logistica'
    ? `${resumen} · ${fuera} ${fuera === 1 ? 'cliente' : 'clientes'} fuera de la ruta`
    : resumen)];
  if (rol() === 'logistica') {
    lineas.push(el('div', {}, `Pendientes: ${Estado.pendientes(estado).length} de ${Estado.MAXIMO}`));
  }
  if (estado.calculada) {
    const { metros, milis } = Estado.totales(estado);
    const min = Math.round(milis / 60000);
    lineas.push(el('strong', {}, `${(metros / 1000).toFixed(1)} km · ${Math.floor(min / 60)} h ${min % 60} min de manejo (estimado)`));
  } else if (rol() === 'logistica') lineas.push(el('div', {}, 'Ruta sin generar.'));
  if (estado.desactualizada) lineas.push(el('div', { className: 'desactualizada' }, 'Orden desactualizado. Tocá Recalcular.'));
  $('resumen').replaceChildren(...lineas);
}

function renderLista() {
  if (!estado.paradas.length) {
    if (rol() !== 'logistica') {
      return $('paradas').replaceChildren(el('li', { className: 'vacia' }, 'Todavía no hay paradas en este reparto.'));
    }
    // En logística el panel ya dice cómo seguir (pasos 1 y 2): esta sección se oculta mientras no hay paradas.
    return $('paradas').replaceChildren(el('li', { className: 'vacia vacio' }, 'Todavía no hay paradas. Sumalas en el paso 1.'));
  }
  $('paradas').replaceChildren(...estado.paradas.map((p, i) => {
    const c = Estado.cliente(estado, p.cid);
    const cabeza = el('div', { className: 'parada-cabeza' }, el('strong', {}, c.nombre));
    if (!p.visitada && rol() === 'logistica') {
      cabeza.append(el('button', { type: 'button', className: 'secundario', disabled: ocupado,
        onclick: () => confirm(`¿Sacar a ${c.nombre} de la ruta?${estado.calculada ? ' El orden se recalcula solo.' : ''}`) && cambiar((s) => Estado.darDeBaja(s, p.pid)) }, 'Dar de baja'));
    }
    const datos = el('div', { className: 'parada' }, cabeza, el('small', {}, `${c.direccion} · ${p.pedido}`));
    if (p.urgente) datos.append(el('span', { className: 'etiqueta' }, 'URGENTE'));
    if (p.visitada) datos.append(el('small', {}, 'Visitada'));
    return el('li', { className: p.visitada ? 'visitada' : p.pid === resaltado ? 'nueva' : '' }, el('span', { className: `numero ${claseDe(p)}` }, i + 1), datos);
  }));
}

function renderSiguiente() {
  if (!estado.paradas.length) {
    return $('siguiente').replaceChildren(
      el('h2', {}, 'Próxima parada'),
      el('p', {}, 'Logística todavía no armó un reparto.'),
      activo() === 'ejemplo' ? '' : el('button', { type: 'button', className: 'secundario', disabled: ocupado, onclick: () => activarReparto('ejemplo') }, 'Ver reparto de ejemplo'),
    );
  }
  if (!estado.calculada) {
    return $('siguiente').replaceChildren(
      el('h2', {}, 'Próxima parada'),
      el('p', {}, 'Todavía no se generó la ruta.'),
      el('p', { className: 'ayuda' }, 'Cuando Logística genere la ruta, acá vas a ver a quién hay que ir.'),
    );
  }
  const p = Estado.pendientes(estado)[0];
  if (!p) {
    return $('siguiente').replaceChildren(
      el('h2', {}, 'Próxima parada'),
      el('p', {}, 'No quedan paradas pendientes. Volvé al parque industrial.'),
    );
  }
  const c = Estado.cliente(estado, p.cid);
  const nro = estado.paradas.indexOf(p) + 1;
  $('siguiente').replaceChildren(
    el('h2', {}, `Próxima parada: ${nro}`),
    el('div', {}, el('strong', {}, c.nombre)),
    el('div', {}, `${c.direccion} · ${p.pedido}${p.urgente ? ' · URGENTE' : ''}`),
    el('button', { type: 'button', disabled: ocupado, onclick: () => cambiar((s) => Estado.visitar(s, p.pid)) }, 'Marcar visitada'),
  );
}

function renderClientes() {
  const elegido = $('cliente').value;
  const opciones = estado.clientes.map((c) => {
    const pendiente = Boolean(Estado.pendienteDe(estado, c.id));
    return { valor: c.id, texto: c.nombre + (pendiente ? ' (ya está en la ruta)' : ''), pendiente };
  }).sort((a, b) => a.pendiente - b.pendiente);
  $('cliente').replaceChildren(...[...opciones, { valor: 'nuevo', texto: 'Cliente nuevo (por dirección)…' }]
    .map((o) => el('option', { value: o.valor }, o.texto)));
  if ([...$('cliente').options].some((o) => o.value === elegido)) $('cliente').value = elegido;
  $('nuevo').hidden = $('cliente').value !== 'nuevo';
  const yaPendiente = Boolean(Estado.pendienteDe(estado, $('cliente').value));
  textoBotones(yaPendiente);
}

let mapaIniciado = false;

async function renderMapa(encuadrar) {
  if (!Google.configurada) {
    mostrarEstadoMapa('No se puede iniciar el mapa: falta la API key.', true);
    $('mapa-guia').hidden = true;
    return;
  }
  if (!mapaIniciado) mostrarEstadoMapa('Iniciando el mapa de Google…');
  $('mapa-guia').hidden = true;
  const puntos = [{ ...PARQUE, texto: 'P', clase: 'parque', titulo: PARQUE.nombre },
    ...estado.paradas.map((p, i) => {
      const c = Estado.cliente(estado, p.cid);
      return { lat: c.lat, lng: c.lng, texto: i + 1, clase: claseDe(p), titulo: `${i + 1}. ${c.nombre}` };
    })];
  const caminos = [...estado.paradas.map((p) => p.tramo), estado.regreso].filter(Boolean).map((t) => t.camino);
  try {
    await Google.dibujar($('mapa'), PARQUE, puntos, caminos, encuadrar);
    mapaIniciado = true;
    mostrarEstadoMapa('');
    $('mapa-guia').hidden = false;
  } catch (e) {
    mostrarEstadoMapa(e.message, true);
    $('mapa-guia').hidden = true;
    avisar(e.message, true);
  }
}

function render(encuadrar = false) {
  const r = rol();
  document.body.className = r ? 'vista-' + r : 'sin-rol';
  $('entrada').hidden = Boolean(r);
  $('app').hidden = !r;
  $('salir').hidden = !r;
  const ejemplo = activo() === 'ejemplo';
  $('reparto-caja').hidden = r !== 'logistica';
  $('reiniciar').hidden = r !== 'logistica' || !ejemplo;
  $('nuevo-reparto').hidden = r !== 'logistica' || ejemplo;
  if (!r) return;
  renderResumen();
  renderLista();
  if (r === 'logistica') renderClientes();
  else $('cliente').replaceChildren();
  if (r === 'repartidor') renderSiguiente();
  else $('siguiente').replaceChildren();
  $('calcular').textContent = ocupado ? 'Calculando…' : estado.calculada ? 'Recalcular' : 'Generar ruta';
  $('calcular').disabled = ocupado || Estado.pendientes(estado).length === 0;
  $('calcular').hidden = !ocupado && estado.calculada && !estado.desactualizada; // con la ruta al día se actualiza sola
  if (!ocupado && !Estado.pendientes(estado).length && activo() !== 'ejemplo') {
    $('ayuda-ruta').replaceChildren('Sumá paradas arriba, o mirá el ',
      el('button', { type: 'button', className: 'enlace', onclick: () => activarReparto('ejemplo') }, 'reparto de ejemplo'), '.');
  } else $('ayuda-ruta').textContent = ayudaDeRuta();
  $('reparto-caja').hidden = r !== 'logistica';
  $('reparto').value = activo();
  $('reparto').disabled = ocupado;
  $('reiniciar').hidden = r !== 'logistica' || !ejemplo;
  $('nuevo-reparto').hidden = r !== 'logistica' || ejemplo;
  $('reiniciar').disabled = $('nuevo-reparto').disabled = ocupado;
  // El camino empieza por sumar paradas: con el reparto vacío el formulario está abierto; con paradas, cerrado para dejar ver la ruta.
  const vacio = !estado.paradas.length;
  if (r === 'logistica' && (vacioAntes === undefined || (vacio && !vacioAntes))) $('seccion-pedido').open = vacio;
  if (r === 'logistica') vacioAntes = vacio;
  $('seccion-pedido').hidden = Boolean(borrador);
  $('ayuda-mapa').hidden = Boolean(borrador);
  $('agregar').disabled = ocupado || Boolean(borrador);
  actualizarModoMapa();
  renderMapa(encuadrar);
  if (r === 'logistica' && !localStorage.getItem(CLAVE_GUIA) && !$('guia-inicio').open) $('guia-inicio').showModal();
}

function soltarBorrador() {
  borrador = null;
  $('confirmacion').hidden = $('datos-punto').hidden = true;
  $('punto-nombre').value = $('punto-detalle').value = '';
  $('punto-urgente').checked = false;
  avisoUrgente();
  Google.quitarBorrador();
}

// Lo que implica marcar "Urgente" se explica al marcarlo, no después.
function avisoUrgente() {
  $('ayuda-urgente').hidden = !$('urgente').checked;
  $('ayuda-punto-urgente').hidden = !$('punto-urgente').checked;
}
$('urgente').addEventListener('change', avisoUrgente);
$('punto-urgente').addEventListener('change', avisoUrgente);
$('pedido').addEventListener('reset', () => setTimeout(avisoUrgente));

function cerrarBorrador() {
  soltarBorrador();
  render();
}

// Un toque en el mapa abre el alta: ese toque ya es la ubicación elegida.
async function iniciarEleccion(punto) {
  if (!Estado.hayLugar(estado)) return avisar(Estado.sinLugar, true);
  const actual = { desdeMapa: true, punto: null };
  let elegir;
  try {
    elegir = await Google.elegirEnMapa(async (punto) => {
      actual.punto = punto;
      actual.direccion = null;
      $('confirmacion').hidden = $('datos-punto').hidden = false; // la tarjeta aparece recién al tocar el mapa
      actualizarModoMapa();
      $('confirmar').disabled = true;
      $('confirmacion-texto').textContent = 'Buscando la dirección…';
      let direccion = null;
      try {
        direccion = await Google.direccionDe(punto);
      } catch { /* sin dirección se confirma igual */ }
      if (borrador !== actual || actual.punto !== punto) return; // se canceló o se movió
      actual.direccion = direccion ?? 'Punto en el mapa';
      $('confirmacion-texto').textContent = `${actual.direccion}. Mové el punto si hace falta y confirmá.`;
      $('confirmar').disabled = false;
      actualizarModoMapa();
    });
  } catch (e) {
    return avisar('No se pudo usar el mapa: ' + e.message, true);
  }
  borrador = actual;
  avisar();
  $('confirmacion').hidden = $('datos-punto').hidden = true;
  $('confirmar').disabled = true;
  render();
  elegir(punto);
}

async function iniciarAlta(datos) {
  if (!Estado.hayLugar(estado)) return avisar(Estado.sinLugar, true);
  avisar('Buscando la dirección…');
  try {
    const r = await Google.ubicar(datos.direccion);
    borrador = { ...datos, punto: r?.punto ?? null };
    $('confirmacion').hidden = false;
    $('confirmar').disabled = !r;
    $('confirmacion-texto').textContent = !r
      ? 'No encontré esa dirección. Cancelá para corregirla, o tocá el mapa donde está el cliente.'
      : r.preciso ? `Encontrado: ${r.texto}. Revisá el punto y confirmá.`
        : `Coincidencia imprecisa: ${r.texto}. Mové el punto si no es el lugar, o cancelá y corregí la dirección.`;
    await Google.mostrarBorrador(borrador.punto, (punto) => {
      borrador.punto = punto;
      $('confirmar').disabled = false;
      actualizarModoMapa();
    });
    avisar();
    render();
    $('mapa').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (e) {
    avisar('No se pudo buscar la dirección: ' + e.message, true);
  }
}

$('cliente').addEventListener('change', () => {
  $('nuevo').hidden = $('cliente').value !== 'nuevo';
  const yaPendiente = Boolean(Estado.pendienteDe(estado, $('cliente').value));
  textoBotones(yaPendiente);
});

$('pedido').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const cid = $('cliente').value;
  const pedido = $('detalle').value.trim();
  const urgente = $('urgente').checked;
  if (cid === 'nuevo') {
    const nombre = $('nombre').value.trim();
    const direccion = $('direccion').value.trim();
    if (!nombre || !direccion) return avisar('Completá nombre y dirección.', true);
    return iniciarAlta({ nombre, direccion, pedido: pedido || '1 bidón 20 L', urgente });
  }
  const yaEstaba = Estado.pendienteDe(estado, cid);
  const nombreCliente = Estado.cliente(estado, cid)?.nombre;
  if (await cambiar((s) => Estado.cargarPedido(s, cid, pedido, urgente))) {
    $('pedido').reset();
    if (yaEstaba) {
      const ahoraUrgente = urgente && !yaEstaba.urgente ? ' Ahora es urgente y pasa al principio de la ruta.' : '';
      avisar(`${nombreCliente} ya estaba en la ruta: se actualizó su pedido, no se sumó otra parada.${ahoraUrgente}`);
    }
  }
  renderClientes();
});

$('confirmar').addEventListener('click', async () => {
  const datos = borrador.desdeMapa
    ? { ...borrador, nombre: $('punto-nombre').value.trim(), pedido: $('punto-detalle').value.trim(), urgente: $('punto-urgente').checked }
    : borrador;
  const { nombre, direccion, pedido, urgente, punto, desdeMapa } = datos;
  soltarBorrador();
  const ok = await cambiar((s) => {
    if (!Estado.hayLugar(s)) return { error: Estado.sinLugar };
    const c = Estado.agregarCliente(s, { nombre, direccion, pedido, ...punto });
    return Estado.cargarPedido(s, c.id, pedido, urgente);
  });
  if (ok && !desdeMapa) $('pedido').reset();
  render();
});

$('guia-inicio').addEventListener('close', () => localStorage.setItem(CLAVE_GUIA, '1'));
const cerrarGuia = () => { localStorage.setItem(CLAVE_GUIA, '1'); $('guia-inicio').close(); };
// Cada botón lleva al reparto que nombra, también si Google todavía está calculando el otro.
$('guia-cerrar').addEventListener('click', () => { cerrarGuia(); activarReparto('propio', true); });
$('guia-ejemplo').addEventListener('click', () => { cerrarGuia(); activarReparto('ejemplo', true); });
$('contraer').addEventListener('click', () => {
  const contraido = $('app').classList.toggle('lateral-contraido');
  $('contraer').setAttribute('aria-expanded', String(!contraido));
  $('contraer').setAttribute('aria-label', contraido ? 'Expandir el panel' : 'Contraer el panel');
  $('contraer').title = contraido ? 'Expandir el panel' : 'Contraer el panel';
});
$('nuevo-reparto').addEventListener('click', () => {
  if (activo() !== 'propio') return;
  if (!confirm('¿Reiniciar los datos de demo de Mi reparto? Se quitan las paradas y las visitas. Los clientes quedan para volver a elegirlos. El reparto de ejemplo no cambia.')) return;
  soltarBorrador();
  $('pedido').reset();
  localStorage.removeItem(CLAVE_GUIA); // empezar de cero también vuelve a mostrar la bienvenida
  cambiar(Estado.nuevoReparto).then(() => render(true));
});
$('cancelar').addEventListener('click', () => { avisar(); cerrarBorrador(); });
$('calcular').addEventListener('click', recalcular);
$('reiniciar').addEventListener('click', async () => {
  if (activo() !== 'ejemplo') return;
  if (!confirm('¿Reiniciar los datos de ejemplo? Vuelve el reparto de ejemplo a sus 20 paradas y se consulta de nuevo a Google para generar la ruta. "Mi reparto" no cambia.')) return;
  $('pedido').reset();
  soltarBorrador();
  guardar(CLAVES.ejemplo, Estado.ejemplo(PARQUE));
  localStorage.removeItem(CLAVE_GUIA);
  estado = leer();
  avisar();
  render(true);
  await recalcular();
});

// Cambia el reparto activo. El ejemplo, la primera vez, se crea y se calcula una sola vez.
// `aunqueCalcule`: la bienvenida cambia de reparto aunque haya un cálculo en curso; ese cálculo
// termina en su propio reparto (recalcular fija la clave al empezar).
async function activarReparto(nombre, aunqueCalcule = false) {
  if (ocupado && !aunqueCalcule) return;
  soltarBorrador();
  $('pedido').reset();
  vacioAntes = undefined;
  const nuevo = nombre === 'ejemplo' && !localStorage.getItem(CLAVES.ejemplo);
  if (nuevo) guardar(CLAVES.ejemplo, Estado.ejemplo(PARQUE));
  localStorage.setItem(CLAVE_ACTIVO, nombre);
  estado = leer();
  avisar();
  render(true);
  if (nuevo && !ocupado) await recalcular();
}
$('reparto').addEventListener('change', () => activarReparto($('reparto').value));

$('salir').addEventListener('click', () => {
  localStorage.removeItem(CLAVE_GUIA); // al volver a entrar como logística se muestra de nuevo la bienvenida
  soltarBorrador();
  avisar();
  history.replaceState(null, '', location.pathname + location.search);
  render();
});
window.addEventListener('hashchange', () => { soltarBorrador(); render(true); });
window.addEventListener('storage', (e) => {
  if (e.key !== CLAVE_ACTIVO && !Object.values(CLAVES).includes(e.key)) return;
  if (e.key === CLAVE_ACTIVO) { soltarBorrador(); vacioAntes = undefined; }
  estado = leer();
  render(e.key === CLAVE_ACTIVO);
});
window.gm_authFailure = () => avisar('Google rechazó la API key. Revisá la facturación, las APIs habilitadas y las restricciones.', true);

if (!Google.configurada) avisar('Falta la API key: el mapa y el cálculo de ruta no están disponibles. Copiá config.example.js como config.js.', true);
// En logística, tocar el mapa alcanza para empezar el alta de un cliente nuevo en ese punto.
Google.alTocarMapa((punto) => {
  if (!rol() || borrador || ocupado) return;
  if (rol() === 'logistica') iniciarEleccion(punto);
  else avisar('El mapa ya está iniciado. Arrastralo para mirar el recorrido.');
});
render();
