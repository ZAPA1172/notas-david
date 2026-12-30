// Modo día, noche o el del aparato. Se carga antes de pintar para que no parpadee.
(() => {
  const system = matchMedia('(prefers-color-scheme: dark)');
  let saved = 'auto';
  try { saved = localStorage.getItem('modo') || 'auto'; } catch { /* sin permiso: automático */ }
  const apply = () => {
    const dark = saved === 'noche' || (saved !== 'dia' && system.matches);
    document.documentElement.toggleAttribute('data-dark', dark);
    document.querySelector('meta[name=theme-color]').content = dark ? '#14171c' : '#f5f6f8';
  };
  system.addEventListener('change', apply);
  window.theme = {
    get: () => saved,
    set: (m) => { saved = m; try { localStorage.setItem('modo', m); } catch { /* solo esta vez */ } apply(); },
  };
  apply();
})();
