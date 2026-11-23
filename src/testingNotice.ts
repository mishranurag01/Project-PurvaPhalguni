const key = 'purvaphalguni:testing-phase-notice-seen';

try {
  if (sessionStorage.getItem(key) === '1') {
    document.documentElement.classList.add('pf-testing-seen');
  } else {
    sessionStorage.setItem(key, '1');
    document.documentElement.classList.add('pf-testing-first');
  }
} catch {
  document.documentElement.classList.add('pf-testing-seen');
}
