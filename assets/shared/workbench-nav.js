{
  const nav = document.querySelector('.workbench-nav');
  const toggle = nav.querySelector('.workbench-nav-toggle');
  const items = nav.querySelector('.workbench-nav-items');
  const isOpen = () => toggle.getAttribute('aria-expanded') === 'true';
  function close() {
    if (!isOpen()) return;
    if (items.contains(document.activeElement)) toggle.focus();
    toggle.setAttribute('aria-expanded', 'false');
  }
  toggle.addEventListener('click', () => {
    if (isOpen()) close();
    else toggle.setAttribute('aria-expanded', 'true');
  });
  items.addEventListener('click', event => {
    if (event.target.closest('a, button')) close();
  });
  document.addEventListener('click', event => {
    if (!nav.contains(event.target)) close();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') close();
  });
  window.addEventListener('hashchange', close);
  window.addEventListener('resize', () => {
    if (!toggle.getClientRects().length) close();
  });
}
