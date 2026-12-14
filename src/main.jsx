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
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { registerServiceWorker } from './pwa.js';
import { startVisitCount } from './visitCount.js';
import { lightCrest } from './ui/crest.js';
import { reloadForNewVersion } from './ui/errorRecovery.js';

// Vite fires this when a lazily loaded file is missing, usually because a new
// deploy replaced it. Reload once to get the new files; if that already
// happened recently, let the error reach the error boundary instead.
window.addEventListener('vite:preloadError', (e) => {
  if (reloadForNewVersion()) e.preventDefault();
});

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
    <ErrorBoundary variant="page" label="Matchday Arena">
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <App />
          <VisitorStats />
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>
);

registerServiceWorker();
startVisitCount();
