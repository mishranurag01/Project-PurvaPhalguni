const key = 'purvaphalguni:testing-phase-notice-seen';

try {
  const preview = new URLSearchParams(window.location.search).get('previewTestingNotice') === '1';
  if (!preview && sessionStorage.getItem(key) === '1') {
    document.documentElement.classList.add('pf-testing-seen');
  } else {
    if (!preview) sessionStorage.setItem(key, '1');
    document.documentElement.classList.add('pf-testing-first');
  }
} catch {
  document.documentElement.classList.add('pf-testing-seen');
}
