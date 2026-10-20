import React, { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { EntryLoadingScreen } from '../../../src/components/entry/EntryLoadingScreen';
import '../../../src/index.css';
import i18n from '../../../src/i18n';

// Isolated presentation fixture: no registry, accounts, backend, or network retry.
const params = new URLSearchParams(location.search);
void i18n.changeLanguage(params.get('lang') || 'zh');

function Fixture() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!params.has('recover')) return;
    const timer = window.setTimeout(() => setReady(true), 10000);
    return () => window.clearTimeout(timer);
  }, []);
  return ready ? <h1>Fixture ready</h1> : <EntryLoadingScreen />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Fixture />
  </StrictMode>,
);
