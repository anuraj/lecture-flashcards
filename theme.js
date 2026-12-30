// Loaded in <head> so that the theme applies before the first paint.
(() => {
  const KEY = 'lecture-flashcards:theme';
  const system = matchMedia('(prefers-color-scheme: dark)');
  let choice = 'auto';
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'dark') choice = saved;
  } catch { /* storage unavailable: follow the system */ }

  const apply = () => {
    document.documentElement.dataset.bsTheme = choice !== 'auto' ? choice : system.matches ? 'dark' : 'light';
  };
  apply();
  system.addEventListener('change', apply);

  document.addEventListener('DOMContentLoaded', () => {
    for (const input of document.querySelectorAll('input[name="theme"]')) {
      input.checked = input.value === choice;
      input.addEventListener('change', () => {
        choice = input.value;
        apply();
        try { localStorage.setItem(KEY, choice); } catch { /* not remembered */ }
      });
    }
  });
})();
