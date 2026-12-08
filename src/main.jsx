import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import './index.css';
import './styles/shell.css';
import './styles/matches.css';
import './styles/terrace.css';
import App from './App.jsx';
import VisitorStats from './components/VisitorStats.jsx';
import { registerServiceWorker } from './pwa.js';
import { lightCrest } from './ui/crest.js';

// Dark-background crests (see ui/crest.js): if ESPN ever lacks a 500-dark
// file, fall back once to the normal crest instead of showing a broken image.
window.addEventListener('error', (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.src.includes('/teamlogos/soccer/500-dark/')) return;
  img.src = lightCrest(img.src);
}, true);

// Create a client
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
    },
  },
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {/* Provide the client to your App */}
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
        <VisitorStats />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>
);

registerServiceWorker();
