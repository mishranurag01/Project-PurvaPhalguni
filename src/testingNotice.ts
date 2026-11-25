const key = 'purvaphalguni:testing-phase-notice-seen';

try {
  const preview = new URLSearchParams(window.location.search).get('previewTestingNotice') === '1';
  const alreadySeen = !preview && sessionStorage.getItem(key) === '1';

  if (alreadySeen) {
    document.documentElement.classList.add('pf-testing-seen');
  } else {
    if (!preview) sessionStorage.setItem(key, '1');
    const root = document.documentElement;
    root.classList.add('pf-testing-first');

    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      root.classList.add('pf-testing-dismissed');
    };

    document.getElementById('testing-phase-dismiss')?.addEventListener('click', dismiss, { once: true });
    window.setTimeout(dismiss, 10_000);
  }
} catch {
  document.documentElement.classList.add('pf-testing-seen');
}
