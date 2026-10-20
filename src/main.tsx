import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import './i18n/index.ts';
import './index.css';
import './components/game-shell/contacts.css';
import 'uplot/dist/uPlot.min.css';
import 'react-toastify/dist/ReactToastify.css';
import ConvexClientProvider from './components/ConvexClientProvider.tsx';
import { installGlobalErrorMonitoring } from './monitoring.ts';

installGlobalErrorMonitoring();

const Home = lazy(() => import('./App.tsx'));
const AdminApp = lazy(() => import('./admin/AdminApp.tsx'));

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ConvexClientProvider>
      <BrowserRouter basename="/ai-town">
        <Suspense
          fallback={
            <div role="status" className="font-system p-6">
              T-Town…
            </div>
          }
        >
          <Routes>
            <Route path="admin/*" element={<AdminApp />} />
            <Route path="*" element={<Home />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ConvexClientProvider>
  </React.StrictMode>,
);
