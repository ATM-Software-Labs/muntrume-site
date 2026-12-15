/* t385: hero racing line (vanilla). Marker lap + light parallax; transform/opacity only. Static under prefers-reduced-motion. */
(function () {
  var hero = document.querySelector('.g-hero-stage');
  var line = document.getElementById('gTraceLine');
  var dot = document.getElementById('gTraceDot');
  var box = document.querySelector('.g-trace');
  if (!hero || !line || !dot || !box) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var len = line.getTotalLength(), LAP = 11000, t0 = 0, raf = 0, vis = true;
  var px = 0, py = 0, sy = 0, fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  function ease(p) { return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; }
  function frame(now) {
    raf = 0;
    if (!vis) return;
    if (!t0) t0 = now;
    var p = ((now - t0) % LAP) / LAP, q = line.getPointAtLength(len * (p * 0.85 + ease(p) * 0.15));
    dot.setAttribute('transform', 'translate(' + q.x.toFixed(1) + ' ' + q.y.toFixed(1) + ')');
    box.style.transform = 'translate3d(' + (px * 12).toFixed(1) + 'px,' + (py * 8 - sy * 40).toFixed(1) + 'px,0)';
    box.style.opacity = String(Math.max(0, 1 - sy * 1.2).toFixed(2));
    raf = requestAnimationFrame(frame);
  }
  function run() { if (!raf && vis) raf = requestAnimationFrame(frame); }
  new IntersectionObserver(function (e) { vis = e[0].isIntersecting; if (vis) run(); }, { threshold: 0 }).observe(hero);
  window.addEventListener('scroll', function () { sy = Math.min(1, Math.max(0, scrollY / (hero.offsetHeight || 1))); }, { passive: true });
  if (fine) hero.addEventListener('pointermove', function (e) {
    var r = hero.getBoundingClientRect();
    px = (e.clientX - r.left) / r.width - 0.5; py = (e.clientY - r.top) / r.height - 0.5;
  }, { passive: true });
  setTimeout(run, 1400);
})();
