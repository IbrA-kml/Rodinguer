# Contrato `ficha.json` → visor 3D

La IA genera un `ficha.json` por coche, con una carpeta `evidencias/` al lado.
Ejemplo real: `ejemplo_ficha_elisenda.json` (Toyota Corolla con un golpe en la esquina trasera derecha).

## Campos que necesita el visor

| Campo | Para qué |
|---|---|
| `zona` | Pieza donde va el punto. Siempre es una de las 31 de `zonas.json`. |
| `u`, `v` | Posición dentro de la pieza (0-1). Ver abajo. |
| `severidad` | `alta` (rojo) · `media` (ámbar) · `baja` (amarillo) |
| `estado` | `confirmado` · `pendiente_verificar` (dibujar con borde discontinuo o gris) |
| `grupo` | Mismo valor = mismo siniestro. Se puede resaltar junto o unir con una línea. `null` = suelto. |
| `descripcion`, `tipo` | Texto de la tarjeta al tocar el punto |
| `recorte`, `frame` | Imágenes de la tarjeta (rutas relativas al `ficha.json`) |
| `t_video` | [inicio, fin] en segundos, para un botón "ver en el vídeo" |
| `zonas_sin_ver` | Vistas que el vídeo no cubre: se pueden pintar en gris como "no revisado" |

`bbox`, `vista`, `metodo_zona` y `confianza` son de depuración; el visor puede ignorarlos.

## Convenciones (importante)

- **Izquierda = lado del conductor** (visto desde dentro, mirando hacia delante).
  En el modelo 3D, si el coche mira hacia +X, la izquierda es +Z (o la que toque según el modelo, pero ha de ser fija).
- **Piezas laterales** (puertas, aletas, estribos, retrovisores, llantas):
  `u` = 0 extremo delantero de la pieza → 1 extremo trasero; `v` = 0 abajo → 1 arriba.
- **Piezas transversales** (paragolpes, capó, portón, lunas, techo):
  `u` = 0 lado izquierdo del coche → 1 lado derecho; `v` = 0 abajo → 1 arriba
  (en capó y techo, `v` = 0 delante → 1 detrás).

## Cómo pasar `(zona, u, v)` a un punto 3D

Para cada zona, guardad una vez sus 4 esquinas en el modelo (modo calibración: clic → raycast → coordenada):

```js
// esquinas en el orden: [u0v0, u1v0, u0v1, u1v1]
const ZONAS_3D = {
  "puerta_delantera_izq": [[x,y,z], [x,y,z], [x,y,z], [x,y,z]],
  // ...
};

function punto3D(zona, u, v) {
  const [a, b, c, d] = ZONAS_3D[zona];
  const lerp = (p, q, t) => p.map((pi, i) => pi + (q[i] - pi) * t);
  const abajo = lerp(a, b, u), arriba = lerp(c, d, u);
  return lerp(abajo, arriba, v);   // y luego un raycast hacia la carrocería para pegarlo a la superficie
}
```

Si una zona no está calibrada, poned el punto en el centro de la pieza (`u = v = 0.5`).
