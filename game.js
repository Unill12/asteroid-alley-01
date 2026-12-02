// Asteroid Alley — a tiny browser game built from one prompt:
// "Fly a ship, dodge the asteroids, collect the stars. 60 seconds."
// Vanilla JS + Canvas. No dependencies, no network, no assets.
//
// Controls: Arrow keys / WASD to fly, or drag with mouse / touch.
// Space starts (and restarts) the game. R restarts after game over.
// ?demo=1 runs a seeded autopilot so the game plays itself.
(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const params = new URLSearchParams(location.search);
  const DEMO = params.get("demo") === "1";

  // Seeded RNG for demo mode so a recorded run is reproducible;
  // plain Math.random for a human player.
  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rand = DEMO ? mulberry32(20261202) : Math.random;

  const GAME_SECONDS = 60;
  const STEP = 1 / 60; // fixed logic timestep, so play is identical at any fps

  let W = 0, H = 0, dpr = 1;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", resize);
  resize();

  // ---- background starfield (two parallax layers) ----
  const bgStars = [];
  for (let i = 0; i < 130; i++) {
    bgStars.push({
      x: rand(), y: rand(),
      r: 0.6 + rand() * 1.7,
      tw: rand() * Math.PI * 2,
      sp: 0.12 + rand() * 0.35,
    });
  }

  const keys = Object.create(null);
  const pointer = { active: false, x: 0, y: 0 };

  const ship = { x: 0, y: 0, vx: 0, vy: 0, r: 22, shield: 0, tilt: 0 };
  let asteroids = [];
  let stars = [];
  let sparks = [];
  let state = "title"; // title | playing | over
  let score = 0, lives = 3, timeLeft = GAME_SECONDS;
  let spawnAst = 0, starTimer = 0, elapsed = 0, flash = 0;
  let finalScore = 0, finalStars = 0, best = 0;

  function reset() {
    ship.x = W / 2; ship.y = H * 0.78; ship.vx = 0; ship.vy = 0; ship.shield = 0;
    asteroids = []; stars = []; sparks = [];
    score = 0; lives = 3; timeLeft = GAME_SECONDS;
    spawnAst = 0; starTimer = 0; elapsed = 0; flash = 0;
    state = "playing";
  }

  function rockShape(r) {
    const pts = [];
    const n = 8 + Math.floor(rand() * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const rr = r * (0.72 + rand() * 0.5);
      pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    }
    return pts;
  }

  function spawnAsteroid() {
    const r = 18 + rand() * 30;
    asteroids.push({
      x: rand() * W, y: -60,
      r, pts: rockShape(r),
      vy: 130 + rand() * 150 + elapsed * 2.2,
      vx: (rand() - 0.5) * 70,
      rot: rand() * Math.PI * 2,
      vr: (rand() - 0.5) * 2.2,
    });
  }

  function spawnStar() {
    stars.push({
      x: 30 + rand() * (W - 60), y: -30,
      r: 13, vy: 160 + rand() * 80,
      phase: rand() * Math.PI * 2,
    });
  }

  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, sp = 60 + rand() * 220;
      sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.5 + rand() * 0.4, t: 0, color, r: 2 + rand() * 3 });
    }
  }

  function collide(ax, ay, ar, bx, by, br) {
    const dx = ax - bx, dy = ay - by;
    const d = ar + br;
    return dx * dx + dy * dy < d * d;
  }

  // ---- autopilot (demo mode): chase the nearest star, dodge close rocks ----
  function autopilot(dt) {
    let targetX = ship.x, targetY = H * 0.78;
    let bestD = Infinity;
    for (const s of stars) {
      const d = Math.abs(s.x - ship.x) + Math.abs(s.y - ship.y) * 0.4;
      if (d < bestD) { bestD = d; targetX = s.x; targetY = Math.max(H * 0.30, s.y); }
    }
    let dodge = 0;
    for (const a of asteroids) {
      const dy = a.y - ship.y;
      if (dy > -260 && dy < 40 && Math.abs(a.x - ship.x) < a.r + 70) {
        dodge = a.x < ship.x ? 1 : -1;
        break;
      }
    }
    const wantX = dodge !== 0 ? ship.x + dodge * 170 : targetX;
    const wantY = dodge !== 0 ? ship.y : targetY;
    const dx = wantX - ship.x, dy = wantY - ship.y;
    ship.vx += Math.max(-1, Math.min(1, dx / 60)) * 2600 * dt;
    ship.vy += Math.max(-1, Math.min(1, dy / 60)) * 2200 * dt;
    // ease back toward the cruise lane when nothing is near
    if (dodge === 0 && stars.length === 0) {
      ship.vx += (W / 2 - ship.x) * 1.2 * dt;
      ship.vy += ((H * 0.78) - ship.y) * 2.4 * dt;
    }
  }

  function step(dt) {
    elapsed += dt;
    if (state !== "playing") return;

    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      state = "over";
      finalScore = score; finalStars = Math.floor(score / 10);
      best = Math.max(best, score);
      return;
    }

    // steering
    if (DEMO) {
      autopilot(dt);
    } else {
      const ax = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
      const ay = (keys.ArrowDown || keys.KeyS ? 1 : 0) - (keys.ArrowUp || keys.KeyW ? 1 : 0);
      ship.vx += ax * 2600 * dt;
      ship.vy += ay * 2200 * dt;
      if (pointer.active) {
        ship.vx += (pointer.x - ship.x) * 14 * dt;
        ship.vy += (pointer.y - ship.y) * 14 * dt;
      }
    }
    ship.vx *= Math.pow(0.12, dt); // drag
    ship.vy *= Math.pow(0.12, dt);
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    ship.x = Math.max(28, Math.min(W - 28, ship.x));
    ship.y = Math.max(H * 0.25, Math.min(H - 40, ship.y));
    ship.tilt = Math.max(-0.45, Math.min(0.45, ship.vx * 0.00045));
    if (ship.shield > 0) ship.shield -= dt;

    // spawning ramps up as the minute goes on
    spawnAst -= dt;
    if (spawnAst <= 0) {
      spawnAsteroid();
      spawnAst = Math.max(0.28, 0.85 - elapsed * 0.009);
    }
    starTimer -= dt;
    if (starTimer <= 0) {
      spawnStar();
      starTimer = 0.9 + rand() * 0.7;
    }

    for (const a of asteroids) {
      a.y += a.vy * dt; a.x += a.vx * dt; a.rot += a.vr * dt;
    }
    asteroids = asteroids.filter((a) => a.y - a.r < H + 80);
    for (const s of stars) {
      s.y += s.vy * dt; s.phase += dt * 5;
    }
    stars = stars.filter((s) => s.y < H + 40);

    // pickups
    for (let i = stars.length - 1; i >= 0; i--) {
      const s = stars[i];
      if (collide(ship.x, ship.y, ship.r * 0.8, s.x, s.y, s.r + 6)) {
        stars.splice(i, 1);
        score += 10;
        burst(s.x, s.y, "#ffd34d", 14);
      }
    }

    // crashes
    if (ship.shield <= 0) {
      for (let i = asteroids.length - 1; i >= 0; i--) {
        const a = asteroids[i];
        if (collide(ship.x, ship.y, ship.r * 0.75, a.x, a.y, a.r * 0.85)) {
          asteroids.splice(i, 1);
          lives -= 1;
          flash = 0.35;
          ship.shield = 1.6;
          burst(ship.x, ship.y, "#ff5a4e", 26);
          burst(ship.x, ship.y, "#ffffff", 10);
          if (lives <= 0) {
            state = "over";
            finalScore = score; finalStars = Math.floor(score / 10);
            best = Math.max(best, score);
          }
          break;
        }
      }
    }

    for (const p of sparks) {
      p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= Math.pow(0.2, dt); p.vy *= Math.pow(0.2, dt);
    }
    sparks = sparks.filter((p) => p.t < p.life);
    if (flash > 0) flash -= dt;
  }

  // ---- drawing ----
  function drawShip() {
    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(ship.tilt);
    if (ship.shield > 0 && Math.floor(elapsed * 14) % 2 === 0) ctx.globalAlpha = 0.35;
    // engine flame
    const fl = 16 + Math.sin(elapsed * 40) * 6 + Math.abs(ship.vy) * 0.02;
    const grad = ctx.createLinearGradient(0, 14, 0, 14 + fl + 18);
    grad.addColorStop(0, "#ffd34d");
    grad.addColorStop(0.5, "#ff7a3c");
    grad.addColorStop(1, "rgba(255,90,60,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-8, 14); ctx.lineTo(0, 14 + fl + 16); ctx.lineTo(8, 14); ctx.closePath();
    ctx.fill();
    // hull
    const hull = ctx.createLinearGradient(0, -26, 0, 16);
    hull.addColorStop(0, "#eaf6ff");
    hull.addColorStop(0.55, "#9fc7e8");
    hull.addColorStop(1, "#4a7fb5");
    ctx.fillStyle = hull;
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(15, 12);
    ctx.lineTo(7, 16);
    ctx.lineTo(-7, 16);
    ctx.lineTo(-15, 12);
    ctx.closePath();
    ctx.fill();
    // cockpit
    ctx.fillStyle = "#17324d";
    ctx.beginPath();
    ctx.ellipse(0, -6, 5, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(180,230,255,.9)";
    ctx.beginPath();
    ctx.ellipse(0, -8, 3, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // wings
    ctx.fillStyle = "#ff5a7a";
    ctx.beginPath();
    ctx.moveTo(-13, 4); ctx.lineTo(-26, 18); ctx.lineTo(-13, 16); ctx.closePath();
    ctx.moveTo(13, 4); ctx.lineTo(26, 18); ctx.lineTo(13, 16); ctx.closePath();
    ctx.fill();
    ctx.restore();

    if (ship.shield > 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(120,200,255,.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ship.x, ship.y, 38, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawAsteroid(a) {
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(a.rot);
    const g = ctx.createRadialGradient(-a.r * 0.3, -a.r * 0.3, a.r * 0.2, 0, 0, a.r);
    g.addColorStop(0, "#8d7d6b");
    g.addColorStop(0.6, "#5d4f42");
    g.addColorStop(1, "#33291f");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(a.pts[0][0], a.pts[0][1]);
    for (let i = 1; i < a.pts.length; i++) ctx.lineTo(a.pts[i][0], a.pts[i][1]);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,.35)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "rgba(0,0,0,.3)";
    ctx.beginPath();
    ctx.arc(-a.r * 0.25, a.r * 0.1, a.r * 0.18, 0, Math.PI * 2);
    ctx.arc(a.r * 0.3, -a.r * 0.25, a.r * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawStar(s) {
    const pulse = 0.75 + Math.sin(s.phase) * 0.25;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.scale(pulse, pulse);
    ctx.shadowColor = "#ffd34d";
    ctx.shadowBlur = 18;
    ctx.fillStyle = "#ffd34d";
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.quadraticCurveTo(3, -3, 16, 0);
    ctx.quadraticCurveTo(3, 3, 0, 16);
    ctx.quadraticCurveTo(-3, 3, -16, 0);
    ctx.quadraticCurveTo(-3, -3, 0, -16);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#fff3c4";
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = "rgba(8,8,28,.82)";
    ctx.strokeStyle = "rgba(140,180,255,.35)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 22);
    ctx.fill();
    ctx.stroke();
  }

  function draw() {
    // space
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#070313");
    bg.addColorStop(0.55, "#0d0630");
    bg.addColorStop(1, "#160a2e");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // nebula blobs
    ctx.save();
    ctx.globalAlpha = 0.5;
    const neb = (x, y, r, c) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, c);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    neb(W * 0.8, H * 0.2, 320, "rgba(196,28,131,.20)");
    neb(W * 0.15, H * 0.55, 380, "rgba(60,120,255,.14)");
    neb(W * 0.6, H * 0.85, 300, "rgba(120,60,220,.14)");
    ctx.restore();

    // starfield
    for (const s of bgStars) {
      const y = ((s.y * H + elapsed * 30 * s.sp) % H);
      ctx.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(s.tw + elapsed));
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(s.x * W, y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (state === "title") {
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.font = `800 ${Math.min(84, W * 0.11)}px system-ui, sans-serif`;
      ctx.fillText("ASTEROID", W / 2, H * 0.30);
      ctx.fillStyle = "#ffd34d";
      ctx.fillText("ALLEY", W / 2, H * 0.30 + Math.min(84, W * 0.11) + 8);
      ctx.fillStyle = "rgba(255,255,255,.85)";
      ctx.font = "400 24px system-ui, sans-serif";
      ctx.fillText("Fly the ship. Dodge the rocks. Grab the stars.", W / 2, H * 0.47);
      ctx.fillStyle = "#9fc7e8";
      ctx.font = "600 26px system-ui, sans-serif";
      ctx.fillText("60 seconds · 3 lives · 10 points a star", W / 2, H * 0.52);
      const blink = 0.55 + 0.45 * Math.sin(elapsed * 4);
      ctx.globalAlpha = blink;
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 30px system-ui, sans-serif";
      ctx.fillText(DEMO ? "▶  AUTOPILOT ENGAGED" : "▶  PRESS SPACE TO FLY", W / 2, H * 0.62);
      ctx.globalAlpha = 1;
      ctx.fillStyle = "rgba(255,255,255,.5)";
      ctx.font = "400 20px system-ui, sans-serif";
      ctx.fillText("Arrows / WASD / drag", W / 2, H * 0.67);
      return;
    }

    for (const s of stars) drawStar(s);
    for (const a of asteroids) drawAsteroid(a);
    drawShip();

    for (const p of sparks) {
      ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // HUD
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 44px system-ui, sans-serif";
    ctx.fillText("★ " + score, 26, 62);
    ctx.textAlign = "center";
    const t = Math.ceil(timeLeft);
    ctx.fillStyle = t <= 10 ? "#ff5a4e" : "#ffffff";
    ctx.font = "800 44px system-ui, sans-serif";
    ctx.fillText("⏱ " + t + "s", W / 2, 62);
    ctx.textAlign = "right";
    ctx.fillStyle = "#ff8fa3";
    ctx.font = "800 40px system-ui, sans-serif";
    ctx.fillText("♥".repeat(Math.max(0, lives)) + "♡".repeat(Math.max(0, 3 - lives)), W - 26, 60);
    // time bar
    ctx.fillStyle = "rgba(255,255,255,.18)";
    ctx.fillRect(26, 78, W - 52, 6);
    ctx.fillStyle = t <= 10 ? "#ff5a4e" : "#ffd34d";
    ctx.fillRect(26, 78, (W - 52) * (timeLeft / GAME_SECONDS), 6);

    if (flash > 0) {
      ctx.fillStyle = `rgba(255,60,50,${flash * 0.7})`;
      ctx.fillRect(0, 0, W, H);
    }

    if (state === "over") {
      ctx.fillStyle = "rgba(4,2,16,.72)";
      ctx.fillRect(0, 0, W, H);
      const pw = Math.min(W - 80, 620), ph = 430;
      panel(W / 2 - pw / 2, H / 2 - ph / 2, pw, ph);
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffd34d";
      ctx.font = "800 54px system-ui, sans-serif";
      ctx.fillText(timeLeft <= 0 ? "TIME UP!" : "SHIP DOWN!", W / 2, H / 2 - 120);
      ctx.fillStyle = "#ffffff";
      ctx.font = "400 30px system-ui, sans-serif";
      ctx.fillText("You grabbed " + Math.floor(score / 10) + " stars", W / 2, H / 2 - 52);
      ctx.font = "800 96px system-ui, sans-serif";
      ctx.fillText(String(score), W / 2, H / 2 + 52);
      ctx.fillStyle = "rgba(255,255,255,.75)";
      ctx.font = "400 26px system-ui, sans-serif";
      ctx.fillText("points" + (best > score ? "  ·  best " + best : "  ·  new best!"), W / 2, H / 2 + 96);
      const blink = 0.55 + 0.45 * Math.sin(elapsed * 4);
      ctx.globalAlpha = blink;
      ctx.fillStyle = "#9fc7e8";
      ctx.font = "700 28px system-ui, sans-serif";
      ctx.fillText("Press R to fly again", W / 2, H / 2 + 160);
      ctx.globalAlpha = 1;
    }
  }

  // ---- input ----
  window.addEventListener("keydown", (e) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (e.code === "Space" && state !== "playing") reset();
    if (e.code === "KeyR" && state === "over") reset();
  });
  window.addEventListener("keyup", (e) => { keys[e.code] = false; });
  function point(e) {
    const r = canvas.getBoundingClientRect();
    pointer.x = e.clientX - r.left;
    pointer.y = e.clientY - r.top;
  }
  canvas.addEventListener("pointerdown", (e) => { pointer.active = true; point(e); if (state !== "playing") reset(); });
  window.addEventListener("pointermove", point);
  window.addEventListener("pointerup", () => { pointer.active = false; });

  // ---- main loop: fixed timestep, decoupled from frame rate ----
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;
    acc += dt;
    while (acc >= STEP) {
      step(STEP);
      acc -= STEP;
    }
    draw();
    requestAnimationFrame(frame);
  }

  if (DEMO) reset(); // autopilot starts at once in demo mode
  // Deterministic snapshot hook (?snap=1): no rAF loop; the caller steps
  // the fixed-timestep simulation and draws, so every frame is reproducible.
  let rafId = 0;
  window.__aaSnap = (steps) => { for (let i = 0; i < steps; i++) step(STEP); draw(); };
  window.__aaState = () => ({ state, score, lives, timeLeft: Math.ceil(timeLeft), asteroids: asteroids.length, stars: stars.length, shipX: Math.round(ship.x), shipY: Math.round(ship.y) });
  if (params.get("snap") === "1") {
    draw();
  } else {
    rafId = requestAnimationFrame(frame);
  }
})();
