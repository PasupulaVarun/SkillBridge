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
  document.querySelectorAll('[data-pick]').forEach(btn =>
    btn.addEventListener('click', () => selectRole(btn.dataset.pick)));
  document.querySelectorAll('[data-demo]').forEach(btn =>
    btn.addEventListener('click', () => startDemo(btn.dataset.demo)));
  document.getElementById('authForm').addEventListener('input', e => {
    if (e.target.id) clearError(e.target.id);
  });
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

  // Keep native scrolling. The same scene goes from a panorama to a close-up.
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  const stacked = matchMedia('(width < 900px)');
  const story = document.querySelector('.sb-story');
  const journey = story.querySelector('.sb-journey');
  const stops = Array.from(story.querySelectorAll('.sb-stops li'));
  const camera = story.querySelector('.sb-camera');
  const landscape = camera.querySelector('.sb-landscape');
  const links = Array.from(camera.querySelectorAll('a'));
  const piers = camera.querySelector('.sb-piers');
  const horizon = camera.querySelector('.sb-horizon');
  const sky = camera.querySelector('.sb-skyline');
  const water = camera.querySelector('.sb-water');
  const zoom = camera.querySelector('.sb-zoom');
  const traveller = camera.querySelector('.sb-traveller');
  const count = document.getElementById('sb-count');
  const totals = stops.map(stop => stop.querySelector('b').textContent.replace(' of ', ' / '));
  const clamp = value => Math.max(0, Math.min(1, value));
  const smooth = t => t * t * (3 - 2 * t);
  const move = (layer,x,y=0) => layer.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
  let frame = 0;
  let visible = false;

  function draw() {
    frame = 0;
    const viewport = window.innerHeight;
    const rect = story.getBoundingClientRect();
    const box = camera.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    const intro = clamp(1 - rect.top / viewport);
    const open = 1 - smooth(clamp((intro - .22) / .44));
    // Slide the copy up as the panorama clears it. Keep anchor positions fixed.
    const drop = stacked.matches ? 0 : (landscape.offsetHeight - 36) * (1 - smooth(clamp((intro - .60) / .36)));
    const centers = stops.map(stop => {
      const r = stop.getBoundingClientRect();
      return r.top + r.height / 2;
    });
    const focus = (viewport + (stacked.matches ? box.height : 0)) / 2;
    let index = 0;
    while (index + 1 < centers.length && focus >= centers[index+1]) index++;
    const distance = centers[index+1] - centers[index];
    const t = distance ? clamp((focus-centers[index])/distance) : 0;
    const active = index + Math.round(t);

    // Ease the edges in before the first milestone, then lock the frame.
    const approach = Math.max(1, viewport + centers[0] - rect.top - focus);
    const entry = clamp((viewport - rect.top) / approach);
    journey.style.setProperty('--drop', drop + 'px');
    landscape.style.setProperty('--bleed-left', -box.left * open + 'px');
    landscape.style.setProperty('--bleed-right', (box.right - width) * open + 'px');
    landscape.style.setProperty('--corner', (1 - open) * 18 + 'px');

    // The towers are 440 SVG units apart. Keep their feet on the waterline.
    const progress = index + t;
    const pan = 600 * (1 - entry) - 440 * progress;
    const scale = .86 + .14 * entry + .12 * Math.sin(Math.PI * t) ** 2;
    zoom.setAttribute('transform', 'translate(280 264) scale(' + scale + ') translate(-280 -264)');
    move(piers,pan);
    move(horizon,pan * .32);
    move(sky,pan * .067);
    move(water,pan * .62);
    move(traveller,280 - 190 * (1 - entry) + 64 * Math.sin(2 * Math.PI * t),206);

    if (links[active].hasAttribute('aria-current')) return;
    count.textContent = totals[active];
    links.forEach((link,i) => {
      if (i === active) link.setAttribute('aria-current','step');
      else link.removeAttribute('aria-current');
    });
  }
  function schedule() {
    if (visible && !reduced.matches && !frame) frame = requestAnimationFrame(draw);
  }
  function refresh() {
    cancelAnimationFrame(frame);
    frame = 0;
    window.removeEventListener('scroll', schedule);
    if (reduced.matches) {
      [piers, horizon, sky, water, zoom].forEach(layer => layer.removeAttribute('transform'));
      move(traveller,280,206);
      journey.style.removeProperty('--drop');
      landscape.removeAttribute('style');
      count.textContent = '8 target skills';
      links.forEach(link => link.removeAttribute('aria-current'));
    } else if (visible) {
      window.addEventListener('scroll', schedule, {passive:true});
      schedule();
    }
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  }, {rootMargin:'200px 0px'}).observe(story);
  new ResizeObserver(schedule).observe(story);
  reduced.addEventListener('change',refresh);
  window.addEventListener('resize',schedule);
  refresh();
})();
