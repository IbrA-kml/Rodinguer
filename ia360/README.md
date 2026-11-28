# RodiView: daños en vídeo 360° con modelos propios (sin APIs)

**Entrada:** un vídeo dando la vuelta al coche. **Salida:** `ficha.json` + `evidencias/`
(contrato del visor 3D en `CONTRATO.md`).

```
vídeo ─► fotogramas clave (2/s, el más nítido)
      ─► [vistas.pt] vista de cada fotograma ─► Viterbi (la vuelta va en un solo sentido)
      ─► [danos.pt]  cajas de daño por fotograma
      ─► [piezas.pt] máscaras de piezas ─► zona + lado + (u,v)   (geometria.py)
      ─► deduplicar en el tiempo, agrupar siniestros ─► ficha.json
```

## Instalar

```bash
pip install -r requirements.txt          # ultralytics, opencv, numpy
```
Poned los vídeos en `videos/` con el nombre de la clave de `anclas.json`: `bea.mp4`, `sergi.mp4`, etc.

## Entrenar (con GPU: `--device 0`)

### 1. Vistas: datos generados automáticamente desde vuestros vídeos
`anclas.json` tiene, por vídeo, unos pocos instantes en los que la vista está clara.
Entre anclas se interpola el ángulo, así que cada fotograma queda etiquetado sin anotarlo a mano.
Además, cada imagen se guarda volteada con la vista espejo (izq ↔ dch).
```bash
python entrenar.py vistas --videos videos/ --val bea --epochs 40 --imgsz 224
```
**Para mejorarlo: más coches.** Grabad 10-20 vueltas de 30 s a coches del parking y
añadid 6-8 anclas por vídeo a `anclas.json` (1 minuto por vídeo). Es lo que más rinde.

### 2. Piezas: dataset público `carparts-seg` (se descarga solo, 3.156 imágenes)
```bash
python entrenar.py piezas --epochs 50
```

### 3. Daños: datos abiertos + vuestros vídeos (dos variantes que se comparan)

Fuentes usadas (todas revisadas, ver "Datos y seguridad"):

| Fuente | Qué es | Licencia | Uso |
|---|---|---|---|
| `ext/cardd_rf` | CarDD resubido a Roboflow (dent, scratch, crack, glass shatter, lamp broken, tire flat) | CarDD: no comercial | train (muestra de 900) + val |
| `ext/alihassan` | Roboflow "car-crash-damage-detection" | CC BY 4.0 | train + **evaluación independiente** |
| `anotaciones_rodi.json` | 20 fotogramas de jordi/sergi/angel anotados a mano | datos HackEPS | train (x3) |
| `anotaciones_eval.json` | bea y elisenda | datos HackEPS | **solo evaluación** |
| Stanford Cars (`ext/stanford_train`) | 700 coches sanos sin cajas (negativos) | investigación | train |

```bash
python importar_anotaciones.py
python preparar_danos.py --externos ext/cardd_rf:900 ext/alihassan --propios datasets/propios \
    --repetir-propios 3 --eval-videos videos/bea.mp4 videos/elisenda.mp4 --salida datasets/danos
# Variante A: transfiere los pesos de un segmentador de daños entrenado en CarDD
python entrenar.py danos --nombre danos_A_cardd --init pesos_base/cardd_yolo26s_seg_1024.pt --imgsz 1024 --epochs 60 --device 0
# Variante B: parte de YOLO26s genérico (COCO)
python entrenar.py danos --nombre danos_B_coco --base yolo26s.pt --imgsz 1024 --epochs 60 --device 0
python comparar.py          # elige con datos que ninguna variante ha visto
```

Piezas: igual, dos variantes. `pesos_base/parts_captiveon.pt` (entrenado en carparts-seg por terceros)
frente a `entrenar.py piezas` desde COCO.

### Datos y seguridad (model poisoning)

- **Pesos de terceros** (`pesos_base/`, repo GitHub CaptiveON/CarDamageClaimAutomation, AGPL-3.0):
  - Un `.pt` es un pickle y cargarlo puede ejecutar código. Antes de cargarlo se escanea sin cargar
    (`tools/escanear_pt.py`): solo importa clases de torch, ultralytics y collections.
  - Además nunca se usan tal cual para daños: se transfieren y se reentrena todo.
  - Se comparan contra la variante desde COCO con datos apartados. Si A fuese peor o rara, se descarta.
