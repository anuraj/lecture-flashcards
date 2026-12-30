// Loaded in <head> so that a saved theme applies before the first paint.
(() => {
  const KEY = 'lecture-flashcards:theme';
  const apply = (theme) => {
    if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
    else delete document.documentElement.dataset.theme;
  };
  let saved = 'auto';
  try {
    saved = localStorage.getItem(KEY) || 'auto';
  } catch { /* storage unavailable: follow the system */ }
  apply(saved);

  document.addEventListener('DOMContentLoaded', () => {
    for (const input of document.querySelectorAll('input[name="theme"]')) {
      input.checked = input.value === saved;
      input.addEventListener('change', () => {
        apply(input.value);
        try { localStorage.setItem(KEY, input.value); } catch { /* not remembered */ }
      });
    }
    // Unknown stored values fall back to following the system.
    if (!document.querySelector('input[name="theme"]:checked')) {
      document.querySelector('input[name="theme"][value="auto"]').checked = true;
    }
  });
})();
