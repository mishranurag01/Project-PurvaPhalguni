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
    let interval = 0;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      window.clearInterval(interval);
      root.classList.add('pf-testing-dismissed');
    };

    if (countdown) countdown.textContent = `This notice closes in ${remaining} seconds`;
    document.getElementById('testing-phase-dismiss')?.addEventListener('click', dismiss, { once: true });
    interval = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        if (countdown) countdown.textContent = 'Closing notice…';
        dismiss();
        return;
      }
      if (countdown) countdown.textContent = `This notice closes in ${remaining} seconds`;
    }, 1000);
  }
} catch {
  document.documentElement.classList.add('pf-testing-seen');
}
