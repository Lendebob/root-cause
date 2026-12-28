import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@xyflow/react/dist/style.css';
import '@fontsource-variable/source-serif-4';
import './styles.css';
import App from './App';
import { initialLang } from './i18n';
import { startProfileSync } from './ui/profileSync';
import { loadLanguage } from './ui/settings';

startProfileSync();

// The visitor's language is fetched before the first paint, so the page never flashes in English.
const render = () =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
loadLanguage(initialLang()).then(render, render);
