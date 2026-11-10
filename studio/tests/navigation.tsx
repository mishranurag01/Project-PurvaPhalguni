// Development-only fixture. Excluded from the production entry/build; never authenticates.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { StudioWorkspace } from '../src/App';
import '../src/studio.css';
createRoot(document.getElementById('root')!).render(<StudioWorkspace user={{ uid: 'synthetic-navigation', name: 'Synthetic Admin', email: 'synthetic@example.test' }} onSignOut={async () => {}} />);
