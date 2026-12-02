function setPage() {
  const page = window.location.pathname.split('/').filter(Boolean).join('-') || 'home';
  if (document.body.dataset.page !== page) document.body.dataset.page = page;
}
setPage();
setInterval(setPage, 250);