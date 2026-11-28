# IA 360° de danys: mesura i millores contra els PDFs de Rodi (28/11/2026)

Tot mesurat al Mac Mini M4 (MPS) amb els 5 vídeos oficials. Fitxers: `barrido.json` (escombrat, palanques,
rànquing, LOVO), `final.json` (config final; la base és a `barrido.json → baseline`), `*_fichas.json`
(prediccions sense imatges), `reentrenament.json` (afinament del detector). Reproduir:

```bash
python experimentos.py cache --videos ~/rodi/videos360 --cache ~/rodi/ia360eval/cache   # part cara, 1 cop
python experimentos.py barrido --cache ~/rodi/ia360eval/cache                          # ~1 min
python experimentos.py final --cache ~/rodi/ia360eval/cache --nombre final \
  --ajustes '{"imgsz":768,"ventana":0.25,"juntas_nombre":"demo","zona_coherente":true,"umbral_clase":{"optica_deteriorada":0.9,"cristal_roto":0.9}}'
```

## Regla d'aparellament (fixa, a `evaluar.py`)

Una predicció encerta un dany de referència si (1) la seva `zona` és a les `zonas` acceptades del dany (amb
costat; esquerra = conductor) i (2) el seu tram `t_video`, ampliat ±2 s, se solapa amb el tram `t` del dany
(trets de les fitxes .txt; `null` = tot el vídeo). Modalitat "zona+tipus": a més, el `tipo` principal ha de ser
a `tipos`. Aparellament 1 a 1 de cardinalitat màxima. Prediccions sense parella = FP; danys sense parella = FN.
La línia de base és **la demo tal com la va provar l'usuari**: `conf=0.15, imgsz=512, ventana=0.5,
umbral=0.15` + `filter_panel_gaps`. Les fitxes de sergi i jordi coincideixen element a element amb les
captures de la demo de l'usuari (mateixes zones i confiances).

## Referència (gt/): canvis i comprovacions

- `[CANVI]` Afegits a cada dany: `clase` (tipus principal), `tipos` (tipus acceptats per a "zona+tipus") i
  `t` (trams de temps, de les fitxes .txt). Les `zonas` **no** s'han tocat.
- Costats comprovats contra el vídeo (fotogrames + volant visible = costat del conductor + `anclas.json`):
  - **bea**: el PDF és correcte (0:07 = cantonada davantera DRETA, 0:22-0:27 = costat ESQUERRE); el .txt té
    els costats invertits.
  - **sergi**: el PDF és correcte si s'aparella bé amb el .txt: PDF 6 (paragolpes tras. dret) = .txt 7
    (0:29-0:31) i PDF 7 (paragolpes tras. esquerre) = .txt 8 (0:04-0:05). A 0:04 es veu la cantonada
    posterior ESQUERRA i a 0:30 la DRETA, així que els trams s'han assignat així. El punt 2 del .txt (marques
    porta tras., 0:05-0:08) no és al PDF i no compta.
- 27 danys en total; 5 abolladures (bea 3, elisenda 1 i 3, jordi 8, sergi 5).
- `[ATENCIÓ]` El detector original va veure 20 fotogrames anotats d'angel/jordi/sergi en entrenar: **només
  bea i elisenda són nets** (columnes "nets").

## Resultat: línia de base vs final

Final = `imgsz 768`, fotograma clau cada **0,25 s** (abans 0,5), resta del postprocés igual que la demo +
zona coherent amb la vista + òptica/cristall ≥ 0,9.

### Per vídeo (regla: zona + temps)

| Vídeo | Baseline TP/FP/FN | P | R | F1 | Final TP/FP/FN | P | R | F1 |
|---|---|---|---|---|---|---|---|---|
| angel | 0/3/2 | 0.00 | 0.00 | 0.00 | 1/4/1 | 0.20 | 0.50 | 0.29 |
| bea | 2/5/1 | 0.29 | 0.67 | 0.40 | 1/2/2 | 0.33 | 0.33 | 0.33 |
| elisenda | 1/14/4 | 0.07 | 0.20 | 0.10 | 3/13/2 | 0.19 | 0.60 | 0.29 |
| jordi | 3/3/7 | 0.50 | 0.30 | 0.37 | 5/8/5 | 0.38 | 0.50 | 0.43 |
| sergi | 2/5/5 | 0.29 | 0.29 | 0.29 | 3/3/4 | 0.50 | 0.43 | 0.46 |

| Conjunt | Config | TP/FP/FN | Precisió | Recall | F1 | F1 zona+tipus | Recall abolladures | FP/vídeo |
|---|---|---|---|---|---|---|---|---|
| 5 vídeos | baseline | 8/30/19 | 0.21 | 0.30 | 0.25 | 0.12 | 3/5 | 6.0 |
| 5 vídeos | final | 13/30/14 | 0.30 | 0.48 | 0.37 | 0.26 | 4/5 | 6.0 |
| bea+elisenda (nets) | baseline | 3/19/5 | 0.14 | 0.38 | 0.20 | 0.07 | 2/3 | 9.5 |
| bea+elisenda (nets) | final | 4/15/4 | 0.21 | 0.50 | 0.30 | 0.15 | 3/3 | 7.5 |
| només ≥0,5 ("detectats" a la pàgina) | baseline | 1/6/26 | 0.14 | 0.04 | 0.06 | 0.06 | 0/5 | 1.2 |
| només ≥0,5 ("detectats" a la pàgina) | final | 5/10/22 | 0.33 | 0.18 | 0.24 | 0.14 | 3/5 | 2.0 |

### Per classe (5 vídeos, regla zona + temps)

Recall per classe de la referència = trobat a la zona i el temps correctes, sigui quin sigui el tipus predit
(també el "recall d'abolladures" de les altres taules). Precisió per tipus predit.

| Classe | Recall baseline (GT) | Recall final | Precisió baseline (predites) | Precisió final |
|---|---|---|---|---|
| abolladura | 3/5 | 4/5 | 3/18 | 2/9 |
| cristal_roto | – | – | 0/3 | – |
| grieta | 0/1 | 0/1 | 3/6 | 2/2 |
| llanta_rascada | 0/1 | 0/1 | – | – |
| optica_deteriorada | 1/1 | 1/1 | 1/1 | 1/1 |
| picotazo | 3/6 | 2/6 | – | – |
| pieza_faltante | 0/2 | 1/2 | – | – |
| pintura_deteriorada | 0/3 | 1/3 | – | – |
| rayada | 1/8 | 4/8 | 1/10 | 8/31 |

Lectura honesta: el recall puja de 0,30 a 0,48 amb els mateixos FP (6/vídeo); la precisió segueix baixa.
bea empitjora (2→1 encerts), angel/elisenda/jordi/sergi milloren. A "detectats" (≥ 0,5 a la pàgina) la
millora és més gran (1 → 5 encerts) però amb 10 FP. Les abolladures de la referència són "possibles" i el
model les troba sovint amb un altre tipus (sobretot `rayada`).

## Què s'ha provat (palanques) i per què es queda o no



**sobre la demo (512, 0.5 s)**

| Palanca | F1 | P | R | TP/FP | Abolladures | F1 zona+tipus | F1 nets (bea+elisenda) |
|---|---|---|---|---|---|---|---|
| referencia | 0.246 | 0.21 | 0.30 | 8/30 | 3/5 | 0.123 | 0.200 |
| umbral_final 0.25 | 0.085 | 0.10 | 0.07 | 2/18 | 1/5 | 0.085 | 0.000 |
| umbral_final 0.3 | 0.091 | 0.12 | 0.07 | 2/15 | 1/5 | 0.091 | 0.000 |
| umbral_final 0.4 | 0.056 | 0.11 | 0.04 | 1/8 | 0/5 | 0.056 | 0.000 |
| >=2 fotogramas salvo conf>=0.4 | 0.143 | 0.20 | 0.11 | 3/12 | 1/5 | 0.095 | 0.000 |
| >=2 fotogramas salvo conf>=0.6 | 0.146 | 0.21 | 0.11 | 3/11 | 1/5 | 0.098 | 0.000 |
| >=3 fotogramas salvo conf>=0.6 | 0.114 | 0.25 | 0.07 | 2/6 | 1/5 | 0.114 | 0.000 |
| juntas ampliadas | 0.200 | 0.18 | 0.22 | 6/27 | 1/5 | 0.100 | 0.138 |
| sin filtro de juntas | 0.242 | 0.20 | 0.30 | 8/31 | 3/5 | 0.121 | 0.194 |
| reflejos: max_brillo 0.3 | 0.246 | 0.21 | 0.30 | 8/30 | 3/5 | 0.123 | 0.200 |
| reflejos: max_brillo 0.15 | 0.246 | 0.21 | 0.30 | 8/30 | 3/5 | 0.123 | 0.200 |
| abolladura umbral 0.1 | 0.246 | 0.21 | 0.30 | 8/30 | 3/5 | 0.123 | 0.200 |
| grieta umbral 0.3 | 0.197 | 0.18 | 0.22 | 6/28 | 2/5 | 0.098 | 0.143 |
| óptica/cristal umbral 0.9 | 0.254 | 0.22 | 0.30 | 8/28 | 3/5 | 0.127 | 0.207 |
| conf por fotograma 0.1 | 0.269 | 0.23 | 0.33 | 9/31 | 3/5 | 0.119 | 0.194 |
| zona coherente con la vista | 0.277 | 0.24 | 0.33 | 9/29 | 3/5 | 0.123 | 0.200 |
| imgsz 768 | 0.281 | 0.24 | 0.33 | 9/28 | 4/5 | 0.188 | 0.296 |
| imgsz 1024 | 0.232 | 0.19 | 0.30 | 8/34 | 3/5 | 0.145 | 0.222 |
| ventana 0.25 s | 0.351 | 0.28 | 0.48 | 13/34 | 5/5 | 0.135 | 0.294 |
| imgsz 768 + ventana 0.25 s | 0.371 | 0.30 | 0.48 | 13/30 | 4/5 | 0.229 | 0.296 |
| imgsz 1024 + ventana 0.25 s | 0.256 | 0.20 | 0.37 | 10/41 | 3/5 | 0.154 | 0.222 |

**sobre 768 + 0.25 s**

| Palanca | F1 | P | R | TP/FP | Abolladures | F1 zona+tipus | F1 nets (bea+elisenda) |
|---|---|---|---|---|---|---|---|
| referencia | 0.371 | 0.30 | 0.48 | 13/30 | 4/5 | 0.229 | 0.296 |
| umbral_final 0.25 | 0.316 | 0.30 | 0.33 | 9/21 | 3/5 | 0.175 | 0.261 |
| umbral_final 0.3 | 0.269 | 0.28 | 0.26 | 7/18 | 3/5 | 0.154 | 0.286 |
| umbral_final 0.4 | 0.304 | 0.37 | 0.26 | 7/12 | 3/5 | 0.174 | 0.300 |
| >=2 fotogramas salvo conf>=0.4 | 0.286 | 0.28 | 0.30 | 8/21 | 3/5 | 0.143 | 0.273 |
| >=2 fotogramas salvo conf>=0.6 | 0.286 | 0.28 | 0.30 | 8/21 | 3/5 | 0.143 | 0.273 |
| >=3 fotogramas salvo conf>=0.6 | 0.240 | 0.26 | 0.22 | 6/17 | 2/5 | 0.160 | 0.200 |
| juntas ampliadas | 0.371 | 0.30 | 0.48 | 13/30 | 4/5 | 0.229 | 0.296 |
| sin filtro de juntas | 0.371 | 0.30 | 0.48 | 13/30 | 4/5 | 0.229 | 0.296 |
| reflejos: max_brillo 0.3 | 0.371 | 0.30 | 0.48 | 13/30 | 4/5 | 0.229 | 0.296 |
| reflejos: max_brillo 0.15 | 0.371 | 0.30 | 0.48 | 13/30 | 4/5 | 0.229 | 0.296 |
| abolladura umbral 0.1 | 0.371 | 0.30 | 0.48 | 13/30 | 4/5 | 0.229 | 0.296 |
| grieta umbral 0.3 | 0.348 | 0.29 | 0.44 | 12/30 | 4/5 | 0.232 | 0.296 |
| óptica/cristal umbral 0.9 | 0.371 | 0.30 | 0.48 | 13/30 | 4/5 | 0.257 | 0.296 |
| conf por fotograma 0.1 | 0.366 | 0.29 | 0.48 | 13/31 | 4/5 | 0.225 | 0.296 |
| zona coherente con la vista | 0.371 | 0.30 | 0.48 | 13/30 | 4/5 | 0.229 | 0.296 |


- **Es queda**: fotogrames cada 0,25 s (la palanca més gran: més vistes de cada dany) i `imgsz 768`
  (coincideix més amb la mida de les abolladures petites; 1024 empitjora).
- **Es queda (neutre en F1 de zona)**: zona coherent amb la vista (arregla zones impossibles com "portó" vist
  de lateral, +1 encert a 512) i òptica/cristall ≥ 0,9 (millora F1 zona+tipus 0,229 → 0,257).
- **No es queda**: pujar llindars o exigir ≥ 2-3 fotogrames (els danys reals surten amb confiança baixa:
  es perden encerts més ràpid que FP), juntes ampliades (treuen encerts), filtre de reflexos per
  brillantor (no canvia res: els FP de la pintura blanca no són píxels saturats), conf per fotograma 0,1
  (neutre).

### Rànquing (ajustat sobre els 5, optimista) — top 10 (files sense repetir; juntes i brillantor no hi canvien res)

| # | imgsz | finestra | conf | llindar | min_frames | coherència | òptica/cristall | F1 | P | R | FP/vídeo | Abolladures | F1 nets |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 512 | 0.25 | 0.1 | 0.15 | 1 | True | 0.9 | 0.378 | 0.30 | 0.52 | 6.6 | 5/5 | 0.312 |
| 2 | 768 | 0.25 | 0.15 | 0.2 | 1 | False | 0.7 | 0.375 | 0.32 | 0.44 | 5.0 | 4/5 | 0.308 |
| 3 | 768 | 0.25 | 0.15 | 0.2 | 1 | False | 0.9 | 0.375 | 0.32 | 0.44 | 5.0 | 4/5 | 0.308 |
| 4 | 768 | 0.25 | 0.15 | 0.2 | 1 | True | 0.7 | 0.375 | 0.32 | 0.44 | 5.0 | 4/5 | 0.308 |
| 5 | 768 | 0.25 | 0.15 | 0.2 | 1 | True | 0.9 | 0.375 | 0.32 | 0.44 | 5.0 | 4/5 | 0.308 |

### Deixant un vídeo fora (LOVO)

| Família de configuracions | Nº configs | TP/FP/FN | P | R | F1 |
|---|---|---|---|---|---|
| solo inferencia (imgsz x ventana, 6) | 6 | 13/30/14 | 0.30 | 0.48 | 0.371 |
| inferencia + coherencia + óptica 0.9 + conf (72) | 72 | 13/33/14 | 0.28 | 0.48 | 0.356 |
| rejilla completa | 116640 | 9/27/18 | 0.25 | 0.33 | 0.286 |

Temps de detecció (5 vídeos, MPS): i512_v0.5: 34 s, i512_v0.25: 72 s, i768_v0.5: 44 s, i768_v0.25: 95 s, i1024_v0.5: 76 s, i1024_v0.25: 138 s

- La família "només inferència" tria **768 / 0,25 s als 5 plecs**: la xifra deixant un fora (F1 0,371) és la
  mateixa que ajustant sobre els 5. És la que es desplega.
- Triar entre 116.640 combinacions amb 27 danys sobreajusta: deixant un fora baixa a F1 0,286 (tot i així per
  sobre de la base, 0,246). Per això no es despleguen els ajustos fins del rànquing.
- Temps per vídeo amb la config final: 11-31 s al Mac (abans 4-11 s); Rodi demana < 3 min.

## Reentrenament del detector (danos_v2): provat i descartat

- Plecs nets: deixant fora **bea** i **elisenda** (l'original ja va veure angel/jordi/sergi, aquests 3 plecs no
  serien nets). Afinat de `danos.pt` 20 èpoques, imgsz 768, backbone congelat (freeze=10), lr0 0,002,
  pesos de l'última època (sense triar per validació). ~22 min/plec a MPS.
- Dades per plec (~410 imatges): caixes fetes a mà de les anotacions dels altres 4 vídeos (×3), fotogrames sense danys
  dels altres 4, 119 negatius difícils dels vídeos en directe de la demo (Cupra blanc al capvespre, 2 clips
  únics; les captures que eren còpies dels vídeos oficials s'han exclòs comparant bytes), 124 imatges de
  alihassan-9/Automotive-Anomaly-Detection (CC BY 4.0) i 62 de Kaggle shubhammkumaar/car-damage-parts-detection
  (MIT, 125 abolladures, ×2). Control anti-fuga dHash contra el vídeo deixat fora: 0 imatges descartades.
- Resultat al vídeo deixat fora (config final): **bea 1/2/2 → 0/4/3; elisenda 3/13/2 → 1/16/4**. El model
  afinat veu abolladures a tot arreu al cotxe blanc (confiances fins a 0,97). **No s'adopta**; la demo
  continua amb `danos.pt`. Pesos v2 fora de git (`~/rodi/ia360eval/ds/danos_v2_*.pt` al Mac).
- Fonts que no s'han pogut baixar (Roboflow demana clau d'API → 403): itx-uzzie/car_dent_scratch_detection-1,
  cardamage-fvhwg/car-damage, car-damage-kadad/car-damage-images, car-damage-ymlgz/*,
  roboflow-demo/car-dents-and-scratches. VehiDE: cal registre. Per provar-les: `ROBOFLOW_API_KEY` al Mac i
  revisar la llicència de cada una.

## Límits

- 5 vídeos i 27 danys: una diferència d'1-2 encerts és soroll. Només bea+elisenda són nets per al detector.
- La regla de temps fa servir els trams del .txt (aproximats, ±2 s de marge) i `una_por_zona` amplia
  `t_video`, cosa que fa la regla una mica permissiva per a les zones amb moltes deteccions.
- Les "abolladures" de la referència són gairebé totes "possible abolladura" (pendent de verificar).
- Els FP dominants (reflexos a la pintura blanca d'elisenda, 13 FP) no es poden treure amb llindars; caldria un
  model millor (dades del mateix entorn, negatius de molts cotxes, no d'un de sol).
