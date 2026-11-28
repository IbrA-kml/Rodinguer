# CONTRACTES COMPARTITS — RODI VISION (HackEPS 2026)

> **Contractes congelats entre Persona A (Timamfaya 3D), Persona B (Damage AI), Persona C (Tire AI) i Persona D (App + Integració + PDF + CLI).**  
> **AVÍS OBLIGATORI:** Aquest esquema és el **contracte intern del nostre sistema**. NO s'ha de presentar com el format oficial de correcció de Rodi fins a rebre l'especificació oficial i aplicar-hi l'adaptador (`tools/correction/`).

---

## 1. Convencions globals congelades

### 1.1. Orientació `left / right`
- **`left` / `right` sempre des del punt de vista del conductor assegut dins del vehicle mirant cap endavant** (estàndard automotriu).
  - Exemple: el costat del conductor (a Espanya) és **`left`**.
  - Si un vídeo, un `.txt` o un `.pdf` de mostra genera dubte d'orientació, usar `"side": "unknown"` i `"review_status": "needs_review"`.

### 1.2. Identificadors de rodes (`TirePosition`)
Alineat 1:1 amb `backend/app/schemas/tire.py` i `database/migrations/001_extensions_and_types.sql`:

```text
front_left | front_right | rear_left | rear_right
```
*(Opcional en BD: `spare`, mai obligatori per als 4 pneumàtics de la inspecció).*

### 1.3. Identificadors normalitzats de peces 3D (`VehiclePart`)
Totes les prediccions de **Persona B (M4)** i tots els meshes clicables de **Persona A (Timamfaya M5)** han d'utilitzar **exactament** aquests 22 identificadors:

| Zona | Identificadors exactes |
|---|---|
| Parts superiors / centrals | `hood`, `roof`, `trunk` |
| Para-xocs | `front_bumper`, `rear_bumper` |
| Portes | `front_left_door`, `front_right_door`, `rear_left_door`, `rear_right_door` |
| Aletes / passos de roda | `front_left_fender`, `front_right_fender`, `rear_left_quarter`, `rear_right_quarter` |
| Retrovisors | `left_mirror`, `right_mirror` |
| Rodes / llantes | `front_left_wheel`, `front_right_wheel`, `rear_left_wheel`, `rear_right_wheel` |
| Òptiques davanteres | `left_headlight`, `right_headlight` |
| Altres / incert | `other` |

### 1.4. Estats d'inspecció i revisió
- **Estat d'inspecció (`InspectionStatus`):** `pending` | `processing` | `needs_review` | `confirmed` | `rejected` | `failed`
- **Estat de revisió d'incidència (`ReviewStatus`):** `pending` | `needs_review` | `confirmed` | `rejected`
- **Tipus d'inspecció (`InspectionType`):** `entry` | `exit`
- **Dades simulades:** qualsevol payload mock/demo de desenvolupament ha d'incloure `"is_simulated": true` i mostrar un distintiu visible a la UI.

---

## 2. Contracte de Pneumàtics (`TireAnalysis` — `[IMPLEMENTAT/PROVAT]`)

Font de veritat en codi: `backend/app/schemas/tire.py` (branca `rodi-neumatics`) i alineat amb `database/migrations/003_hypertables_timeseries.sql` (branca `feat/auth0-tigerdata`).

### Regla d'honestedat de `null`
- `null` vol dir **"no mesurat / no llegible"**, mai `0`.
- `tread_depth.method` pertany estrictament a:
  - `"not_measured"` — no s'ha intentat o s'ha rebutjat per qualitat insuficient.
  - `"manual_gauge"` — lectura introduïda manualment pel mecànic amb profundímetre.
  - `"interval_classifier"` — model experimental d'intervals: **NOMÉS omple `interval_estimate`, MAI `inner_mm`/`center_mm`/`outer_mm`**.
  - `"calibrated_geometry"` — mesura geomètrica calibrada i validada (p. ex. perfil làser).

### Exemple de payload `TireAnalysis` (format de referència, NO inferència real)

