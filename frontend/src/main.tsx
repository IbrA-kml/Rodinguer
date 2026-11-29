import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource-variable/inter';
import '@fontsource/caveat/600.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/tokens.css';
import './styles/base.css';
import './styles/login.css';
import './styles/panel.css';
import './styles/sheet.css';
import './styles/assistant.css';
import './styles/client.css';
import './styles/mascot.css';
import './styles/lab.css';
import './styles/model3d.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
