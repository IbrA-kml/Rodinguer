# Base de Datos — TigerData (PostgreSQL + TimescaleDB + Toolkit)

Toda la capa de datos del proyecto **Rodi View EPS** vive de forma ordenada dentro de esta carpeta (`database/`) y está diseñada 100% para **TigerData** (anteriormente Timescale):

- Quickstart oficial: `https://mlh.link/tigerdata-quickstart`
- Tutoriales: `https://mlh.link/trigerdata-tutorials`
- Toolkit (hyperfunctions): `https://mlh.link/tigerdata-toolkit`

## Arquitectura ordenada

```text
database/
├── docker-compose.yml                  # Entorno local timescale/timescaledb-ha:pg17
├── .env.example                        # Configuración Tiger Cloud o Docker local
├── package.json                        # Scripts npm: migrate, seed, verify
├── migrations/
│   ├── 001_extensions_and_types.sql    # timescaledb, timescaledb_toolkit, ENUMs (cliente/mecanico/admin)
│   ├── 002_core_relational_tables.sql  # workshops, users (Auth0 sub), vehicles, tires, work_orders
│   ├── 003_hypertables_timeseries.sql  # Hypertables: tire_inspections, auth_audit_events, ai_agent_telemetry + compresión
│   ├── 004_toolkit_analytics_views.sql # Continuous Aggregates + Toolkit hyperfunctions (stats_agg, percentile_agg, time_weight)
│   └── 005_row_level_security.sql      # Políticas RLS alineadas con roles Auth0 y Auth0 AI Agents
├── seeds/
│   └── seed_dev_data.sql               # Datos demo de talleres Rodi, usuarios (3 roles), coche y lecturas históricas
└── scripts/
    ├── migrate.mjs                     # Ejecutor idempotente de migraciones y seed
    └── verify_tigerdata.mjs            # Comprobación de extensiones, hypertables y hyperfunctions
```

## Cómo conectar con Tiger Cloud (Recomendado)

1. Crea un servicio en Tiger Cloud siguiendo `mlh.link/tigerdata-quickstart`.
2. Copia `database/.env.example` a `database/.env` y pega tu `TIGERDATA_DATABASE_URL` con `TIGERDATA_SSL=true`.
3. Instala y ejecuta migraciones + datos demo:

```bash
cd database
npm install
npm run seed
npm run verify
```

## Cómo levantar en local con Docker (compatible con TigerData Toolkit)

```bash
cd database
cp .env.example .env
docker compose up -d
npm install
npm run seed
npm run verify
```
