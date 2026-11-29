# RODI VISION — Frontend

Panel web de RODI VISION para el taller: recepción del vehículo, estado de los
neumáticos, daños 360° detectados por la IA e informe PDF.
React 18 + TypeScript + Vite, con CSS propio (sin framework de estilos).

> **Estado:** el panel funciona con **datos de demostración** (`src/data/mock.ts`)
> y llama de verdad a la API de IA de Rodi cuando está levantada. Los cambios se
> guardan en memoria del navegador y se pierden al recargar.

## Arrancar

```bash
cd frontend
cp .env.example .env   # opcional: sin .env solo hay modo demo
npm install
npm run dev            # http://localhost:5173
npm run build          # comprueba tipos y genera dist/
```

El puerto 5173 es el origen autorizado en el tenant de Auth0.

## Páginas

| Ruta | Página |
|---|---|
| `/login` | Acceso al taller: ID de operario (continúa en Auth0) o acceso rápido demo |
| `/` (`?m=<matrícula>`) | Panel del vehículo (requiere sesión) |

### Panel

- **Cabecera**: buscador de matrícula, historial de revisiones, **bolsa de trabajo**
  (mecánico, box, hora de entrada y estado *En cola / En box / Listo*) y usuario.
- **Barra del vehículo**: *Grabar vídeo 360°*, *Revisar neumático* y *Descargar informe PDF*.
- **Estado de neumáticos**: vida útil y profundidad por zona de cada rueda.
  Umbrales: < 1,6 mm cambio urgente, 1,6–2,9 mm preventivo, ≥ 3 mm correcto;
  diferencia ≥ 1,5 mm entre zonas = desgaste irregular.
- **Daños 360°**: lista de daños de `ficha.json` y alertas de neumáticos, ordenadas por severidad.
- **Asistente Rodi** (botón flotante abajo a la derecha): chat con los datos del vehículo
  abierto (neumáticos y `ficha.json`), con dos preguntas rápidas. Lee las respuestas en voz
  alta con ElevenLabs (`eleven_multilingual_v2`) y se puede silenciar. Con
  `ELEVENLABS_AGENT_ID`, contesta el agente conversacional y aparece el micrófono.
- **Visor**: esquema 2D con los daños y las ruedas, o la escena 3D de Marc en un
  iframe si `VITE_MARC_3D_URL` está definida.

## Estructura

```text
src/
├── auth/              sesión: Auth0 o modo demo por rol (cliente, mecánico, admin)
├── components/
│   ├── Button.tsx
│   └── panel/         cabecera, buscador, historial, bolsa de trabajo, neumáticos,
│                      lista de daños, esquema 2D, marco del visor, modal de neumático
├── data/              tipos (copian los contratos del backend) y datos de demostración
├── lib/               formato y reglas de neumáticos
├── pages/             Login y Panel
├── services/rodiApi.ts  cliente de la API de IA (FastAPI)
└── styles/            tokens, base, login, panel y modal
```

## Backends

| Servicio | Rama | En desarrollo | Variable |
|---|---|---|---|
| API de IA (FastAPI: vídeo 360°, flanco, moneda, PDF) | `demo` | `/rodi-api` → `127.0.0.1:8000` | `VITE_RODI_API_URL` |
| API principal (Auth0 + datos) | `feat/auth0-tigerdata` | `/api` → `127.0.0.1:4000` | `VITE_API_BASE_URL` |
| Escena 3D | — | iframe con `?matricula=` | `VITE_MARC_3D_URL` |
| ElevenLabs (voz y agente) | — | `/eleven/*` en el propio servidor de Vite (`server/eleven.ts`) | `ELEVENLABS_API_KEY`, `ELEVENLABS_AGENT_ID`, `ELEVENLABS_VOICE_ID` |

- Con Auth0 las peticiones a la API principal llevan `Authorization: Bearer`; en modo demo,
  la cabecera `x-demo-role` (el servidor la acepta con `ALLOW_DEMO_AUTH=true`).
- Auth0 necesita un origen seguro (HTTPS o `localhost`). Desde el móvil por IP en
  HTTP solo funciona el modo demo.
- La clave de ElevenLabs solo la usa `server/eleven.ts` (Node, dentro de `npm run dev` y
  `npm run preview`); el navegador pide el audio a `/eleven/tts`. En producción esas rutas
  deben pasar a la API del taller: `vite build` genera un sitio estático, sin ese servidor.
- El análisis del vídeo 360° se consulta cada 3 s durante 15 min como máximo y
  tolera hasta 5 fallos de red seguidos. Si se cambia de vehículo mientras tanto,
  el análisis sigue y su resultado se guarda en el vehículo que lo lanzó.

## Diseño

- Amarillo `#F5C400` para acciones y estados activos, negro carbón en cabecera y visor,
  blanco predominante. Inter para texto y Barlow Condensed para titulares y cifras
  (incluidas, sin CDN).
- Escritorio a dos columnas; por debajo de 1240 px la bolsa de trabajo baja a su
  propia fila en la cabecera; por debajo de 1080 px una columna; en móvil (≤ 720 px)
  las acciones van en una barra fija abajo.
