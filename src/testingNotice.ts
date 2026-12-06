const key = 'purvaphalguni:testing-phase-notice-seen';

try {
  const preview = new URLSearchParams(window.location.search).get('previewTestingNotice') === '1';
  let alreadySeen = false;
  let introAlreadySeen = false;
  try {
    alreadySeen = !preview && sessionStorage.getItem(key) === '1';
    introAlreadySeen = sessionStorage.getItem('purvaphalguni:intro-seen') === '1';
  } catch {
    // Continue with the first-visit flow when session storage is unavailable.
  }

  const root = document.documentElement;
  const popup = document.getElementById('testing-phase-popup');
  const compact = document.getElementById('testing-phase-compact');
  const app = document.getElementById('root');

  // The first-visit notice is a modal: the page behind it must not take clicks
  // or keyboard focus until it is dismissed.
  const releasePage = () => app?.removeAttribute('inert');

  // The compact testing-phase strip can reopen the full notice at any time.
  compact?.addEventListener('click', () => {
    root.classList.add('pf-testing-reopened');
    app?.setAttribute('inert', '');
  });

  const closePopup = () => {
    releasePage();
    if (root.classList.contains('pf-testing-reopened')) {
      root.classList.remove('pf-testing-reopened');
      return;
    }
    if (root.classList.contains('pf-testing-first')) {
      root.classList.add('pf-testing-dismissed');
    }
  };
  document.getElementById('testing-phase-dismiss')?.addEventListener('click', closePopup);

  if (alreadySeen) {
    root.classList.add('pf-testing-seen');
  } else {
    let started = false;

    const startFirstNotice = () => {
      if (started) return;
      started = true;
      if (!preview) {
        try { sessionStorage.setItem(key, '1'); } catch { /* Storage may be disabled. */ }
      }

      const countdown = document.getElementById('testing-phase-countdown');
      root.classList.add('pf-testing-first');
      app?.setAttribute('inert', '');

      let remaining = 10;
      let dismissed = false;
      let paused = false;
      let interval = 0;

      // Holding the notice pauses its countdown; releasing anywhere resumes it.
      popup?.addEventListener('pointerdown', (event) => {
        if ((event.target as HTMLElement).closest('#testing-phase-dismiss')) return;
        // Suppress the browser's long-press text-selection gesture and pause immediately.
        event.preventDefault();
        paused = true;
      }, { capture: true });
      document.addEventListener('pointerup', () => { paused = false; });
      document.addEventListener('pointercancel', () => { paused = false; });
      window.addEventListener('blur', () => { paused = false; });

      const dismiss = () => {
        if (dismissed) return;
        dismissed = true;
        window.clearInterval(interval);
        releasePage();
        root.classList.add('pf-testing-dismissed');
      };

      if (countdown) countdown.textContent = `This notice closes in ${remaining} seconds · Hold to pause`;
      interval = window.setInterval(() => {
        if (paused) return;
        remaining -= 1;
        if (remaining <= 0) {
          if (countdown) countdown.textContent = 'Closing notice…';
          dismiss();
          return;
        }
        if (countdown) countdown.textContent = `This notice closes in ${remaining} seconds · Hold to pause`;
      }, 1000);
    };

    const isHomeRoute = window.location.pathname === '/' || window.location.pathname === '/index.html';
    if (isHomeRoute && !introAlreadySeen) {
      // The intro is rendered by React; do not show the notice or start its
      // countdown until that sequence reports completion or an immediate skip.
      window.addEventListener('purvaphalguni:intro-complete', startFirstNotice, { once: true });
    } else {
      startFirstNotice();
    }
  }
} catch {
  document.documentElement.classList.add('pf-testing-seen');
}
