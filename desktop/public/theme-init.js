(function () {
  var query = new URLSearchParams(location.search).get("theme");
  var stored = null;
  try {
    stored = localStorage.getItem("mmt-sync-theme");
  } catch (e) {
    stored = null;
  }
  // The app shell is designed dark-only (no visible theme switch): the OS light preference or an old
  // stored value must not mix light tokens into the dark shell. ?theme=light remains for QA only.
  var theme = query === "light" ? "light" : "dark";
  if (stored === "light") {
    try {
      localStorage.setItem("mmt-sync-theme", "dark");
    } catch (e) {
      /* sin almacenamiento */
    }
  }
  document.documentElement.setAttribute("data-theme", theme);
  try {
    if (localStorage.getItem("mmt-light-perf") === "1") {
      document.documentElement.classList.add("mmt-light-perf");
    }
  } catch (e) {
    /* la preferencia visual no bloquea el arranque */
  }
})();
