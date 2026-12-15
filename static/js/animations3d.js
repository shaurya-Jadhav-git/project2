/**
 * Futuristic 3D Motion, Ambient Particle Depth & Interactive Tilt for Silent Voice:
 * - Subtle 3D starfield/neural depth backdrop on desktop & mobile (lightweight Canvas2D)
 * - Interactive 3D perspective tilt on hero stage & .sv-card-hover cards
 * - Smooth IntersectionObserver 3D entrance reveal on scroll
 * Respects prefers-reduced-motion automatically.
 */
(function () {
  document.addEventListener("DOMContentLoaded", () => {
    const prefersReduced =
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      document.querySelectorAll(".sv-reveal").forEach((el) => el.classList.add("sv-visible"));
      return;
    }

    // 1. Ambient 3D Depth Neural Particles Backdrop
    initAmbient3DBackdrop();

    // 2. Scroll-triggered smooth 3D entrance
    const revealTargets = document.querySelectorAll(".sv-card, .sv-sign-card, .sv-pictogram-btn");
    if ("IntersectionObserver" in window) {
      const obs = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("sv-visible");
              obs.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.08, rootMargin: "0px 0px -20px 0px" }
      );
      revealTargets.forEach((el) => {
        el.classList.add("sv-reveal");
        obs.observe(el);
      });
    }

    // 3. Pointer-tracking 3D tilt on hero & depth cards
    const attachTilt = (el, maxDeg = 4.5) => {
      el.classList.add("sv-tilt-3d");
      el.addEventListener("pointermove", (e) => {
        if (e.pointerType === "touch") return;
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        const rx = (-ny * maxDeg * 2).toFixed(2);
        const ry = (nx * maxDeg * 2).toFixed(2);
        el.style.transform = `perspective(1050px) rotateX(${rx}deg) rotateY(${ry}deg) translateZ(6px)`;
      });
      el.addEventListener("pointerleave", () => {
        el.style.transform = "";
      });
    };

    document.querySelectorAll(".sv-hero-stage").forEach((el) => attachTilt(el, 3.0));
    document.querySelectorAll(".sv-card-hover").forEach((el) => attachTilt(el, 3.5));
  });

  function initAmbient3DBackdrop() {
    if (document.getElementById("svAmbient3DBackdrop")) return;
    const canvas = document.createElement("canvas");
    canvas.id = "svAmbient3DBackdrop";
    canvas.setAttribute("aria-hidden", "true");
    document.body.insertBefore(canvas, document.body.firstChild);

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let w = 0;
    let h = 0;
    const count = 44;
    const nodes = [];

    function resize() {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    }
    resize();
    window.addEventListener("resize", resize);

    for (let i = 0; i < count; i++) {
      nodes.push({
        x: (Math.random() - 0.5) * 1.8,
        y: (Math.random() - 0.5) * 1.8,
        z: 0.25 + Math.random() * 1.2,
        vz: -0.04 - Math.random() * 0.05,
        hue: i % 2 === 0 ? "56, 189, 248" : "168, 85, 247"
      });
    }

    let pointerX = 0;
    let pointerY = 0;
    window.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      pointerX = (e.clientX / Math.max(1, w) - 0.5) * 0.08;
      pointerY = (e.clientY / Math.max(1, h) - 0.5) * 0.08;
    });

    let last = performance.now();
    function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, w, h);

      const projected = [];
      for (const n of nodes) {
        n.z += n.vz * dt;
        if (n.z <= 0.12) {
          n.x = (Math.random() - 0.5) * 1.8;
          n.y = (Math.random() - 0.5) * 1.8;
          n.z = 1.45;
        }
        const sx = w * 0.5 + ((n.x + pointerX) / n.z) * w * 0.48;
        const sy = h * 0.5 + ((n.y + pointerY) / n.z) * h * 0.48;
        const r = Math.max(0.8, (1.5 - n.z) * 2.2);
        const alpha = Math.max(0.08, Math.min(0.55, (1.45 - n.z) * 0.5));
        projected.push({ sx, sy, r, alpha, hue: n.hue });
      }

      // Subtle glowing neural links
      for (let i = 0; i < projected.length; i++) {
        const a = projected[i];
        if (a.sx < -20 || a.sx > w + 20 || a.sy < -20 || a.sy > h + 20) continue;
        for (let j = i + 1; j < projected.length; j++) {
          const b = projected[j];
          const dx = a.sx - b.sx;
          const dy = a.sy - b.sy;
          const distSq = dx * dx + dy * dy;
          if (distSq < 15000) {
            const lineAlpha = (1 - distSq / 15000) * 0.14;
            ctx.strokeStyle = `rgba(125, 211, 252, ${lineAlpha.toFixed(3)})`;
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(a.sx, a.sy);
            ctx.lineTo(b.sx, b.sy);
            ctx.stroke();
          }
        }
        ctx.fillStyle = `rgba(${a.hue}, ${a.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(a.sx, a.sy, a.r, 0, Math.PI * 2);
        ctx.fill();
      }

      requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
  }
})();
