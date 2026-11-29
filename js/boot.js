(function () {
  var d = document.documentElement;
  var theme, lang;
  try { theme = JSON.parse(localStorage.getItem('roof-theme')); lang = JSON.parse(localStorage.getItem('roof-lang')); } catch (e) { /* ignore */ }
  if (!theme) theme = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  if (!lang) lang = (navigator.language || '').indexOf('ar') === 0 ? 'ar' : 'en';
  d.dataset.theme = theme;
  d.lang = lang;
  d.dir = lang === 'ar' ? 'rtl' : 'ltr';
  d.classList.add('pre');
})();
