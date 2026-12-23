// Recreates the app's backdrop: a field of soft gray rounded shapes radiating from the
// center. Pointer movement tints nearby shapes with the app's vivid palette, and a tap
// sends a colored pulse outward, like a successful scan.
(() => {
  const canvas = document.getElementById("backdrop");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const palette = ["#ff5fb8", "#e04cff", "#8c6cff", "#4f9bff", "#3fd8f0", "#ff8a6b"];
  const restGray = [174, 178, 186];
  const SPACING = 30;
  const PULSE_SECONDS = 1.6;

  let width = 0;
  let height = 0;
  let shapes = [];
  let pointer = null;
  let pulse = null;

  function polygon(points, rounding) {
    const path = new Path2D();
    points.forEach((corner, i) => {
      const prev = points[(i + points.length - 1) % points.length];
      const next = points[(i + 1) % points.length];
      const sx = corner[0] + (prev[0] - corner[0]) * rounding;
      const sy = corner[1] + (prev[1] - corner[1]) * rounding;
      const ex = corner[0] + (next[0] - corner[0]) * rounding;
      const ey = corner[1] + (next[1] - corner[1]) * rounding;
      if (i === 0) path.moveTo(sx, sy);
      else path.lineTo(sx, sy);
      path.quadraticCurveTo(corner[0], corner[1], ex, ey);
    });
    path.closePath();
    return path;
  }

  const polar = (r, deg) => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180)];
  const unitShapes = [
    polygon([polar(1, 0), polar(1, 120), polar(1, 240)], 0.3),
    polygon(Array.from({ length: 4 }, (_, i) => polar(1.05, 45 + i * 90)), 0.28),
    polygon(Array.from({ length: 24 }, (_, i) => polar(i % 2 === 0 ? 1 : 0.8, i * 15)), 0.25),
  ];
  const tilts = [-25, 15, 0];

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const paletteRgb = palette.map(hexToRgb);

  function colorAt(angle) {
    const t = ((angle / (2 * Math.PI)) % 1 + 1) % 1 * paletteRgb.length;
    const a = paletteRgb[Math.floor(t) % paletteRgb.length];
    const b = paletteRgb[(Math.floor(t) + 1) % paletteRgb.length];
    const f = t % 1;
    return a.map((v, i) => v + (b[i] - v) * f);
  }

  function resize() {
    // The canvas is 100lvh tall, so phone address bars showing/hiding don't change its size.
    const rect = canvas.getBoundingClientRect();
    if (Math.round(rect.width) === width && Math.round(rect.height) === height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.round(rect.width);
    height = Math.round(rect.height);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const reach = Math.hypot(width / 2, height / 2);
    const spacing = width < 640 ? 26 : SPACING;
    const steps = Math.ceil(reach / spacing);
    shapes = [];
    for (let row = -steps; row <= steps; row++) {
      const shift = row % 2 === 0 ? 0 : spacing / 2;
      for (let col = -steps; col <= steps; col++) {
        const x = col * spacing + shift;
        const y = row * spacing;
        const distance = Math.hypot(x, y);
        if (distance > reach) continue;
        shapes.push({
          x,
          y,
          distance: distance / reach,
          radius: distance,
          angle: Math.atan2(y, x),
          kind: row % 2 === 0 ? ((col % 2) + 2) % 2 : 2,
          phase: ((shapes.length * 0.618034) % 1) * Math.PI * 2,
        });
      }
    }
    if (reduceMotion) draw(0);
  }

  function draw(seconds) {
    ctx.clearRect(0, 0, width, height);
    const cx = width / 2;
    const cy = height * 0.38;
    const swirl = reduceMotion ? 0 : Math.sin(seconds * 0.15) * 0.08;
    const pulseAge = pulse === null ? -1 : seconds - pulse;
    const pulseOn = pulseAge >= 0 && pulseAge <= PULSE_SECONDS;

    for (const s of shapes) {
      const theta = s.angle + swirl * (1 - s.distance);
      const orbit = s.radius + (reduceMotion ? 0 : 2.5 * Math.sin(seconds * 1.3 + s.phase));
      const x = cx + orbit * Math.cos(theta);
      const y = cy + orbit * Math.sin(theta);
      if (x < -10 || y < -10 || x > width + 10 || y > height + 10) continue;

      // Shapes grow toward the edges, like the halftone field in the app.
      let size = 1.6 + 2.4 * s.distance;
      let vivid = 0;
      if (pointer) {
        const near = Math.max(0, 1 - Math.hypot(x - pointer.x, y - pointer.y) / 140);
        size += 3 * near;
        vivid = Math.max(vivid, near);
      }
      if (pulseOn) {
        const front = (pulseAge / PULSE_SECONDS) * 1.15;
        const band = Math.max(0, 1 - Math.abs(s.distance - front) / 0.12);
        const fade = 1 - pulseAge / PULSE_SECONDS;
        size += 4 * band * fade;
        vivid = Math.max(vivid, band * fade);
      }

      const tint = colorAt(theta);
      const rgb = restGray.map((v, i) => Math.round(v + (tint[i] - v) * vivid));
      const alpha = 0.16 + 0.3 * s.distance + 0.5 * vivid;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(((tilts[s.kind] + (theta - s.angle) * 57.3) * Math.PI) / 180);
      ctx.scale(size, size);
      ctx.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Math.min(alpha, 0.9)})`;
      ctx.fill(unitShapes[s.kind]);
      ctx.restore();
    }
  }

  function frame(time) {
    draw(time / 1000);
    requestAnimationFrame(frame);
  }

  window.addEventListener("resize", resize);
  if (!reduceMotion) {
    window.addEventListener("pointermove", (e) => {
      pointer = { x: e.clientX, y: e.clientY };
    });
    document.addEventListener("pointerleave", () => {
      pointer = null;
    });
    window.addEventListener("pointerdown", (e) => {
      pulse = performance.now() / 1000;
      pointer = { x: e.clientX, y: e.clientY };
    });
    const releaseTouch = (e) => {
      if (e.pointerType !== "mouse") pointer = null;
    };
    window.addEventListener("pointerup", releaseTouch);
    window.addEventListener("pointercancel", releaseTouch);
  }

  resize();
  if (!reduceMotion) requestAnimationFrame(frame);
})();

document.querySelectorAll("[data-year]").forEach((el) => {
  el.textContent = new Date().getFullYear();
});
