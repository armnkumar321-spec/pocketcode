// Runs before first paint: apply the cached theme preference so there is no light/dark flash.
// The real preference lives in IndexedDB; lib/theme.ts refreshes this cache whenever it changes.
(function () {
  var pref = 'system';
  try {
    pref = localStorage.getItem('pocketcode:theme') || 'system';
  } catch {
    // Storage blocked: fall back to the system theme.
  }
  var dark =
    pref === 'dark' || (pref !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
