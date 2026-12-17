// Reglas del reparto. No toca el DOM ni Google.
(function (raiz) {
  const Datos = typeof module !== 'undefined' ? require('./datos.js') : raiz.Datos;
  const MAXIMO = 25; // intermedias por consulta de computeRoutes

  function crearParada(s, cliente, pedido, urgente) {
    s.contador += 1;
    return { pid: 'p' + s.contador, cid: cliente.id, pedido, urgente, visitada: false, tramo: null };
  }

  // "Mi reparto": los clientes de ejemplo disponibles, sin paradas.
  function vacio(parque) {
    return { version: 2, clientes: Datos.clientesDeEjemplo(parque), paradas: [], contador: 0,
      calculada: false, desactualizada: false, regreso: null };
  }

  // "Reparto de ejemplo": 20 paradas y 5 clientes fuera de la ruta. La ruta la calcula Google.
  function ejemplo(parque) {
    const s = vacio(parque);
    s.paradas = s.clientes.slice(0, Datos.EN_RUTA).map((c) => crearParada(s, c, c.pedido, false));
    return s;
  }

  const pendientes = (s) => s.paradas.filter((p) => !p.visitada);
  const visitadas = (s) => s.paradas.filter((p) => p.visitada);
  const cliente = (s, cid) => s.clientes.find((c) => c.id === cid);
  const pendienteDe = (s, cid) => pendientes(s).find((p) => p.cid === cid);
  const hayLugar = (s) => pendientes(s).length < MAXIMO;
  const sinLugar = `El prototipo admite hasta ${MAXIMO} paradas pendientes, que es el máximo de la consulta a Google. No se agregó.`;

  // Las acciones devuelven { recalcular } o { error }.
  function cargarPedido(s, cid, pedido, urgente) {
    const c = cliente(s, cid);
    if (!c) return { error: 'No encontré ese cliente.' };
    const existente = pendienteDe(s, cid);
    if (existente) {
      existente.pedido = pedido || existente.pedido;
      const seVuelveUrgente = urgente && !existente.urgente;
      existente.urgente = existente.urgente || urgente;
      if (seVuelveUrgente) s.desactualizada = s.calculada; // pasa a visitarse primero
      return { recalcular: seVuelveUrgente && s.calculada };
    }
    if (!hayLugar(s)) return { error: sinLugar };
    s.paradas.push(crearParada(s, c, pedido || c.pedido, urgente));
    s.desactualizada = s.calculada;
    return { recalcular: s.calculada };
  }

  function agregarCliente(s, datos) {
    const numero = s.clientes.filter((x) => /^Cliente nuevo \d+$/.test(x.nombre)).length + 1;
    const c = { ...datos, id: 'c' + (s.clientes.length + 1),
      nombre: datos.nombre || `Cliente nuevo ${numero}`, pedido: datos.pedido || '1 bidón 20 L' };
    s.clientes.push(c);
    return c;
  }

  function darDeBaja(s, pid) {
    const i = s.paradas.findIndex((p) => p.pid === pid && !p.visitada);
    if (i < 0) return { error: 'Solo se puede dar de baja una parada pendiente.' };
    s.paradas.splice(i, 1);
    s.desactualizada = s.calculada;
    return { recalcular: s.calculada };
  }

  // Vacía la ruta del día; los clientes quedan.
  function nuevoReparto(s) {
    Object.assign(s, { paradas: [], calculada: false, desactualizada: false, regreso: null });
    return { recalcular: false };
  }

  // Solo la siguiente, así las visitadas quedan siempre al principio.
  function visitar(s, pid) {
    if (!s.calculada) return { error: 'Todavía no se generó la ruta.' };
    const siguiente = pendientes(s)[0];
    if (!siguiente || siguiente.pid !== pid) return { error: 'Solo se puede marcar la próxima parada.' };
    siguiente.visitada = true;
    return { recalcular: false };
  }

  const huella = (s) => visitadas(s).map((p) => p.pid).join() + '|' + pendientes(s).map((p) => p.pid).sort().join();

  // Qué se le pide a Google: desde la última visitada (o el parque) y de vuelta al parque.
  // urgentes: posiciones de las intermedias que se visitan primero.
  function consulta(s, parque) {
    const ultima = visitadas(s).at(-1);
    const punto = (c) => ({ lat: c.lat, lng: c.lng });
    const pend = pendientes(s);
    return {
      origen: punto(ultima ? cliente(s, ultima.cid) : parque),
      destino: punto(parque),
      intermedias: pend.map((p) => punto(cliente(s, p.cid))),
      urgentes: pend.flatMap((p, i) => (p.urgente ? [i] : [])),
      huella: huella(s),
    };
  }

  // Las urgentes se visitan primero. Google ordena cada grupo: una consulta para las urgentes
  // desde el punto de partida y otra para el resto desde la última urgente. Sin urgentes, o con
  // todas urgentes, es una sola consulta. `rutear` devuelve { orden, tramos } como Google.rutear.
  async function planificar(c, rutear) {
    const { origen, destino, intermedias, urgentes = [] } = c;
    const resto = intermedias.map((_, i) => i).filter((i) => !urgentes.includes(i));
    if (!urgentes.length || !resto.length) return rutear({ origen, destino, intermedias });
    const a = await rutear({ origen, destino, intermedias: urgentes.map((i) => intermedias[i]) });
    if (a.orden.length !== urgentes.length) throw new Error('Google devolvió una respuesta incompleta.');
    const primeras = a.orden.map((j) => urgentes[j]);
    const b = await rutear({ origen: intermedias[primeras.at(-1)], destino, intermedias: resto.map((i) => intermedias[i]) });
    return {
      orden: [...primeras, ...b.orden.map((j) => resto[j])],
      tramos: [...a.tramos.slice(0, primeras.length), ...b.tramos], // el último tramo de a (urgente → parque) se descarta
    };
  }

  // orden: índices sobre las intermedias enviadas. tramos: uno por parada más el regreso.
  function aplicarRuta(s, enviada, orden, tramos) {
    if (huella(s) !== enviada) return false; // cambió mientras se calculaba
    const antes = pendientes(s);
    const valido = orden.length === antes.length && new Set(orden).size === antes.length
      && orden.every((i) => i >= 0 && i < antes.length);
    if (!valido || tramos.length !== antes.length + 1) throw new Error('Google devolvió una respuesta incompleta.');
    const ordenadas = orden.map((i, n) => ({ ...antes[i], tramo: tramos[n] }));
    s.paradas = [...visitadas(s), ...ordenadas];
    s.regreso = tramos.at(-1);
    s.calculada = true;
    s.desactualizada = false;
    return true;
  }

  function totales(s) {
    const tramos = [...s.paradas.map((p) => p.tramo), s.regreso].filter(Boolean);
    return {
      metros: tramos.reduce((t, x) => t + x.metros, 0),
      milis: tramos.reduce((t, x) => t + x.milis, 0),
    };
  }

  const Estado = { MAXIMO, sinLugar, vacio, ejemplo, pendientes, visitadas, cliente, pendienteDe, hayLugar,
    cargarPedido, agregarCliente, nuevoReparto, darDeBaja, visitar, consulta, planificar, aplicarRuta, totales };
  if (typeof module !== 'undefined') module.exports = Estado;
  else raiz.Estado = Estado;
})(this);
