# Maqueta — Optimizador de rutas

Prototipo web para validar que el orden de un reparto de agua y sifones puede calcularse y actualizarse solo usando Google. No reemplaza la aplicación del cliente: es una demo con datos ficticios.

## Qué incluye

- **Vista de Logística:** alta de pedidos, alta de clientes nuevos (por dirección o marcándolos en el mapa), bajas y cálculo de la ruta con Google.
- **Vista del repartidor:** pensada para teléfono; muestra la próxima parada, el mismo orden que ve Logística y permite marcar visitas.
- **Mapa:** números de parada, parque industrial, paradas urgentes y visitadas, y el recorrido dibujado.
- **Datos:** se guardan solo en el navegador (`localStorage`); no hay backend, cuentas ni contraseñas.

## Tecnología

HTML, CSS y JavaScript sin framework ni build. Usa una única API key de Google para:

- Maps JavaScript API (mapa y marcadores)
- Routes API (`Route.computeRoutes`, con optimización del orden de las paradas)
- Geocoding API (dirección a coordenadas y búsqueda inversa)

## Puesta en marcha

1. Copiar `web/config.example.js` como `web/config.js` y completar la API key:

```powershell
Copy-Item web\config.example.js web\config.js
```

`web/config.js` está excluido de git: la clave no se sube al repositorio.

La clave necesita un proyecto de Google Cloud con facturación activa y las APIs Maps JavaScript API, Routes API y Geocoding API habilitadas. Conviene restringirla por sitio web, limitarla a esas tres APIs y fijarle cuotas diarias.

2. Levantar un servidor local desde la raíz del proyecto:

```powershell
python -m http.server 8000 -d web
```

3. Abrir `http://localhost:8000`.

## Estructura

| Carpeta o archivo | Contenido |
|---|---|
| `web/` | La demo: `index.html`, `styles.css`, `app.js`, `estado.js`, `google.js`, `datos.js` |
| `README.md` | Este documento |

## Límites de la demo

- Hasta 25 paradas pendientes por reparto (máximo de una consulta a Google).
- Las direcciones de ejemplo son ficticias y las coordenadas parten de un parque industrial supuesto en General Rodríguez.
- La ruta se calcula con `computeRoutes` y se vuelve a calcular solo cuando la demo lo pide (Generar ruta, Recalcular o cambios en la ruta ya generada).
