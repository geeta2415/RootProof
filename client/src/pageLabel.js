function setPage() {
  const page = window.location.pathname.split('/').filter(Boolean).join('-') || 'home';
  if (document.body.dataset.page !== page) document.body.dataset.page = page;
}

setPage();
setInterval(setPage, 250);

// Clicking the top bar goes to the dashboard (home page)
document.addEventListener('click', (e) => {
  if (e.clientY > 52) return;
  if (e.target.closest('a, button, input, select, textarea')) return;
  if (window.location.pathname === '/dashboard') return;
  window.history.pushState({}, '', '/dashboard');
  window.dispatchEvent(new PopStateEvent('popstate'));
});