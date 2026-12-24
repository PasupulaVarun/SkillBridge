// All previews are local examples. Only enter(user) chooses a signed-in role.
(() => {
  const tabs = Array.from(document.querySelectorAll('#landing [role=tab]'));
  const roles = tabs.map(tab => tab.textContent);
  let selected = 0;
  function preview(index) {
    selected = index;
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = i !== index;
    });
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => preview(i));
    tab.addEventListener('keydown', e => {
      const targets = { Home:0, End:tabs.length-1, ArrowLeft:(i+tabs.length-1)%tabs.length,
        ArrowRight:(i+1)%tabs.length };
      if (!Object.hasOwn(targets, e.key)) return;
      e.preventDefault();
      preview(targets[e.key]);
      tabs[selected].focus();
    });
  });

  document.querySelectorAll('[data-login]').forEach(btn =>
    btn.addEventListener('click', () => openLogin()));
  document.querySelectorAll('[data-register]').forEach(btn =>
    btn.addEventListener('click', () => openLogin('register',btn.dataset.register || roles[selected])));
  const portal = document.getElementById('login');
  document.getElementById('sb-close').addEventListener('click', () => portal.close());
  document.getElementById('loginTab').addEventListener('click', () => setAuthMode('login'));
  document.getElementById('registerTab').addEventListener('click', () => setAuthMode('register'));
  portal.addEventListener('close', () => {
    if (portal.open) return;
    document.getElementById('authPassword').value = '';
    if (!authSubmitting) document.getElementById('authForm').reset();
    if (document.activeElement === document.body && !document.getElementById('landing').classList.contains('hidden')) {
      portalOpener?.focus({preventScroll:true});
    }
  });

  // Pan only the illustration. Every milestone remains in normal document flow.
  const wide = matchMedia('(min-width:900px) and (min-height:580px), (max-width:899.98px) and (min-height:660px)');
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  const stops = Array.from(document.querySelectorAll('.sb-stops li'));
  const camera = document.querySelector('.sb-camera');
  const links = Array.from(camera.querySelectorAll('a'));
  const piers = camera.querySelector('.sb-piers');
  const horizon = camera.querySelector('.sb-horizon');
  const count = document.getElementById('sb-count');
  const totals = stops.map(stop => stop.querySelector('b').textContent.replace(' of ', ' / '));
  let frame = 0;
  let visible = false;
  function draw() {
    frame = 0;
    const centers = stops.map(stop => {
      const rect = stop.getBoundingClientRect();
      return rect.top + rect.height / 2;
    });
    const y = (window.innerHeight + (window.innerWidth < 900 ? camera.offsetHeight : 0)) / 2;
    let index = 0;
    while (index+1 < centers.length && y >= centers[index+1]) index++;
    const distance = centers[index+1] - centers[index];
    const t = distance ? Math.max(0, Math.min(1, (y-centers[index])/distance)) : 0;
    const active = index + Math.round(t);
    const x = (index + t) * -380;
    piers.setAttribute('transform', 'translate(' + x + ' 0)');
    horizon.setAttribute('transform', 'translate(' + x * 0.45 + ' 0)');
    if (links[active].hasAttribute('aria-current')) return;
    count.textContent = totals[active];
    links.forEach((link,i) => {
      if (i === active) link.setAttribute('aria-current','step');
      else link.removeAttribute('aria-current');
    });
  }
  function schedule() {
    if (visible && wide.matches && !reduced.matches && !frame) frame = requestAnimationFrame(draw);
  }
  function refresh() {
    cancelAnimationFrame(frame);
    frame = 0;
    window.removeEventListener('scroll', schedule);
    if (visible && wide.matches && !reduced.matches) {
      window.addEventListener('scroll', schedule, {passive:true});
      schedule();
    } else if (reduced.matches || !wide.matches) {
      piers.removeAttribute('transform');
      horizon.removeAttribute('transform');
      count.textContent = '8 target skills';
      links.forEach(link => link.removeAttribute('aria-current'));
    }
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  }).observe(document.querySelector('.sb-story'));
  reduced.addEventListener('change',refresh);
  wide.addEventListener('change',refresh);
  window.addEventListener('resize',schedule);
  refresh();
})();
