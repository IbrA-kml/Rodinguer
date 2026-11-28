# RODI VISION — Frontend

Interfaz web de RODI VISION: inspección inteligente de vehículos.
React 18 + TypeScript + Vite, el mismo stack que `web/`.

> **Estado:** interfaz completa con **datos de demostración**. No hay backend,
> ni modelo de IA, ni visor 3D conectados todavía. La app lo indica en pantalla.

## Arrancar

```bash
cd frontend
npm install
VITE_API_URL=http://localhost:8000 npm run dev   # http://localhost:5174
npm run build                                    # comprueba tipos y genera dist/
npm run typecheck                                # comprobación estricta de TypeScript
```

Variables de entorno:
- `VITE_API_URL` (por defecto `http://localhost:8000`): URL base del backend FastAPI de IA de neumáticos (`POST /tires/sidewall`, `POST /tires/parse`, `POST /tires/sidewall/correct`, `POST /tires/tread/manual` y `POST /tires/tread/coin`). Si el backend no responde, el paso de neumáticos activa un **modo simulado** claramente etiquetado en pantalla.
- `VITE_DEMO_LATENCY_MS` (por defecto `280`): simula la latencia de red de los datos de demostración locales. Con `0` los datos llegan al instante.

## Páginas

| Ruta | Página |
|---|---|
| `/` | Dashboard: estadísticas, inspecciones pendientes, incidencias y actividad |
| `/nueva-inspeccion` | Alta de vehículo, cliente y tipo de inspección |
| `/inspecciones` | Listado con filtros por estado y búsqueda |
| `/inspecciones/:id` | Proceso guiado en 6 pasos (identificación → informe final) |
| `/rodi-ai` | Fotos y vídeos, área de análisis, detecciones, confirmar o descartar |
| `/neumaticos` | Los cuatro neumáticos: medida, índices y profundidad por zona |
| `/timamfaya` | Espacio reservado para el visor 3D, con esquema 2D provisional y marcadores |
| `/informes`, `/informes/:id` | Historial, informe y exportación a PDF (imprimir → Guardar como PDF) |

## Estructura

```text
src/
├── data/            tipos del dominio, etiquetas en español y datos de demostración
├── services/        contrato InspectionRepository + implementación en memoria
├── components/
│   ├── ui/          sistema de diseño: Button, Card, Badge, Modal, formularios,
│   │                tablas, tabs, stepper, toasts, estados vacíos y de carga
│   ├── layout/      sidebar, header, navegación móvil
│   └── domain/      tarjetas de inspección, neumático y daño, informe, badges de estado
├── features/
│   └── timamfaya/   visor del vehículo (contrato + esquema provisional), ver su README
├── pages/           una página por ruta; inspection/ contiene los pasos del proceso guiado
└── styles/          tokens, base, componentes, layout, páginas e impresión
```

## Cómo conectar los demás módulos

- **API (`server/`)**: escribir `services/httpRepository.ts` que implemente
  `InspectionRepository` (fetch + token de Auth0) y exportarlo en
  `services/repository.ts` en lugar de `demoRepository`. Las páginas no cambian.
- **IA (`backend/`)**: los daños detectados llegan como `Damage` con `source: 'ia'`,
  `confidence` y `bbox` (caja normalizada sobre la foto). Poner `aiConnected: true`
  en el repositorio quita los avisos de «modelo no conectado».
- **Visor 3D**: ver `src/features/timamfaya/README.md`. El modelo GLB se cambia
  sin rediseñar la pantalla.
- **Login (Auth0)**: el menú de usuario y el nombre del técnico salen de
  `DEMO_TECHNICIAN`; sustituirlos por el usuario de Auth0.

## Diseño

- Amarillo `#F5C400` para acciones y elementos activos, negro `#17191C` en sidebar y texto,
  gris `#F4F5F6` de fondo, blanco predominante. Tipografía Inter (incluida, sin CDN).
- Escritorio: sidebar de 240 px. Móvil y tablet (≤ 1024 px): barra de navegación inferior,
  tarjetas apiladas, tablas convertidas en tarjetas y botones grandes.
