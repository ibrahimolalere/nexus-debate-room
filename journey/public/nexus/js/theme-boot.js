/* Glass brand default = dark. Persist light/dark. Load atmosphere on every page. */
(function () {
  try {
    var k = 'nx-theme';
    var p = localStorage.getItem(k);
    var mode = p === 'light' || p === 'dark' ? p : 'dark';
    document.documentElement.setAttribute('data-theme', mode);
    document.documentElement.style.colorScheme = mode;
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'dark');
  }

  // Ensure vivid atmosphere on ALL pages (hub, category, story, …)
  function loadAtmosphere() {
    if (document.querySelector('script[data-nx-atmosphere]')) return;
    var s = document.createElement('script');
    s.src = '/nexus/js/atmosphere.js';
    s.setAttribute('data-nx-atmosphere', '1');
    s.async = false;
    (document.head || document.documentElement).appendChild(s);
  }
  loadAtmosphere();
})();
