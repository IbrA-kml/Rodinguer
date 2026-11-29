import dotenv from 'dotenv';
dotenv.config();
export const config = {
    port: Number(process.env.PORT || 4000),
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    auth0Domain: process.env.AUTH0_DOMAIN || '',
    auth0Audience: process.env.AUTH0_AUDIENCE || 'https://api.rodi-view-eps.app',
    auth0ClaimNamespace: process.env.AUTH0_CLAIM_NAMESPACE || 'https://rodi-view-eps.app',
    allowDemoAuth: process.env.ALLOW_DEMO_AUTH === 'true',
    tigerDataUrl: process.env.TIGERDATA_DATABASE_URL ||
        process.env.DATABASE_URL ||
        'postgres://rodi_admin:rodi_dev_password@localhost:5432/rodi_view',
    tigerDataSsl: process.env.TIGERDATA_SSL === 'true',
};
export function isAuth0Configured() {
    return Boolean(config.auth0Domain &&
        !config.auth0Domain.includes('your-tenant') &&
        config.auth0Audience);
}
