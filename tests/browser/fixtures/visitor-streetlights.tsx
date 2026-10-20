import React from 'react';
import { createRoot } from 'react-dom/client';
import { ConvexProvider, ConvexReactClient } from 'convex/react';
import VisitorWorldShell from '../../../src/components/VisitorWorldShell';
import '../../../src/index.css';
import '../../../src/i18n';

// The actual public visitor shell, using public read queries only. No simulated identity.
const convexUrl = import.meta.env.VITE_CONVEX_URL;
if (!convexUrl) throw new Error('Set VITE_CONVEX_URL to review the public visitor map.');
const client = new ConvexReactClient(convexUrl);
const root = createRoot(document.getElementById('root')!);
root.render(
  <React.StrictMode>
    <ConvexProvider client={client}>
      <VisitorWorldShell
        mode="public"
        campusId="thu_town"
        onRequestAuthentication={() => {}}
        onExit={() => {}}
      />
    </ConvexProvider>
  </React.StrictMode>,
);

if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
