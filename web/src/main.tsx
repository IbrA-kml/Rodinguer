import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { RodiAuthProvider } from './auth/AuthContext';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RodiAuthProvider>
      <App />
    </RodiAuthProvider>
  </React.StrictMode>
);