```json
{
  "tire_id": "front_left",
  "sidewall": {
    "raw_text": "205/55 R16 91V",
    "size_text": "205/55 R16 91V",
    "width_mm": 205,
    "aspect_ratio": 55,
    "construction": "R",
    "rim_inches": 16.0,
    "load_index": 91,
    "load_index_dual": null,
    "load_kg": 615,
    "speed_rating": "V",
    "speed_kmh": 240,
    "brand": null,
    "model": null,
    "dot": {
      "raw": "DOT XXXX 2423",
      "plant_code": "XX",
      "date_code": "2423",
      "week": 24,
      "year": 2023,
      "age_years": 3.4
    },
    "flags": [],
    "confidence": 0.88,
    "warnings": [],
    "regions": [
      {
        "label": "Size",
        "confidence": 0.94,
        "bbox": { "x1": 110, "y1": 210, "x2": 320, "y2": 265 },
        "text": "205/55 R16 91V",
        "text_confidence": 0.91,
        "variant": "unwrap_clahe"
      }
    ]
  },
  "tread_depth": {
    "inner_mm": null,
    "center_mm": null,
    "outer_mm": null,
    "method": "not_measured",
    "interval_estimate": null,
    "grooves_detected": null,
    "notes": ["requires gauge measurement or calibrated capture"]
  },
  "requires_review": true,
  "review_reasons": ["tread depth not measured"],
  "model_versions": {
    "ocr": "paddleocr-...",
    "sidewall_detector": "yolo11s-sidewall-v1"
  },
  "processing_ms": 420
}
```

---

## 3. Contracte de Danys 360° (`Damage` — per a M4 ↔ M5 Timamfaya ↔ M6/M7)

### Categories de dany (`DamageType`)
`scratch` | `scuff` | `dent` | `crack` | `paint_damage` | `missing_part` | `other` | `unknown`

### Severitat (`DamageSeverity`, opcional — només si el model o humà la fonamenta)
`low` | `medium` | `high` | `unknown`

### Consolidació de fotogrames
Un mateix dany vist en 12 fotogrames **és UN sol objecte `Damage`** amb una llista `evidences[]` (ordenades amb la millor captura primer).

### Esquema `Damage` (exemple de format, NO inferència real)

```json
{
  "damage_id": "dmg-001",
  "inspection_id": "insp-demo-001",
  "type": "dent",
  "severity": "medium",
  "panel": "rear_bumper",
  "side": "right",
  "video_time_s": 24.0,
  "bbox_xyxy": [412.0, 280.0, 690.0, 510.0],
  "mask_rle": null,
  "confidence": 0.76,
  "review_status": "needs_review",
  "mechanic_notes": null,
  "model_version": "damage-detector-v0",
  "evidence_file_id": "ev-frame-0240",
  "evidences": [
    {
      "evidence_file_id": "ev-frame-0240",
      "frame_index": 720,
      "video_time_s": 24.0,
      "image_url": "/api/inspections/insp-demo-001/evidence/ev-frame-0240.jpg",
      "bbox_xyxy": [412.0, 280.0, 690.0, 510.0]
    }
  ]
}
```

### Contracte de props de Timamfaya (`web/src/components/Timamfaya/`)
El visor 3D **NOMÉS depèn d'aquest tipus TypeScript**, mai de detalls de PyTorch/YOLO:

```ts
export type VehiclePart =
  | 'hood' | 'roof' | 'trunk' | 'front_bumper' | 'rear_bumper'
  | 'front_left_door' | 'front_right_door' | 'rear_left_door' | 'rear_right_door'
  | 'front_left_fender' | 'front_right_fender' | 'rear_left_quarter' | 'rear_right_quarter'
  | 'left_mirror' | 'right_mirror'
  | 'front_left_wheel' | 'front_right_wheel' | 'rear_left_wheel' | 'rear_right_wheel'
  | 'left_headlight' | 'right_headlight'
  | 'other';

export interface TimamfayaProps {
  damages: Damage[];
  tires: Partial<Record<TirePosition, TireAnalysis>>;
  missingCoveragePanels?: VehiclePart[];
  selectedDamageId?: string | null;
  selectedPart?: VehiclePart | null;
  onSelectDamage?: (damage: Damage) => void;
  onSelectPart?: (part: VehiclePart) => void;
  isSimulated?: boolean;
}
```

