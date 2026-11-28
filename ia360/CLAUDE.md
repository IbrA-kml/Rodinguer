# RodiView · IA 360° (HackEPS 2026, reto Rodi Motor Services, nivel 5)

## Qué es
- **Entrada**: UN vídeo dando la vuelta al coche.
- **Salida**: `ficha.json` con los daños localizados por pieza, más la carpeta `evidencias/`. El render 3D del
  equipo lee ese JSON y pone los puntos.
- **Alcance**: Jordi lleva solo esta parte. Los niveles de neumáticos los hace otra persona: no tocarlos.
- **Sin APIs de IA externas**: todo son modelos YOLO entrenados por nosotros (Ultralytics).
- Rodi pide menos de 3 minutos por vehículo; ahora son unos 30 s por vídeo en CPU.

## Repo y flujo de trabajo
- **Repo**: github.com/IbrA-kml/rodi-view-eps (privado). Se clona y se sube con **Entire**
  (`entire repo clone /gh/IbrA-kml/rodi-view-eps`), no con git a pelo.
- **Ramas**: esta parte va en la rama **`ia-360`**, dentro de la carpeta `ia360/`. **Antigravity trabaja en
  otra rama** a la vez: no cambiar de rama en su copia de trabajo y usar el worktree `rodi-view-eps-ia360`
  (lo crea `subir_ia360.sh`).
- **Datos de Rodi** (vídeos, fotogramas, PDFs): no se pueden publicar ni reutilizar fuera de la HackEPS.
  Los vídeos nunca van al repo (`.gitignore`).

## Estructura
```
rodi_damage/            paquete del pipeline
  __main__.py           CLI: python -m rodi_damage videos/x.mp4 -o out/x
  pipeline.py           fotogramas -> vistas -> daños -> piezas -> zona -> dedup -> ficha.json
  frames.py             fotogramas clave (2/s, el más nítido), hoja de contactos
  vistas.py             etiquetado de vistas por anclas + Viterbi (la vuelta va en un solo sentido)
  geometria.py          bbox + vista + máscaras de piezas -> zona, lado, (u,v)
  postproceso.py        deduplicar en el tiempo, una entrada por zona, agrupar siniestros
  zonas.py              lista cerrada de 31 zonas, 8 vistas, 9 tipos de daño (EL CONTRATO)
modelos/                vistas.pt (propio) · danos.pt (= variante A2) · piezas.pt (CaptiveON, AGPL)
entrenar.py             entrenar.py vistas|piezas|danos [--init pesos] [--base pesos] [--time h]
preparar_danos.py       une datasets YOLO -> nuestras clases, con controles anti-envenenamiento
anotar.py               anotador OpenCV de cajas sobre fotogramas de los vídeos
importar_anotaciones.py anotaciones_rodi.json -> datasets/propios (YOLO)
evaluar.py              aciertos por zona contra gt/ (sacado de los PDFs de Rodi)
comparar.py             compara variantes con datos que no se han visto en entrenamiento
anclas.json             instantes con vista conocida por vídeo (para etiquetar vistas)
anotaciones_rodi.json   cajas a mano de jordi/sergi/angel (TRAIN)
anotaciones_eval.json   cajas a mano de bea/elisenda (SOLO EVALUACIÓN)
gt/                     daños de referencia por coche (de los PDFs de Rodi)
CONTRATO.md             formato de ficha.json para el visor 3D
tools/escanear_pt.py    escanea un .pt (pickle) sin cargarlo, para buscar código peligroso
```
Los vídeos van en `videos/<clave>.mp4`, con clave = bea, sergi, angel, elisenda o jordi.

## Convenciones que NO se pueden romper
- **Izquierda = lado del conductor.** De frente, la izquierda del coche sale a la DERECHA de la imagen;
  desde detrás, a la izquierda. Mirando cualquier lado izquierdo, el morro queda a la izquierda.
- **El lado lo decide la vista** (después de Viterbi), nunca el detector. Las etiquetas izq/dch de
  carparts-seg se ignoran.
