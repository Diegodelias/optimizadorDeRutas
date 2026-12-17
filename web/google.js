// Todo lo que habla con Google: carga, mapa, ruteo y geocoding.
const Google = (() => {
  const clave = window.CONFIG?.GOOGLE_MAPS_API_KEY;
  const configurada = Boolean(clave) && clave !== 'PEGA_ACA_TU_CLAVE';
  let libs, mapa, borrador, clicBorrador, alTocarFuera;
  let dibujos = [];

  // Cargador dinámico oficial de Maps JavaScript API.
  function cargador() {
    (g=>{var h,a,k,p="The Google Maps JavaScript API",c="google",l="importLibrary",q="__ib__",m=document,b=window;b=b[c]||(b[c]={});var d=b.maps||(b.maps={}),r=new Set,e=new URLSearchParams,u=()=>h||(h=new Promise(async(f,n)=>{await (a=m.createElement("script"));e.set("libraries",[...r]+"");for(k in g)e.set(k.replace(/[A-Z]/g,t=>"_"+t[0].toLowerCase()),g[k]);e.set("callback",c+".maps."+q);a.src=`https://maps.${c}apis.com/maps/api/js?`+e;d[q]=f;a.onerror=()=>h=n(Error(p+" could not load."));a.nonce=m.querySelector("script[nonce]")?.nonce||"";m.head.append(a)}));d[l]?console.warn(p+" only loads once. Ignoring:",g):d[l]=(f,...n)=>r.add(f)&&u().then(()=>d[l](f,...n))})
    ({ key: clave, v: 'weekly', language: 'es-419', region: 'AR' });
  }

  function cargar() {
    if (!configurada) return Promise.reject(new Error('Falta la API key: copiá config.example.js como config.js y completala.'));
    if (!libs) {
      if (!window.google?.maps?.importLibrary) cargador();
      libs = Promise.all(['maps', 'marker', 'routes', 'geocoding', 'core'].map((n) => google.maps.importLibrary(n)))
        .then((l) => Object.assign({}, ...l))
        .catch((e) => { libs = null; throw new Error('No se pudo cargar Google Maps. ' + e.message); });
    }
    return libs;
  }

  function marcador(AdvancedMarkerElement, position, texto, clase, title, extra = {}) {
    const content = document.createElement('div');
    content.className = 'numero ' + clase;
    content.textContent = texto;
    return new AdvancedMarkerElement({ map: mapa, position, content, title, ...extra });
  }

  // puntos: [{ lat, lng, texto, clase, titulo }]; caminos: [[{ lat, lng }]]
  let turno = 0; // si se pide otro dibujo mientras este espera, gana el más nuevo (cambio de reparto)
  async function dibujar(el, centro, puntos, caminos, encuadrar) {
    const mio = ++turno;
    const { Map, AdvancedMarkerElement, Polyline, LatLngBounds } = await cargar();
    const nuevo = !mapa;
    if (nuevo) {
      mapa = new Map(el, { center: centro, zoom: 13, mapId: 'DEMO_MAP_ID' });
      mapa.addListener('click', (e) => { if (!clicBorrador) alTocarFuera?.(aPunto(e.latLng)); });
      await Promise.race([
        new Promise((listo) => {
          const unaVez = mapa.addListener('tilesloaded', () => { unaVez.remove(); listo(); });
        }),
        new Promise((listo) => setTimeout(listo, 8000)),
      ]);
    }
    if (mio !== turno) return;
    dibujos.forEach((d) => (d.setMap ? d.setMap(null) : (d.map = null)));
    dibujos = [
      ...caminos.map((path) => new Polyline({ map: mapa, path, strokeColor: '#0b5cab', strokeWeight: 4, strokeOpacity: .8 })),
      ...puntos.map((p) => marcador(AdvancedMarkerElement, { lat: p.lat, lng: p.lng }, p.texto, p.clase, p.titulo)),
    ];
    if ((nuevo || encuadrar) && puntos.length < 2) {
      mapa.setCenter(centro);
      mapa.setZoom(13);
    } else if (nuevo || encuadrar) {
      const limites = new LatLngBounds();
      puntos.forEach((p) => limites.extend({ lat: p.lat, lng: p.lng }));
      mapa.fitBounds(limites, 40);
    }
  }

  const aPunto = (p) => ({ lat: typeof p.lat === 'function' ? p.lat() : p.lat, lng: typeof p.lng === 'function' ? p.lng() : p.lng });

  function conPlazo(promesa, ms = 20000) {
    let reloj;
    const vence = new Promise((_, no) => { reloj = setTimeout(() => no(new Error('Google no respondió a tiempo.')), ms); });
    return Promise.race([promesa, vence]).finally(() => clearTimeout(reloj));
  }

  // Devuelve { orden, tramos }. El orden lo decide Google.
  async function rutear({ origen, destino, intermedias }) {
    if (navigator.onLine === false) throw new Error('No hay conexión a internet.');
    const { Route } = await conPlazo(cargar());
    const optimizar = intermedias.length > 1;
    const { routes } = await conPlazo(Route.computeRoutes({
      origin: origen,
      destination: destino,
      intermediates: intermedias.map((location) => ({ location })),
      travelMode: 'DRIVING',
      optimizeWaypointOrder: optimizar,
      fields: ['legs', 'path', 'distanceMeters', 'durationMillis',
        ...(optimizar ? ['optimizedIntermediateWaypointIndices'] : [])],
    }));
    const ruta = routes?.[0];
    if (!ruta) throw new Error('Google no encontró un recorrido.');
    return {
      orden: optimizar ? [...ruta.optimizedIntermediateWaypointIndices] : intermedias.map((_, i) => i),
      tramos: ruta.legs.map((t) => ({ metros: t.distanceMeters ?? 0, milis: t.durationMillis ?? 0, camino: (t.path ?? []).map(aPunto) })),
    };
  }

  // Devuelve { punto, preciso, texto } o null si la dirección no existe.
  async function ubicar(direccion) {
    const { Geocoder } = await conPlazo(cargar());
    try {
      const { results } = await conPlazo(new Geocoder().geocode({
        address: direccion, componentRestrictions: { country: 'AR' }, bounds: mapa?.getBounds(),
      }));
      const r = results[0];
      if (!r) return null;
      const exacto = ['ROOFTOP', 'RANGE_INTERPOLATED'].includes(r.geometry.location_type);
      return { punto: aPunto(r.geometry.location), preciso: !r.partial_match && exacto, texto: r.formatted_address };
    } catch (e) {
      if (e.code === 'ZERO_RESULTS') return null;
      throw e;
    }
  }

  // Dirección de un punto, o null si Google no informa una calle.
  async function direccionDe(punto) {
    const { Geocoder } = await conPlazo(cargar());
    const { results } = await conPlazo(new Geocoder().geocode({ location: punto }));
    const calles = ['street_address', 'premise', 'subpremise', 'intersection', 'route'];
    return results.find((r) => r.types.some((t) => calles.includes(t)))?.formatted_address ?? null;
  }

  // El próximo toque en el mapa pone el marcador; después se puede mover.
  async function elegirEnMapa(alElegir) {
    const { AdvancedMarkerElement } = await cargar();
    quitarBorrador();
    const mover = (p) => {
      const punto = aPunto(p);
      if (borrador) borrador.position = punto;
      else {
        borrador = marcador(AdvancedMarkerElement, punto, '?', 'borrador', 'Ubicación a confirmar', { gmpDraggable: true, zIndex: 1000 });
        borrador.addEventListener('gmp-dragend', () => mover(borrador.position));
      }
      alElegir(punto);
    };
    clicBorrador = mapa.addListener('click', (e) => mover(e.latLng));
    cursorMapa(true);
    return mover; // permite poner el primer punto sin un segundo toque
  }

  // Marcador que se puede arrastrar o mover con un clic para confirmar un alta.
  async function mostrarBorrador(punto, alMover) {
    const { AdvancedMarkerElement } = await cargar();
    quitarBorrador();
    const inicio = punto ?? aPunto(mapa.getCenter());
    borrador = marcador(AdvancedMarkerElement, inicio, '?', 'borrador', 'Ubicación a confirmar', { gmpDraggable: true, zIndex: 1000 });
    const mover = (p) => { const nuevo = aPunto(p); borrador.position = nuevo; alMover(nuevo); };
    borrador.addEventListener('gmp-dragend', () => mover(borrador.position));
    clicBorrador = mapa.addListener('click', (e) => mover(e.latLng));
    cursorMapa(true);
    mapa.panTo(inicio);
    mapa.setZoom(16);
  }

  function cursorMapa(marcar) {
    if (!mapa) return;
    mapa.setOptions({
      draggableCursor: marcar ? 'crosshair' : null,
      draggingCursor: marcar ? 'crosshair' : null,
    });
  }

  function alTocarMapa(fn) {
    alTocarFuera = fn;
  }

  function quitarBorrador() {
    if (borrador) borrador.map = null;
    clicBorrador?.remove();
    borrador = clicBorrador = null;
    cursorMapa(false);
  }

  return { configurada, cargar, dibujar, rutear, ubicar, direccionDe, elegirEnMapa, mostrarBorrador, quitarBorrador, cursorMapa, alTocarMapa };
})();
