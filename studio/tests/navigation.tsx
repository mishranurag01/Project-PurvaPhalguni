// Development-only fixture. Excluded from the production entry/build; never authenticates.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { PracticeStore } from '../../src/services/store';
import { StudioWorkspace } from '../src/StudioWorkspace';
import '../src/studio.css';
import '../src/editorial.css';
if (new URLSearchParams(location.search).has('pending')) PracticeStore.connectAdministration(() => {}, { version: () => undefined, flush: async () => {}, pending: () => true });
createRoot(document.getElementById('root')!).render(<StudioWorkspace user={{ uid: 'synthetic-navigation', name: 'Synthetic Admin', email: 'synthetic@example.test' }} onSignOut={async () => {}} />);