---

## 4. Contracte d'Inspecció completa (`Inspection`)

```json
{
  "inspection_id": "insp-demo-001",
  "inspection_type": "entry",
  "status": "needs_review",
  "is_simulated": true,
  "created_at": "2026-11-28T14:40:00Z",
  "vehicle": {
    "reference": "vehicle-001",
    "license_plate": null,
    "make": "Toyota",
    "model": "Corolla"
  },
  "tires": {
    "front_left": null,
    "front_right": null,
    "rear_left": null,
    "rear_right": null
  },
  "damages": [],
  "missing_coverage_panels": [],
  "recommendations": [],
  "timings_ms": {
    "active_mechanic_ms": null,
    "ai_processing_ms": null
  }
}
```

---

## 5. Endpoints HTTP acordats

### 5.1. Ja implementats a `backend/` Python (FastAPI, branca `rodi-neumatics`) `[IMPLEMENTAT/PROVAT]`
- `GET  /health`
- `POST /tires/parse` (`Form: text`) — Nivell 1
- `POST /tires/sidewall` (`File: image`, `Form: tire_id?`) — Nivell 2 → `TireAnalysis`
- `POST /tires/tread/manual` (`Form: inner_mm?, center_mm?, outer_mm?`) — Nivell 3 manual → `TreadDepthResult`

### 5.2. Ja implementats a `server/` Node/TS (Express + Auth0 + TigerData, branca `feat/auth0-tigerdata`) `[IMPLEMENTAT EN BRANCA NO INTEGRADA]`
- `GET  /health`
- `GET  /api/auth/*` (perfil i rols Auth0)
- `GET  /api/vehicles` (amb RLS)
- `GET  /api/inspections/latest/:vehicleId`
- `POST /api/inspections`
- `POST /api/ai-agent/invoke` (Auth0 for AI Agents + CIBA)

### 5.3. Endpoints d'orquestració d'inspecció a completar (FastAPI + proxy opcional a `server/`) `[NO IMPLEMENTAT]`
```text
POST   /api/inspections
GET    /api/inspections/{id}
POST   /api/inspections/{id}/tires/{wheel}/sidewall     # delega a SidewallPipeline
POST   /api/inspections/{id}/tires/{wheel}/tread        # lectura calibrada o manual
POST   /api/inspections/{id}/vehicle/video360           # puja vídeo (no bloquejant)
POST   /api/inspections/{id}/analyze                    # llança anàlisi en segon pla
GET    /api/inspections/{id}/results                    # estat + resultats parcials/finals
PATCH  /api/inspections/{id}/damages/{damage_id}        # confirm/reject/notes humà
GET    /api/inspections/{id}/evidence/{evidence_id}.jpg # fotograma/retall evidència
GET    /api/inspections/{id}/report.pdf                 # informe PDF client (Nivell 4)
GET    /api/inspections/{id}/export.json                # JSON intern (o ?format=rodi)
```

---

## 6. Adaptador al Script de Correcció Oficial (M8)

Quan Rodi faciliti l'especificació exacta del script de correcció:
1. L'entrada/sortida oficial es posa a `tools/correction/` (adaptador pur de traducció).
2. El CLI autònom `backend/scripts/grade_cli.py` exposa subcomandes reproduïbles offline:
   - `predict_sidewall --input <dir|img> --out <json|jsonl>`
   - `predict_tread --input <dir|img> --out <json|jsonl>`
   - `predict_damage --input <dir|video> --out <json|jsonl>`
3. Cap canvi de format del jurat ha de trencar els esquemes interns ni el visor Timamfaya.
