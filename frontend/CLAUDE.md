# CLAUDE.md — Frontend RODI VISION

Reglas obligatorias de diseño y desarrollo para este proyecto. Se aplican a cualquier cambio en la web.

## 1. Stack y skills

- El proyecto se mantiene estrictamente en **React estándar + TypeScript + Tailwind/CSS** (Vite).
- **No añadir** Three.js ni otras librerías pesadas innecesarias. El visor 3D existente de Timamfaya (`@react-three/fiber`, `drei`, `three`) ya está en el proyecto; no se amplía ese uso ni se lleva 3D a otras páginas sin petición explícita.
- Usar siempre la skill `taste-skill:design-taste-frontend` para decisiones de layout, tipografía, paleta, micro-interacciones en CSS/React y revisión visual.
- Usar las skills de Higgsfield (`.agents/skills/higgsfield-*`, comando `higgsfield`) **solo** cuando se pida expresamente generar un recurso gráfico o vídeo puntual que no exista en los activos reales.

## 2. Activos reales y referencias visuales

- Para representar Rodi Vision usar **exclusivamente** el logo y las capturas reales de `public/rodi-assets/`. Nunca inventar interfaces ni logos falsos.
- Inspirarse en la gramática visual (espaciado, tarjetas, barra flotante, jerarquía) de las capturas de `./referencias` y `~/taste-vault`, adaptándola al 100 % a Rodi Vision:
  - sin copiar textos ni marcas de las referencias;
  - sin añadir secciones no pedidas (p. ej. login si no aplica).

## 3. Reglas anti-cliché (no AI slop)

- Prohibido:
  - degradados morados típicos de IA;
  - titulares serif con cursivas repetitivas;
  - etiquetas "eyebrow" innecesarias sobre cada título.
- Una sección clara por pantalla en escritorio (1440×900).
- Márgenes laterales consistentes en todas las secciones.

## 4. Flujo obligatorio antes de cerrar cambios

1. **Blueprint primero**: antes de escribir código, entregar una tabla/blueprint de secciones y estados (vacío, carga, error, éxito, hover/foco cuando aplique).
2. **Revisión en navegador real**: levantar la página (`npm run dev`) y revisarla con Playwright (headless) en:
   - escritorio: 1440px de ancho;
   - móvil: 390px de ancho.
3. **Puntuación**: puntuar del 1 al 10 **jerarquía**, **contraste** y **alineación** en cada viewport.
4. **Corrección**: corregir cualquier punto por debajo de 8 y volver a revisar. La tarea no se da por terminada hasta que todos estén en 8 o más.