- **Zonas**: solo las de `zonas.py`. El visor depende de esos nombres exactos.
- **`u` y `v`**, de 0 a 1:
  - piezas laterales: `u` = 0 delante → 1 detrás;
  - paragolpes, capó y lunas: `u` = 0 izquierda del coche → 1 derecha;
  - `v` = 0 abajo → 1 arriba.
- **Las fichas .txt antiguas tenían izq/dch mal en bea y sergi**; los PDFs de Rodi son la referencia buena.
- **No entrenar con vistas volteadas sin cambiar la etiqueta** (`fliplr=0` en vistas). El volteo se hace a
  mano con la vista espejo.

## Datos de entrenamiento (todo de GitHub; Roboflow, Kaggle y HF no eran accesibles)
- **Daños**:
  - CarDD resubido en Roboflow (repo ismethakanaydogmus…, subcarpeta "car damage detection.v1i.yolov8").
    Uso no comercial.
  - alihassan-9/Automotive-Anomaly-Detection (CC BY 4.0).
  - 20 fotogramas propios.
  - **700 coches sanos de Stanford Cars** como negativos (jhpohovey/StanfordCars-Dataset).
- **Piezas**: carparts-seg de Ultralytics (se descarga solo).
- **Pesos de partida**: CaptiveON/CarDamageClaimAutomation (YOLO26s-seg en CarDD, AGPL), escaneados con
  `tools/escanear_pt.py` antes de cargarlos.
- **Descartados**:
  - AkshatSingh131: es fuselaje de avión.
  - VikSn0w: procedencia de perros y gatos.
  - Jemssy: sin licencia.
- **bea y elisenda NUNCA se usan para entrenar daños**: son el conjunto de evaluación. El clasificador de
  vistas sí vio elisenda, así que ahí su resultado es algo optimista.
- **Usuario**: pidió que no se entrene solo con datos de Rodi y que se vigile el envenenamiento de modelos.

## Resultados actuales (CPU, 2-3 épocas; detalle en comparativa/resultados.json)
- **Vistas**: 89 % exacta y 96 % de lado correcto en bea, que no vio al entrenar.
- **Daños A2**: falsos en coches sanos 2 % (A sin negativos: 29 %). En la vuelta completa de bea y
  elisenda encuentra 5 de 8 daños con 19 falsos, con umbral 0,15. Ese umbral se eligió mirando la
  evaluación, así que la cifra es optimista.
- **Piezas CaptiveON**: mAP50 0,87; el modelo de piezas propio, 0,60.
- **Punto débil**: falsos positivos por reflejos en el parking (los marca como "óptica deteriorada" o
  "cristal roto") y poca confianza en daños reales; el golpe de elisenda sale con 0,23.
- **Pendiente**: el control A3 (A con 30 min extra y sin negativos) se interrumpió, así que no está aislado
  cuánto de la mejora viene de los negativos.

## Siguientes pasos, por prioridad
1. **Reentrenar daños con GPU**, partiendo de A2:
   `python entrenar.py danos --nombre danos_A3 --base modelos/danos.pt --imgsz 1024 --epochs 60 --device 0`
   con `preparar_danos.py ... --negativos ext/stanford_train:1500`.
2. **Grabar 5-10 vueltas de coches sanos en el parking**: sirven como negativos del mismo entorno, y
   añadiéndolas a `anclas.json` también entrenan vistas.
3. **Reentrenar vistas con más vídeos** (`python entrenar.py vistas --val bea`).
4. **Volver a medir** con `python comparar.py` y `python evaluar.py out/ gt/`.
5. **Matrícula y carrocería** salen vacías en la ficha (falta un OCR).

## Comandos rápidos
```bash
pip install -r requirements.txt
python -m rodi_damage videos/elisenda.mp4 -o out/elisenda       # ficha.json + evidencias/
python -m rodi_damage videos/*.mp4 -o out/ && python evaluar.py out/ gt/
bash subir_ia360.sh                                              # commit + push vía Entire a la rama ia-360
```
