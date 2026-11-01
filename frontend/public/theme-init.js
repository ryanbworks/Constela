// Aplica o tema salvo antes da primeira pintura (evita piscar claro/escuro).
(function () {
  var theme = "dark";
  try {
    var saved = localStorage.getItem("mental-theme");
    if (saved === "light" || saved === "dark") theme = saved;
    else if (saved === "system") theme = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  } catch (e) {}
  document.documentElement.setAttribute("data-theme", theme);
})();
