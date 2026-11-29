(function () {
  var d = document.documentElement, lang, theme;
  try { lang = JSON.parse(localStorage.getItem('jx-admin-lang')); theme = JSON.parse(localStorage.getItem('jx-admin-theme')); } catch (e) { /* ignore */ }
  if (!lang) lang = (navigator.language || '').indexOf('ar') === 0 ? 'ar' : 'en';
  if (!theme) theme = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  d.lang = lang;
  d.dir = lang === 'ar' ? 'rtl' : 'ltr';
  d.dataset.theme = theme;
})();
