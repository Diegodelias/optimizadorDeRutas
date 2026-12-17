// Datos ficticios. Las coordenadas son desplazamientos (milésimas de grado) desde
// el parque industrial, así la zona de la demo se mueve cambiando PARQUE.
(function (raiz) {
  const PARQUE_POR_DEFECTO = { nombre: 'Parque industrial', lat: -34.632, lng: -58.956 };
  const EN_RUTA = 20;
  const FILAS = [
    ['Almacén La Esquina', 'Los Aromos 120', 14, -6], ['Familia Benítez', 'Las Acacias 455', 22, 3],
    ['Kiosco El Paso', 'Los Ceibos 78', 31, -11], ['Consultorio Rivas', 'El Ombú 910', 18, 12],
    ['Familia Quiroga', 'Los Tilos 233', 27, 17], ['Panadería Doña Rosa', 'Las Calandrias 41', 35, 6],
    ['Taller Herrera', 'Los Horneros 1502', 9, 9], ['Familia Sosa', 'El Jacarandá 367', 40, -2],
    ['Estudio Molina', 'Los Zorzales 88', 25, -14], ['Familia Ledesma', 'Las Magnolias 620', 12, -18],
    ['Gimnasio Activo', 'Los Fresnos 1040', 33, 14], ['Familia Ojeda', 'El Lapacho 215', 19, -2],
    ['Verdulería San Cayetano', 'Los Paraísos 509', 29, -5], ['Familia Cabrera', 'Las Glicinas 72', 38, 11],
    ['Ferretería El Tornillo', 'Los Álamos 834', 16, 5], ['Familia Ramírez', 'El Aguaribay 156', 23, -9],
    ['Jardín Arco Iris', 'Las Retamas 301', 11, 2], ['Familia Duarte', 'Los Sauces 1277', 37, -13],
    ['Lavadero Norte', 'El Algarrobo 45', 21, 20], ['Familia Peralta', 'Las Azaleas 693', 30, 1],
    ['Familia Vega', 'Los Nogales 98', 15, 15], ['Librería Punto y Coma', 'El Tala 420', 28, -17],
    ['Familia Ibáñez', 'Las Camelias 1111', 42, 7], ['Club Social Oeste', 'Los Pinos 260', 7, -10],
    ['Familia Acosta', 'El Sauzal 530', 34, -8],
  ];
  const PEDIDOS = ['2 bidones 20 L', '1 bidón 20 L', '6 sifones', '1 bidón 12 L y 6 sifones', '3 bidones 20 L'];

  function clientesDeEjemplo(parque) {
    return FILAS.map(([nombre, direccion, norte, este], i) => ({
      id: 'c' + (i + 1),
      nombre,
      direccion,
      lat: +(parque.lat + norte / 1000).toFixed(6),
      lng: +(parque.lng + este / 1000).toFixed(6),
      pedido: PEDIDOS[i % PEDIDOS.length],
    }));
  }

  const Datos = { PARQUE_POR_DEFECTO, EN_RUTA, clientesDeEjemplo };
  if (typeof module !== 'undefined') module.exports = Datos;
  else raiz.Datos = Datos;
})(this);
