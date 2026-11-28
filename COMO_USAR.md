# Cómo usar Rodi View EPS (Auth0 + TigerData + Web 3D + App Móvil)

Guía rápida para que cualquier miembro del equipo pueda clonar la rama `feat/auth0-tigerdata`, configurar sus `.env` y ejecutar todo el proyecto en 2 minutos.

---

## 1. Clonar la rama vía Entire

```bash
entire repo clone /gh/IbrA-kml/rodi-view-eps
cd rodi-view-eps
git checkout feat/auth0-tigerdata
```

---

## 2. Colocar los archivos `.env` (enviados por el grupo del equipo)

> **Importante:** los archivos `.env` están en `.gitignore`. **Nunca** los subas a GitHub/Entire.

Crea estos archivos pegando las variables compartidas por el equipo:

1. `database/.env` *(conexión a TigerData Cloud)*
2. `server/.env` *(API Express: validación JWT Auth0 + conexión TigerData Cloud)*
3. `web/.env` *(App Web React + Three.js: Auth0 SPA)*
4. `mobile/.env` *(App Móvil React Native iOS/Android: Auth0 Native)*

---

## 3. Base de datos — TigerData Cloud (`database/`)

La base de datos compartida en Tiger Cloud **ya tiene aplicadas las migraciones (`001`–`005`) y los datos iniciales**. Solo necesitas ejecutar comandos aquí si haces cambios de esquema o quieres verificar la conexión:

```bash
cd database
npm install
npm run verify      # Comprueba TimescaleDB, Toolkit, hypertables y usuarios
# npm run seed      # Solo si necesitas reaplicar migraciones nuevas o datos demo
```

---

## 4. Arrancar el Backend API (`server/`)

```bash
cd server
npm install
npm run build
npm run start
```

Comprueba que está todo conectado abriendo:
- `http://localhost:4000/health` → debe devolver `"auth0Configured": true` y `"tigerData": { "connected": true }`.

---

## 5. Arrancar la Web React + Three.js (`web/`)

En otra terminal:

```bash
cd web
npm install
npm run dev
```

Abre en tu navegador 👉 **`http://localhost:5173/`**

### Cómo probar el login real con Auth0 (3 roles)
Puedes pulsar **"Crear cuenta nueva en Auth0"** (se crea en Auth0 y se guarda automáticamente en TigerData con rol `cliente`) o iniciar sesión con las **3 cuentas de prueba ya creadas en Auth0**:

| Rol | Email | Contraseña | Qué puede hacer |
| :--- | :--- | :--- | :--- |
| **Cliente** | `cliente@rodiview.dev` | `HackEPS#2026!Tire` | Ver su vehículo en 3D, estado de neumáticos y aprobar acciones del Agente IA (CIBA) |
| **Mecánico** | `mecanico@rodiview.dev` | `HackEPS#2026!Tire` | Revisar detecciones OCR pendientes y guardar nuevas mediciones en TigerData |
| **Admin** | `admin@rodiview.dev` | `HackEPS#2026!Tire` | Ver analítica TimescaleDB Toolkit, gestionar roles y auditar Agentes IA |

> **Nota móvil por Wi-Fi:** si abres la web desde un teléfono por IP local (`http://<IP-DE-TU-PC>:5173/`), los navegadores desactivan Web Crypto en HTTP y Auth0 exige `localhost` o `https://`, así que la web habilita automáticamente el **Modo Demo** para probar el visor 3D y los 3 roles sin fallos.

---

## 6. Arrancar la App Móvil React Native — iOS y Android (`mobile/`)

En otra terminal:

```bash
cd mobile
npm install
npx expo start
```

- Para usar el **login nativo de `react-native-auth0`** en iOS/Android se necesita un **Development Build** (`npx expo run:ios` o `npx expo run:android`), ya que Expo Go no incluye módulos nativos personalizados.
- En dispositivos físicos, cambia `EXPO_PUBLIC_API_BASE_URL` en `mobile/.env` por la IP local de tu ordenador (`http://<TU_IP_LOCAL>:4000`).

---

## 7. Integración con el resto del equipo (`backend/` Python / AI)

- El esquema de `tire_inspections` en TigerData (`database/migrations/003_hypertables_timeseries.sql`) es 100% compatible con `TireAnalysis`, `SidewallResult` y `TreadDepthResult` del módulo de IA en la rama `rodi-neumatics`.
- Para conectar el backend FastAPI de Python directamente a la misma base de datos TigerData, basta con usar la misma variable `TIGERDATA_DATABASE_URL` (`psycopg` / `asyncpg`).

---

## 8. Flujo Git / Entire

```bash
git add <archivos>
git commit -m "feat: tu cambio"
git push origin feat/auth0-tigerdata
```
