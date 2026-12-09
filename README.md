# Cadena Vertical

Juego web estático preparado para desplegarse en Render.

## Probar localmente

Requiere Node.js 20 o superior:

```bash
npm start
```

Después abre `http://localhost:10000`.

## Publicar en Render

1. Sube estos archivos a un repositorio de GitHub:
   - `index.html`
   - `server.js`
   - `package.json`
   - `render.yaml`
2. En Render selecciona **New > Blueprint** y conecta el repositorio.
3. Render leerá `render.yaml`, instalará el proyecto y ejecutará `npm start`.
4. Cuando termine el despliegue, abre la URL `.onrender.com` que Render muestra en el servicio.

El servidor escucha en `0.0.0.0` y usa automáticamente el puerto `PORT` asignado por Render. La ruta `/healthz` se usa para comprobar que el servicio está vivo.

> Esta estructura publica el juego online. El juego actual funciona en el navegador y no incluye todavía partidas multijugador sincronizadas entre usuarios; para eso habría que añadir un backend con WebSocket, salas y persistencia.
