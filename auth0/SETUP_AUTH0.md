# Configuración de Auth0 + Auth0 for AI Agents — Rodi View EPS

Esta carpeta centraliza toda la configuración de autenticación y autorización basada en **Auth0**:

- Auth0 Developer Hub: `https://mlh.link/Auth0-developerhub`
- Auth0 for AI Agents: `https://mlh.link/Auth0-ai-agents`

## Roles implementados (3 tipos de usuario)

| Rol Auth0 | Descripción | Acceso Web (React + Three.js) | Acceso App (React Native iOS/Android) |
| :--- | :--- | :--- | :--- |
| `cliente` | Propietario de vehículo | Visor 3D de estado de sus neumáticos, historial y aprobación de acciones del Agente IA (CIBA) | Estado de neumáticos, alertas y aprobación móvil |
| `mecanico` | Técnico de taller Rodi | Cola de inspecciones, validación de lecturas IA (`requires_review`) y alta de mediciones | Escaneo rápido en taller y registro de profundidad |
| `admin` | Administrador global | Gestión de usuarios/roles, analítica TigerData Toolkit y auditoría de logins/Agentes IA | Panel ejecutivo y supervisión de talleres |

## Paso a paso en Auth0 Dashboard

### 1. Crear la API (para RBAC + Tokens JWT)
1. Ve a **Applications → APIs → Create API**.
2. Name: `Rodi View EPS API`
3. Identifier (Audience): `https://api.rodi-view-eps.app`
4. En la pestaña **Settings** de la API:
   - Activa **Enable RBAC**.
   - Activa **Add Permissions in the Access Token**.
5. En **Permissions**, añade los permisos definidos en `auth0/rbac/roles-and-permissions.json`.

### 2. Crear los 3 Roles en Auth0
1. Ve a **User Management → Roles → Create Role**.
2. Crea exactamente estos 3 roles (en minúsculas):
   - `cliente`
   - `mecanico`
   - `admin`
3. Asigna a cada rol sus permisos desde `auth0/rbac/roles-and-permissions.json`.

### 3. Desplegar la Post-Login Action (Inyectar roles en ID Token y Access Token)
1. Ve a **Actions → Library → Create Action → Build from scratch**.
2. Name: `Inject Rodi Roles and Permissions`, Trigger: `Login / Post Login`.
3. Pega el contenido de `auth0/actions/post-login-add-roles.js` y pulsa **Deploy**.
4. Ve a **Actions → Triggers → post-login** y arrastra la Action al flujo entre Start y Complete.

### 4. Crear las Aplicaciones (Web SPA + Native iOS/Android)
- **Web (Single Page Application)**:
  - Allowed Callback URLs: `http://localhost:5173`
  - Allowed Logout URLs: `http://localhost:5173`
  - Allowed Web Origins: `http://localhost:5173`
  - Copia `Domain` y `Client ID` en `web/.env`.
- **Mobile (Native Application — iOS & Android)**:
  - Allowed Callback URLs:
    `rodiview://<TU_AUTH0_DOMAIN>/ios/com.rodiview.eps/callback, rodiview://<TU_AUTH0_DOMAIN>/android/com.rodiview.eps/callback`
  - Allowed Logout URLs: las mismas URLs.
  - Copia `Domain` y `Client ID` en `mobile/.env`.

### 5. Auth0 for AI Agents (`mlh.link/Auth0-ai-agents`)
El servidor (`server/src/auth/aiAgentGuard.ts`) implementa los 4 pilares de Auth0 for AI Agents:
1. **User Authentication**: El usuario humano se autentica con Auth0 Universal Login.
2. **Delegated Scoped Tools**: Cada herramienta del agente `rodi-tire-advisor` valida rol y scope según `auth0/ai-agents/agent-auth-policy.json`.
3. **Human-in-the-Loop (CIBA)**: Acciones sensibles como `approve_tire_replacement` requieren confirmación explícita registrada en TigerData (`ai_agent_telemetry`).
4. **Fine-Grained Authorization**: Las consultas del agente ejecutan PostgreSQL Row-Level Security (`app.current_auth0_sub`, `app.current_role`) para garantizar que un `cliente` nunca acceda a vehículos de terceros.
