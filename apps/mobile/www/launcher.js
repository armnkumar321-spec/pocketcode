// Test-build launcher: remembers a PocketCode server address and opens it in this WebView.
// The app itself (editor, local projects, sign-in, Run) comes from that server, exactly as in a
// browser; this page only picks where it lives.
(function () {
  var KEY = 'pocketcode:server';
  var WAIT_MS = 1500;
  var status = document.getElementById('status');
  var form = document.getElementById('form');
  var input = document.getElementById('url');
  var change = document.getElementById('change');
  var timer = null;

  function normalise(raw) {
    var v = (raw || '').trim().replace(/\/+$/, '');
    if (v && !/^https?:\/\//i.test(v)) v = 'http://' + v;
    return v;
  }
  function saved() {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  }
  function save(url) {
    try {
      localStorage.setItem(KEY, url);
    } catch {
      // Storage unavailable: the address is just not remembered.
    }
  }
  function say(text, isError) {
    status.textContent = text;
    status.className = isError ? 'error' : '';
  }
  function showForm(url, message) {
    if (timer) clearTimeout(timer);
    change.hidden = true;
    form.hidden = false;
    input.value = url || '';
    say(message || 'Enter the address of a PocketCode server.', !!message);
  }
  /** Resolves when the server answers anything; rejects on no connection or after 5 s. */
  function reachable(url) {
    var ctrl = new AbortController();
    var t = setTimeout(function () {
      ctrl.abort();
    }, 5000);
    return fetch(url + '/manifest.webmanifest', {
      mode: 'no-cors',
      cache: 'no-store',
      signal: ctrl.signal,
    }).finally(function () {
      clearTimeout(t);
    });
  }
  function open(url) {
    form.hidden = true;
    change.hidden = false;
    say('Connecting to ' + url + '…');
    reachable(url).then(
      function () {
        say('Opening ' + url + '…');
        timer = setTimeout(function () {
          location.replace(url + '/');
        }, WAIT_MS);
      },
      function () {
        showForm(
          url,
          'Cannot reach ' +
            url +
            '. Is the Mac on the same Wi-Fi, and is the preview server running with --host?',
        );
      },
    );
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var url = normalise(input.value);
    if (!url) return;
    save(url);
    open(url);
  });
  change.addEventListener('click', function () {
    showForm(saved() || window.POCKETCODE_DEFAULT_URL || '');
  });

  var start = saved() || window.POCKETCODE_DEFAULT_URL;
  if (start) open(normalise(start));
  else showForm('');
})();
