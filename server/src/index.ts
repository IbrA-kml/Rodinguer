import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config, isAuth0Configured } from './config.js';
import { checkTigerDataHealth } from './db/tigerdata.js';
import { authRouter } from './routes/auth.js';
import { portalRouter } from './routes/portal.js';
import { videos360Router } from './routes/videos360.js';
import { inspectionsRouter } from './routes/inspections.js';
import { drainQueuedPhotos, drainQueuedVideos } from './ai/bridge.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tirePhotosRouter } from './routes/tirePhotos.js';
import { clientRouter } from './routes/client.js';
import { damageFeedbackRouter } from './routes/damageFeedback.js';

const app = express();

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(
  cors({
    origin: config.corsOrigin.split(',').map((s) => s.trim()),
    credentials: true,
  })
);
app.use(express.json());

app.get('/health', async (_req, res) => {
  const db = await checkTigerDataHealth();
  res.json({
    service: 'rodi-view-eps-api',
    status: 'ok',
    auth0Configured: isAuth0Configured(),
    demoAuthEnabled: config.allowDemoAuth,
    tigerData: db,
  });
});

app.use('/api/auth', authRouter);
app.use('/api/videos-360', videos360Router);
app.use('/api/inspections', inspectionsRouter);
app.use('/api/tire-photos', tirePhotosRouter);
app.use('/api/client', clientRouter);
app.use('/api/vehicles', damageFeedbackRouter);
app.use('/api', portalRouter);

app.listen(config.port, () => {
  // fotos de ruedas que quedaron en cola (subidas sin IA disponible): a la IA ahora
  const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  drainQueuedPhotos(serverRoot)
    .then((n) => n && console.log(`   ${n} foto(s) de ruedas en cola enviadas a la IA`))
    .catch((e) => console.warn('   No se han podido procesar las fotos en cola:', (e as Error).message));
  drainQueuedVideos(serverRoot)
    .then((n) => n && console.log(`   ${n} vídeo(s) 360° en cola enviats a la IA`))
    .catch((e) => console.warn('   No s’han pogut enviar els vídeos en cua:', (e as Error).message));
  console.log(`🚀 Rodi View EPS API listening on http://localhost:${config.port}`);
  console.log(`   Auth0 configured: ${isAuth0Configured()} | Demo fallback: ${config.allowDemoAuth}`);
});
