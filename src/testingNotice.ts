const key = 'purvaphalguni:testing-phase-notice-seen';

try {
  const preview = new URLSearchParams(window.location.search).get('previewTestingNotice') === '1';
  const alreadySeen = !preview && sessionStorage.getItem(key) === '1';

  if (alreadySeen) {
    document.documentElement.classList.add('pf-testing-seen');
  } else {
    if (!preview) sessionStorage.setItem(key, '1');
    const root = document.documentElement;
    const countdown = document.getElementById('testing-phase-countdown');
    root.classList.add('pf-testing-first');

    let remaining = 10;
    let dismissed = false;
    let paused = false;
    let interval = 0;
    const popup = document.getElementById('testing-phase-popup');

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
      root.classList.add('pf-testing-dismissed');
    };

    if (countdown) countdown.textContent = `This notice closes in ${remaining} seconds · Hold to pause`;
    document.getElementById('testing-phase-dismiss')?.addEventListener('click', dismiss, { once: true });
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
  }
} catch {
  document.documentElement.classList.add('pf-testing-seen');
}
