# rodi-view-eps

Proyecto para la HackEPS.

## Equipo

- [IbrA-kml](https://github.com/IbrA-kml)
- [mtorregrosadev](https://github.com/mtorregrosadev)
- [jportabellag](https://github.com/jportabellag)

## Cómo empezar

```bash
git clone https://github.com/IbrA-kml/rodi-view-eps.git
cd rodi-view-eps
```

Trabajamos en GitHub: cada push a GitHub se sincroniza automáticamente con el
mirror de Entire (`/gh/IbrA-kml/rodi-view-eps`).

---

## Arquitectura (Auth0 + TigerData + React Three.js + React Native)

```text
rodi-view-eps/
├── auth0/        # Post-Login Action RBAC (cliente/mecanico/admin), roles y Auth0 for AI Agents (CIBA)
├── database/     # Base de datos TigerData (PostgreSQL + TimescaleDB + TimescaleDB Toolkit, migraciones, RLS, seed)
├── server/       # API TypeScript (validación JWT Auth0, guard AI Agents y conexión RLS a TigerData)
├── web/          # App Web en React + Three.js (visor 3D de neumáticos + login Auth0 multi-rol)
└── mobile/       # App Móvil en React Native / Expo para iOS y Android (react-native-auth0 multi-rol)
```

### Guías rápidas

1. **Base de datos (TigerData)**: consulta [`database/README.md`](./database/README.md) (`mlh.link/tigerdata-quickstart`, `mlh.link/tigerdata-toolkit`).
2. **Autenticación (Auth0 + AI Agents)**: consulta [`auth0/SETUP_AUTH0.md`](./auth0/SETUP_AUTH0.md) (`mlh.link/Auth0-developerhub`, `mlh.link/Auth0-ai-agents`).
3. **API (`server/`)**:
   ```bash
   cd server && cp .env.example .env && npm install && npm run dev
   ```
4. **Web (`web/` — React + Three.js)**:
   ```bash
   cd web && cp .env.example .env && npm install && npm run dev
   ```
5. **Móvil (`mobile/` — React Native iOS & Android)**:
   ```bash
   cd mobile && cp .env.example .env && npm install && npx expo start
   ```