- **Datasets**: `preparar_danos.py` descarta clases desconocidas, ids fuera de rango, cajas imposibles,
  imágenes sin cajas en fuentes de "solo daños", duplicados, y cualquier imagen parecida a un
  fotograma de los vídeos de evaluación.
- **Descartados a propósito**:
  - AkshatSingh131/Defect-Detection: es fuselaje de avión.
  - VikSn0w: procedencia "dog_cat" con clases '0'/'1'.
  - Jemssy…: sin licencia.
  - Subconjuntos de ismethakanaydogmus con etiquetas vacías en fotos con daño visible.
- **Anotaciones propias**: solo daños claramente visibles. Cada caja se ha revisado dibujada
  sobre la imagen, y se quitaron dos que caían sobre el fondo.
- **Nunca se entrena solo con datos de Rodi**: son 20 de ~970 imágenes. bea y elisenda no se entrenan.

**Licencias:** CarDD y los pesos derivados son para investigación o no comerciales. Sirven para la
HackEPS; un producto para Rodi necesitaría datos propios y revisar la licencia AGPL de Ultralytics.

## Resultados (CPU, HackEPS 28/11)

Modelos por defecto en `modelos/`: `vistas.pt` (propio), `danos.pt` = **A2** (CarDD + coches sanos de
Stanford Cars + vuestros vídeos), `piezas.pt` (carparts-seg, pesos de CaptiveON, AGPL).

| Métrica (datos que ningún modelo vio) | A (CarDD) | **A2 (+700 coches sanos)** | B (COCO) |
|---|---|---|---|
| Coches sanos con algún falso "daño" (298 Stanford Cars) | 29 % | **2 %** | 3 % |
| Falsos por fotograma limpio en bea/elisenda | 1,33 | **0,67** | 0,33 |
| Vuelta completa bea+elisenda vs PDFs (zonas) | 5/8, 21 falsos | **5/8, 19 falsos*** | 1/8 |
| Piezas: mAP50 test carparts | 0,87 (CaptiveON) | | 0,60 (propio, 4 épocas) |

\* con umbral 0,15, elegido mirando bea/elisenda (optimista). Vistas: 89 % exacta en bea.
Detalle en `comparativa/resultados.json`. Todo entrenado en CPU con 2-3 épocas: **reentrenad A2 con GPU**
(`--epochs 60 --imgsz 1024`) y añadid vueltas grabadas de coches sanos del parking como negativos.

**Actualización 28/11 (rama `ia360-millores`)**: medido contra los PDFs con regla fija (zona + tiempo), la demo pasa
de F1 0,25 (P 0,21, R 0,30) a F1 0,37 (P 0,30, R 0,48) con fotogramas cada 0,25 s e `imgsz 768`; afinar el
detector se probó dejando un vídeo fuera y empeoró. Detalle: `comparativa/millores/RESULTATS.md`.

## Ejecutar y evaluar

```bash
python -m rodi_damage videos/bea.mp4 -o out/bea
python -m rodi_damage videos/*.mp4 -o out/
python evaluar.py out/ gt/                  # contra los PDFs de Rodi
python evaluar.py out/ gt/ --ignorar-lado
```
Si falta algún modelo, el pipeline sigue con un respaldo: sin `vistas.pt` todas las vistas
son igual de probables; sin `piezas.pt` usa un reparto geométrico de la imagen; sin
`danos.pt` no detecta nada.

## Decisiones importantes

- **Izquierda = lado del conductor.** El lado no lo decide el detector, lo decide la vista:
  - En un lateral, el costado es el de la vista.
  - De frente, la izquierda del coche sale a la derecha de la imagen.
  - Las etiquetas izq/dch de carparts-seg se ignoran porque no está claro desde dónde están puestas.
- **Validación por coche entero** (`--val`), nunca mezclando fotogramas de un mismo vídeo
  entre train y val: si no, las métricas mienten.
- `fliplr=0` en el clasificador de vistas (voltear cambia izq ↔ dch sin cambiar la etiqueta);
  el volteo se hace a mano con la etiqueta espejo.
