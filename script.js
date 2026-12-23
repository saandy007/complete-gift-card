(() => {
  'use strict';

  const canvas = document.getElementById('scene');
  const ctx = canvas.getContext('2d');
  const hudStats = document.getElementById('hudStats');
  const greeting = document.getElementById('greeting');
  const startOverlay = document.getElementById('startOverlay');
  const startBtn = document.getElementById('startBtn');
  const replayBtn = document.getElementById('replayBtn');
  const snowBtn = document.getElementById('snowBtn');
  const bgMusic = document.getElementById('bgMusic');

  const TAU = Math.PI * 2;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const sm = (x) => {
    const t = clamp(x);
    return t * t * (3 - 2 * t);
  };
  const smooth = (e0, e1, x) => sm((x - e0) / (e1 - e0));

  // Deterministic PRNG
  let seedState = 82361;
  function random() {
    seedState = (1664525 * seedState + 1013904223) >>> 0;
    return seedState / 4294967296;
  }
  const between = (a, b) => a + random() * (b - a);
  const pick = (arr) => arr[Math.floor(random() * arr.length)];
  const gauss = () => random() + random() + random() - 1.5;
  const rgba = (r, g, b, a) => `rgba(${r},${g},${b},${Math.max(0, a)})`;

  function surface(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(w);
    c.height = Math.ceil(h);
    return c;
  }

  function wash(c, x, y, r, stops, rx = 1, ry = 1) {
    c.save();
    c.translate(x, y);
    c.scale(rx, ry);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    for (const [k, col] of stops) g.addColorStop(k, col);
    c.fillStyle = g;
    c.fillRect(-r, -r, 2 * r, 2 * r);
    c.restore();
  }

  function drawPath(c, pts, col, width = 1, close = false) {
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    if (close) c.closePath();
    if (col) {
      c.strokeStyle = col;
      c.lineWidth = width;
      c.stroke();
    }
  }

  function flare(c, x, y, r, col) {
    c.save();
    c.translate(x, y);
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(0, -r);
    c.quadraticCurveTo(r * 0.06, -r * 0.08, r * 0.72, 0);
    c.quadraticCurveTo(r * 0.07, r * 0.06, 0, r);
    c.quadraticCurveTo(-r * 0.05, r * 0.08, -r * 0.72, 0);
    c.quadraticCurveTo(-r * 0.06, -r * 0.07, 0, -r);
    c.fill();
    c.restore();
  }

  // --- Logical Scene Coordinates ---
  const W = 480;
  const H = 640;
  let dpr = 1;
  let viewScale = 1;
  let offsetX = 0;
  let offsetY = 0;

  function resize() {
    const cw = canvas.clientWidth || window.innerWidth;
    const ch = canvas.clientHeight || window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    viewScale = Math.min(cw / W, ch / H);
    offsetX = (cw - W * viewScale) / 2;
    offsetY = (ch - H * viewScale) / 2;
  }
  window.addEventListener('resize', resize);
  resize();

  // --- Procedural 3D Green & Red Tree ---
  const TREE_X = 335;
  const CROWN_Y = 122;
  const FOOT_Y = 472;
  const branches = [];
  const baubles = [];
  const glints = [];

  const greenNeedles = ['#226b3f', '#2d8a50', '#3ca360', '#58c77b', '#8ef0a8', '#194f2f', '#429e5e'];
  const redAccents = ['#ff4d5a', '#ff7582', '#d92638'];

  for (let tier = 0; tier < 24; tier++) {
    const u = (tier + 0.35) / 24;
    const half = 6 + 112 * u ** 0.94;
    const y = CROWN_Y + u * (FOOT_Y - CROWN_Y - 14);
    const n = 11 + Math.floor(u * 7);

    for (let j = 0; j < n; j++) {
      const a = (j / n) * TAU + tier * 2.399 + between(-0.1, 0.1);
      const radius = half * between(0.72, 1.08);
      const z = Math.sin(a) * radius;
      const x = Math.cos(a) * radius;
      const arm = { z, x, y, radius, drop: between(8, 20) + u * 12, shade: Math.sin(a) * 0.5 + 0.5, pts: [] };
      const num = Math.ceil(11 + radius * 0.38);

      for (let k = 0; k < num; k++) {
        const f = between(0.08, 1);
        const len = between(2.5, 7.2) * (1.2 - 0.42 * f) * (1 + 0.25 * u);
        const s = random() < 0.5 ? -1 : 1;
        const px = x * f + gauss() * 2.4;
        const py = y + arm.drop * f ** 0.83 - 8 * f ** 3 + z * f * 0.14 + gauss() * 2.2;
        const dx = Math.cos(a) * len * (0.2 + random() * 0.6) + s * len * 0.45;
        const dy = -len * between(0.45, 1.1);
        const isBerry = random() < 0.045;
        arm.pts.push({
          f, px, py, dx, dy,
          h: random(),
          w: between(0.35, 0.95),
          col: isBerry ? pick(redAccents) : pick(greenNeedles),
          isBerry
        });
        if (random() < 0.012) {
          glints.push({
            arm, f, x: px, y: py,
            r: between(0.8, 2.4),
            phase: between(0, TAU),
            spd: between(1.2, 2.8),
            col: random() < 0.5 ? '#ffeaa8' : '#ffb8c0'
          });
        }
      }
      branches.push(arm);
    }
  }
  branches.sort((a, b) => a.z - b.z);

  // Depth-sorted glowing baubles
  for (let j = 0; j < 66; j++) {
    const u = Math.sqrt(between(0.01, 0.97));
    const a = between(-0.2, Math.PI + 0.2);
    const rad = (6 + 108 * u) * between(0.75, 1.02);
    const z = Math.sin(a) * rad;
    baubles.push({
      x: Math.cos(a) * rad,
      y: CROWN_Y + u * (FOOT_Y - CROWN_Y - 18) + z * 0.14,
      r: between(2.4, 4.8) * (0.72 + 0.55 * u),
      tone: pick(['red', 'red', 'gold', 'gold', 'emerald', 'red', 'warm']),
      z,
      appear: 3.1 + between(0, 1.8),
      phase: between(0, TAU)
    });
  }
  baubles.sort((a, b) => a.z - b.z);

  const metal = {
    red: ['#ffd6dc', '#ff4757', '#a81224', '#4d0811'],
    gold: ['#fff9cb', '#f7cf72', '#b07b28', '#5c3c0e'],
    emerald: ['#d8ffea', '#38d97c', '#148244', '#083b1e'],
    warm: ['#ffffff', '#ffe9a8', '#d9a441', '#6b4d16']
  };

  function drawBauble(c, b, t) {
    const { x, y, r } = b;
    const p = metal[b.tone];
    const glow = 0.55 + 0.45 * Math.sin(t * 2.8 + b.phase);
    wash(c, x, y, r * 3.8, [[0, rgba(b.tone === 'red' ? 255 : 255, b.tone === 'red' ? 75 : 215, b.tone === 'red' ? 85 : 115, 0.34 * glow)], [1, 'rgba(0,0,0,0)']]);

    drawPath(c, [[x, y - r * 1.9], [x, y - r]], '#c8d6c8', 0.55);
    c.fillStyle = '#d4b46c';
    c.fillRect(x - r * 0.25, y - r - 1.1, r * 0.5, 1.4);

    const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, 0.1, x + r * 0.1, y + r * 0.1, r * 1.15);
    g.addColorStop(0, p[0]);
    g.addColorStop(0.28, p[1]);
    g.addColorStop(0.76, p[2]);
    g.addColorStop(1, p[3]);
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.85)';
    c.beginPath();
    c.ellipse(x - r * 0.3, y - r * 0.42, r * 0.22, r * 0.12, -0.5, 0, TAU);
    c.fill();
  }

  // Dual Spiraling Red & Gold/Green Ribbons
  const wire = [];
  for (const strand of [0, 1]) {
    const pts = [];
    for (let i = 0; i <= 540; i++) {
      const u = i / 540;
      const a = u * TAU * (strand ? 4.4 : 3.9) + (strand ? 1.7 : -0.5);
      const r = (4 + 122 * u ** 0.92) * (strand ? 1.03 : 1);
      const z = r * Math.sin(a);
      pts.push({ x: Math.cos(a) * r, y: CROWN_Y - 4 + u * (FOOT_Y - CROWN_Y - 6) + z * 0.13, front: z >= 0, u });
    }
    wire.push(pts);
  }

  function drawRibbon(c, strand, front, progress) {
    const pts = wire[strand];
    let chain = [];
    const flush = () => {
      if (chain.length > 1) {
        const coords = chain.map((p) => [p.x, p.y]);
        const isRed = strand === 0;
        const op = front ? 1 : 0.32;
        const layers = isRed
          ? [[10, 'rgba(255,55,75,0.08)'], [5.5, 'rgba(255,75,90,0.22)'], [2.4, 'rgba(255,130,130,0.75)'], [1.0, '#fff0f2']]
          : [[9, 'rgba(255,215,90,0.08)'], [5, 'rgba(115,245,155,0.18)'], [2.1, 'rgba(255,232,140,0.78)'], [0.9, '#fffbe6']];
        for (const [w, col] of layers) {
          c.globalAlpha = op;
          drawPath(c, coords, col, w);
        }
        c.globalAlpha = 1;
        for (let j = 3; j < chain.length; j += 8) {
          const p = chain[j];
          c.fillStyle = isRed ? '#ffe4e8' : '#fff8d4';
          c.fillRect(p.x - 0.6, p.y - 0.6, 1.3, 1.3);
        }
      }
      chain = [];
    };
    for (const p of pts) {
      if (p.u < 1 - progress || p.front !== front) {
        if (chain.length) flush();
      } else {
        chain.push(p);
      }
    }
    if (chain.length) flush();
  }

  // Offscreen Plate for Smooth Growing Branches
  const plate = surface(600, 1080);
  const pc = plate.getContext('2d');
  pc.scale(2, 2);
  pc.translate(150, 0);
  pc.lineCap = 'round';

  const strokes = [];
  const onBranch = (b, f) => [b.x * f, b.y + b.drop * f ** 0.83 - 8 * f ** 3 + b.z * f * 0.14];

  for (const b of branches) {
    const height = (FOOT_Y - b.y) / (FOOT_Y - CROWN_Y);
    b.birth = 0.55 + height * 1.45 + between(0, 1.55);
    b.duration = between(0.65, 1.25);
    const spine = rgba(68, 125, 82, 0.3 + 0.3 * b.shade);
    let prev = onBranch(b, 0);
    for (let i = 1; i <= 16; i++) {
      const f = i / 16;
      const next = onBranch(b, f);
      strokes.push({ time: b.birth + b.duration * f, kind: 'line', p: [prev[0], prev[1], next[0], next[1], spine, 0.7, 0.7] });
      prev = next;
    }
    for (const n of b.pts) {
      const reach = b.birth + b.duration * n.f;
      const bud = reach + 0.06 + n.h * 0.15;
      const mx = n.px + n.dx * 0.48;
      const my = n.py + n.dy * 0.48;
      const tx = n.px + n.dx;
      const ty = n.py + n.dy;
      const alpha = (0.35 + 0.58 * b.shade) * (0.58 + 0.42 * n.h);
      if (n.isBerry) {
        strokes.push({ time: bud + 0.2, kind: 'dot', p: [tx, ty, 1.65, n.col, 0.95] });
      } else {
        strokes.push({ time: bud, kind: 'line', p: [n.px, n.py, mx, my, n.col, n.w, alpha] });
        strokes.push({ time: bud + 0.1, kind: 'line', p: [mx, my, tx, ty, n.col, n.w, alpha] });
        if (n.h > 0.42) strokes.push({ time: bud + 0.22, kind: 'dot', p: [tx, ty, n.w * (b.z > 0 ? 1.1 : 0.72), n.col, alpha] });
        if (b.z > 0 && n.h > 0.95) strokes.push({ time: bud + 0.4, kind: 'star', p: [tx, ty, 1.8 + n.w * 1.8, '#e8ffe6', 0.65] });
      }
    }
  }
  strokes.sort((a, b) => a.time - b.time);

  let cursor = 0;
  let paintTime = -1;
  function growTree(t) {
    if (t < paintTime) {
      pc.clearRect(-150, 0, 300, 540);
      cursor = 0;
    }
    while (cursor < strokes.length && strokes[cursor].time <= t) {
      const { kind, p } = strokes[cursor++];
      if (kind === 'line') {
        pc.globalAlpha = p[6];
        pc.strokeStyle = p[4];
        pc.lineWidth = p[5];
        pc.beginPath();
        pc.moveTo(p[0], p[1]);
        pc.lineTo(p[2], p[3]);
        pc.stroke();
      } else if (kind === 'dot') {
        pc.globalAlpha = p[4];
        pc.fillStyle = p[3];
        pc.beginPath();
        pc.arc(p[0], p[1], p[2], 0, TAU);
        pc.fill();
      } else {
        pc.globalAlpha = p[4];
        flare(pc, p[0], p[1], p[2], p[3]);
      }
    }
    pc.globalAlpha = 1;
    paintTime = t;
  }

  // --- Window, Skyline, Gifts & Snow Data ---
  const buildings = [];
  for (let i = 0; i < 8; i++) {
    const bx = 24 + i * 24;
    const bw = 18 + between(0, 14);
    const bh = 85 + between(0, 155);
    const wins = [];
    for (let wy = 0; wy < bh - 12; wy += 12) {
      for (let wx = 4; wx < bw - 5; wx += 7) {
        if (random() > 0.42) wins.push({ x: bx + wx, y: 382 - bh + wy });
      }
    }
    buildings.push({ x: bx, y: 382 - bh, w: bw, h: bh, wins });
  }

  const snowflakes = Array.from({ length: 180 }, () => ({
    x: random(),
    y: random(),
    d: random(),
    p: between(0, TAU)
  }));

  const gifts = [
    { x: 248, y: 472, w: 50, h: 42, bg: '#2b0d10', box: '#e84354', boxDark: '#9e1c2b', ribbon: '#ffe07d' },
    { x: 308, y: 462, w: 58, h: 52, bg: '#0c2416', box: '#38c76d', boxDark: '#17753b', ribbon: '#ff6b6b' },
    { x: 376, y: 476, w: 48, h: 38, bg: '#2b2009', box: '#f5c251', boxDark: '#ad7a14', ribbon: '#fff6d1' }
  ];

  // --- Lively Cat State ---
  const CAT_SCALE = 0.38;
  const CAT_BASE_X = 76;
  const CAT_BASE_Y = 324;
  let catX = CAT_BASE_X;
  let catTargetX = CAT_BASE_X;
  let catVx = 0;
  let catHopVel = 0;
  let catHopY = 0;
  let lastDodgeAt = 0;
  let dodgeMeowUntil = 0;
  let walkToGiftStarted = false;
  let arrivedAtGift = false;
  let pointerX = 240;
  let pointerY = 320;
  let giftOpened = false;
  let giftSparkleUntil = 0;
  let heavySnow = false;

  const GLYPHS = ' .,:;i1tfLCG08@#';
  const catOutline = [
    [130, 495], [122, 420], [134, 355], [116, 300], [112, 232],
    [122, 168], [156, 198], [190, 192], [224, 192], [256, 168],
    [268, 232], [262, 300], [244, 355], [256, 420], [248, 495],
    [290, 488], [308, 460], [300, 415], [276, 398]
  ];

  // --- Web Audio Chime & Meow ---
  function playChime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ac = new AC();
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const t = ac.currentTime + i * 0.14;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.05, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(t);
        osc.stop(t + 0.85);
      });
    } catch (_) {}
  }

  function playMeow() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ac = new AC();
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'triangle';
      const now = ac.currentTime;
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(790, now + 0.11);
      osc.frequency.exponentialRampToValueAtTime(460, now + 0.38);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.04, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.45);
    } catch (_) {}
  }

  // --- Interactivity ---
  function getLogicalCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - offsetX) / viewScale,
      y: (clientY - rect.top - offsetY) / viewScale
    };
  }

  function dodgeCat(px, py) {
    const now = performance.now();
    if (now - lastDodgeAt < 220) return;
    const cx = catX + 190 * CAT_SCALE;
    const cy = CAT_BASE_Y + catHopY + 340 * CAT_SCALE;
    if (Math.hypot(px - cx, py - cy) < 76) {
      lastDodgeAt = now;
      dodgeMeowUntil = now + 900;
      playMeow();
      const pushDir = px >= cx ? -1 : 1;
      let nextX = catX + pushDir * (100 + Math.random() * 55);
      if (nextX < -10) nextX = catX + 115;
      if (nextX > 160) nextX = catX - 115;
      catTargetX = Math.max(-10, Math.min(160, nextX));
      catHopVel = -8.0;
    }
  }

  function checkGiftClick(px, py) {
    if (px >= 240 && px <= 432 && py >= 455 && py <= 525) {
      giftOpened = true;
      giftSparkleUntil = performance.now() + 2000;
      catHopVel = -6.5;
      playChime();
      setTimeout(() => {
       if (window.triggerGiftOpening) {
  window.triggerGiftOpening('gift.html');
} else {
  window.location.href = 'gift.html';
}
      }, 650);
    }
  }

  canvas.addEventListener('mousemove', (e) => {
    const pt = getLogicalCoords(e.clientX, e.clientY);
    pointerX = pt.x;
    pointerY = pt.y;
    dodgeCat(pt.x, pt.y);
  });

  canvas.addEventListener('click', (e) => {
    const pt = getLogicalCoords(e.clientX, e.clientY);
    checkGiftClick(pt.x, pt.y);
  });

  canvas.addEventListener('touchstart', (e) => {
    if (e.touches.length > 0) {
      const pt = getLogicalCoords(e.touches[0].clientX, e.touches[0].clientY);
      pointerX = pt.x;
      pointerY = pt.y;
      dodgeCat(pt.x, pt.y);
      checkGiftClick(pt.x, pt.y);
    }
  }, { passive: true });

  canvas.addEventListener('touchmove', (e) => {
    if (e.touches.length > 0) {
      const pt = getLogicalCoords(e.touches[0].clientX, e.touches[0].clientY);
      pointerX = pt.x;
      pointerY = pt.y;
      dodgeCat(pt.x, pt.y);
    }
  }, { passive: true });

  // --- Drawing Functions ---
  function drawBackground() {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#02060f');
    sky.addColorStop(0.5, '#071224');
    sky.addColorStop(1, '#091829');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    wash(ctx, 270, 515, 250, [
      [0, 'rgba(130, 175, 200, 0.25)'],
      [0.5, 'rgba(70, 110, 140, 0.1)'],
      [1, 'rgba(0,0,0,0)']
    ], 1.25, 0.26);
  }

  function drawWindowCity(t, alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;

    ctx.fillStyle = 'rgba(10, 18, 34, 0.65)';
    ctx.fillRect(20, 92, 200, 290);
    ctx.strokeStyle = 'rgba(180, 200, 225, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 92, 200, 290);

    ctx.strokeStyle = 'rgba(160, 185, 215, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(120, 92);
    ctx.lineTo(120, 382);
    ctx.moveTo(20, 236);
    ctx.lineTo(220, 236);
    ctx.stroke();

    const mx = 172;
    const my = 142;
    const mr = 23;
    wash(ctx, mx, my, 82, [[0, 'rgba(255,245,200,0.34)'], [0.45, 'rgba(255,235,175,0.14)'], [1, 'rgba(0,0,0,0)']]);
    const mg = ctx.createRadialGradient(mx - 6, my - 6, 2, mx, my, mr);
    mg.addColorStop(0, '#ffffff');
    mg.addColorStop(0.6, '#fff5d0');
    mg.addColorStop(1, '#e0c98e');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, TAU);
    ctx.fill();

    buildings.forEach((b) => {
      ctx.fillStyle = 'rgba(12, 18, 28, 0.92)';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = 'rgba(255, 218, 128, 0.58)';
      b.wins.forEach((w) => ctx.fillRect(w.x, w.y, 4, 6));
    });

    ctx.restore();
  }

  function drawStar(x, y, t, alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    const pulse = 0.9 + 0.1 * Math.sin(t * 3.5);
    wash(ctx, x, y, 54 * pulse, [
      [0, 'rgba(255, 250, 220, 0.95)'],
      [0.2, 'rgba(255, 222, 130, 0.65)'],
      [0.55, 'rgba(255, 190, 90, 0.2)'],
      [1, 'rgba(0,0,0,0)']
    ]);
    flare(ctx, x, y, 16 * pulse, '#fffbe6');
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    flare(ctx, 0, 0, 10 * pulse, '#ffe8a3');
    ctx.restore();
    ctx.restore();
  }

  function drawGiftBoxes(t, alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    const extraGlow = performance.now() < giftSparkleUntil ? 0.4 : 0;

    gifts.forEach((g, idx) => {
      const cx = g.x + g.w / 2;
      const cy = g.y + g.h / 2;
      const wiggle = arrivedAtGift ? Math.sin(t * 5.5 + idx) * 1.2 : 0;

      ctx.save();
      ctx.translate(0, wiggle);
      wash(ctx, cx, cy, 42 + extraGlow * 35, [[0, g.box], [1, 'rgba(0,0,0,0)']]);

      ctx.fillStyle = g.bg;
      ctx.fillRect(g.x, g.y, g.w, g.h);

      const bgGrad = ctx.createLinearGradient(g.x, g.y, g.x + g.w, g.y + g.h);
      bgGrad.addColorStop(0, g.box);
      bgGrad.addColorStop(1, g.boxDark);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(g.x, g.y, g.w, g.h);

      ctx.strokeStyle = 'rgba(255,255,255,0.2)';
      ctx.lineWidth = 1;
      ctx.strokeRect(g.x, g.y, g.w, g.h);

      ctx.fillStyle = g.ribbon;
      ctx.fillRect(cx - 4, g.y, 8, g.h);
      ctx.fillRect(g.x, cy - 3.5, g.w, 7);

      ctx.strokeStyle = g.ribbon;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(cx - 6, g.y - 4, 6, 4, -0.3, 0, TAU);
      ctx.ellipse(cx + 6, g.y - 4, 6, 4, 0.3, 0, TAU);
      ctx.stroke();

      ctx.restore();
    });

    ctx.restore();
  }

  function drawCat(t, alpha) {
    if (alpha <= 0.01) return;

    if (t > 9.5 && !walkToGiftStarted) {
      walkToGiftStarted = true;
      catTargetX = 152;
    }

    const prevX = catX;
    const speed = walkToGiftStarted && !arrivedAtGift ? 0.045 : 0.14;
    catX += (catTargetX - catX) * speed;
    catVx = catX - prevX;

    if (walkToGiftStarted && !arrivedAtGift && Math.abs(catX - catTargetX) < 3) {
      arrivedAtGift = true;
      catHopVel = -6.0;
      playMeow();
    }

    if (catHopY < 0 || catHopVel !== 0) {
      catHopY += catHopVel;
      catHopVel += 0.42;
      if (catHopY >= 0) {
        catHopY = 0;
        catHopVel = 0;
      }
    }

    const tilt = clamp(catVx * 0.035, -0.22, 0.22);
    const breath = 1 + Math.sin(t * 4.2) * 0.025;
    const stretchY = catHopY < -2 ? 1.06 : breath;
    const stretchX = catHopY < -2 ? 0.95 : 1 / breath;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(catX + 190 * CAT_SCALE, CAT_BASE_Y + catHopY + 500 * CAT_SCALE);
    ctx.rotate(tilt);
    ctx.scale(CAT_SCALE * stretchX, CAT_SCALE * stretchY);
    ctx.translate(-190, -500);

    // ASCII outline
    ctx.save();
    ctx.font = '14px monospace';
    ctx.fillStyle = 'rgba(210,210,210,0.35)';
    for (let i = 0; i < catOutline.length - 1; i++) {
      const [x1, y1] = catOutline[i];
      const [x2, y2] = catOutline[i + 1];
      const steps = 6;
      for (let s = 0; s <= steps; s++) {
        ctx.fillText(
          GLYPHS[(i + s) % 8 + 4],
          x1 + ((x2 - x1) * s) / steps,
          y1 + ((y2 - y1) * s) / steps
        );
      }
    }
    ctx.restore();

    const walkBob = Math.abs(catVx) > 0.25 ? Math.sin(t * 18) * 5 : Math.sin(t * 3.1) * 3;
    ctx.translate(0, walkBob);

    // ASCII fur body & head
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    for (let y = 185; y < 502; y += 8.5) {
      let halfW = 0;
      if (y < 325) {
        const dy = (y - 255) / 70;
        halfW = Math.sqrt(Math.max(0, 1 - dy * dy)) * 78;
      } else {
        const p = (y - 325) / 177;
        halfW = 52 + p * 36;
      }
      if (halfW <= 4) continue;
      const chars = Math.floor((halfW * 2) / 6.2);
      for (let i = 0; i < chars; i++) {
        const nx = (i / (chars - 1)) * 2 - 1;
        const stripe = Math.sin(y * 0.14 + Math.abs(nx) * 2.5) > 0.35 ? -0.35 : 0;
        const lum = clamp(1 - Math.abs(nx) * 0.55 + stripe, 0.15, 1);
        ctx.fillStyle = `rgb(${Math.floor(lum * 235)},${Math.floor(lum * 235)},${Math.floor(lum * 235)})`;
        ctx.fillText(GLYPHS[Math.floor(lum * (GLYPHS.length - 1))], 190 + nx * halfW, y);
      }
    }

    // ASCII Ears
    for (let side of [-1, 1]) {
      const ex = 190 + side * 48;
      for (let r = 0; r < 52; r += 7.5) {
        const w = (1 - r / 52) * 34;
        for (let dx = -w / 2; dx <= w / 2; dx += 6.2) {
          const isInner = Math.abs(dx) < w * 0.32 && r > 8 && r < 40;
          ctx.fillStyle = isInner ? '#f2a2b3' : '#e0e0e0';
          ctx.fillText(isInner ? '@' : '#', ex + dx, 200 - r);
        }
      }
    }

    // Wagging ASCII tail
    const wag = Math.sin(t * (Math.abs(catVx) > 0.25 ? 12 : 4.2)) * 26;
    ctx.strokeStyle = 'rgba(235, 235, 235, 0.9)';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(252, 478);
    ctx.quadraticCurveTo(324 + wag, 462, 304 + wag * 1.1, 396);
    ctx.stroke();

    // Eyes following pointer or gifts
    const blinking = Math.sin(t * 1.65) > 0.96;
    const tx = arrivedAtGift && Math.abs(catVx) < 0.35 ? 310 : pointerX;
    const ty = arrivedAtGift && Math.abs(catVx) < 0.35 ? 480 : pointerY;
    const lx = clamp((tx - (catX + 190 * CAT_SCALE)) / 140, -1, 1) * 4.5;
    const ly = clamp((ty - (CAT_BASE_Y + 250 * CAT_SCALE)) / 140, -1, 1) * 3.5;

    if (!blinking) {
      ctx.fillStyle = '#5ee88d';
      ctx.beginPath();
      ctx.ellipse(158, 250, 15, 18, 0, 0, TAU);
      ctx.ellipse(222, 250, 15, 18, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.ellipse(158 + lx, 250 + ly, 9, 12, 0, 0, TAU);
      ctx.ellipse(222 + lx, 250 + ly, 9, 12, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(153 + lx * 0.6, 243 + ly * 0.6, 4.5, 0, TAU);
      ctx.arc(217 + lx * 0.6, 243 + ly * 0.6, 4.5, 0, TAU);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(158, 254, 13, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(222, 254, 13, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }

    // Nose
    ctx.fillStyle = '#f28b9c';
    ctx.beginPath();
    ctx.arc(190, 272, 5, 0, TAU);
    ctx.fill();

    // Red bow tie
    ctx.fillStyle = '#ff3b4a';
    ctx.beginPath();
    ctx.moveTo(190, 328); ctx.lineTo(154, 314); ctx.lineTo(154, 342); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(190, 328); ctx.lineTo(226, 314); ctx.lineTo(226, 342); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff949d';
    ctx.beginPath();
    ctx.arc(190, 328, 6, 0, TAU);
    ctx.fill();

    ctx.restore();
  }

  function drawSpeechBubble(t) {
    const showDodgeMeow = performance.now() < dodgeMeowUntil;
    if (!arrivedAtGift && showDodgeMeow) {
      const mx = catX + 190 * CAT_SCALE;
      const my = CAT_BASE_Y + catHopY + 115 * CAT_SCALE;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff9bb3';
      ctx.font = 'bold 13px monospace';
      ctx.fillText('m e o w !', mx, my);
      ctx.restore();
      return;
    }

    if (!arrivedAtGift) return;
    const bx = catX + 185 * CAT_SCALE;
    const by = CAT_BASE_Y + catHopY + 68 * CAT_SCALE + Math.sin(t * 3.5) * 2.5;
    const text = giftOpened ? 'Merry Christmas! ❤️' : 'Open your gift! 🎁';
    const bw = giftOpened ? 148 : 138;
    const bh = 28;

    ctx.save();
    ctx.fillStyle = 'rgba(14, 22, 36, 0.92)';
    ctx.strokeStyle = '#ffe8a3';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(bx - bw / 2, by - bh / 2, bw, bh, 8);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff5d4';
    ctx.font = 'bold 11.5px "Courier New", monospace';
    ctx.fillText(text, bx, by + 4);
    ctx.restore();
  }

  function drawSnow(t) {
    const count = heavySnow ? 180 : 75;
    for (let i = 0; i < count; i++) {
      const s = snowflakes[i];
      const f = (s.y + t * (0.018 + s.d * 0.04)) % 1;
      const x = s.x * W + Math.sin(t * 0.4 + s.p + f * 3) * 8;
      const y = f * H;
      const r = 0.5 + s.d ** 2.6 * 2.6;
      ctx.globalAlpha = (0.22 + s.d * 0.48) * clamp(f * 14) * clamp((1 - f) * 14);
      if (s.d > 0.9) {
        wash(ctx, x, y, r * 2.4, [[0, 'rgba(235,244,255,0.6)'], [1, 'rgba(200,220,255,0)']]);
      } else {
        ctx.fillStyle = '#e6f0ff';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  // --- Main Render Loop ---
  let startTime = null;
  let rafId = null;

  function render(now) {
    if (!startTime) startTime = now;
    const t = (now - startTime) / 1000;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#040914';
    ctx.fillRect(0, 0, canvas.width / dpr, canvas.height / dpr);

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(viewScale, viewScale);

    drawBackground();
    drawWindowCity(t, smooth(0.4, 1.8, t));

    const ribbonProg = [sm((t - 4.4) / 2.6), sm((t - 4.85) / 2.6)];
    ctx.save();
    ctx.translate(TREE_X, 0);
    for (let i = 0; i < 2; i++) if (ribbonProg[i] > 0) drawRibbon(ctx, i, false, ribbonProg[i]);

    growTree(t);
    ctx.drawImage(plate, -150, 0, 300, 540);

    for (const b of baubles) {
      const op = sm((t - b.appear) / 0.7);
      if (op > 0) {
        ctx.globalAlpha = op;
        drawBauble(ctx, b, t);
      }
    }
    ctx.globalAlpha = 1;

    for (const gl of glints) {
      if (t < gl.arm.birth + gl.arm.duration * gl.f + 0.5) continue;
      const tw = Math.max(0, Math.sin(t * gl.spd + gl.phase)) ** 7;
      if (tw > 0.25) {
        ctx.globalAlpha = tw * 0.9;
        flare(ctx, gl.x, gl.y, gl.r * 1.4, gl.col);
      }
    }
    ctx.globalAlpha = 1;

    for (let i = 0; i < 2; i++) {
      if (ribbonProg[i] > 0) drawRibbon(ctx, i, true, ribbonProg[i]);
    }
    ctx.restore();

    drawStar(TREE_X, CROWN_Y - 12, t, smooth(6.2, 7.2, t));
    drawGiftBoxes(t, smooth(1.6, 2.8, t));
    drawCat(t, smooth(0.8, 2.0, t));
    drawSpeechBubble(t);
    drawSnow(t);

    if (t > 6.5) greeting.classList.add('visible');

    ctx.restore();

    const frame = Math.floor(t * 30) + 1;
    hudStats.textContent = `frame ${frame}   glyphs+strokes ${(cursor * 2).toLocaleString()}   t ${t.toFixed(2)}s`;

    rafId = requestAnimationFrame(render);
  }

  function startOrReplay() {
    if (rafId) cancelAnimationFrame(rafId);
    startTime = null;
    cursor = 0;
    paintTime = -1;
    pc.clearRect(-150, 0, 300, 540);
    catX = CAT_BASE_X;
    catTargetX = CAT_BASE_X;
    catVx = 0;
    catHopY = 0;
    catHopVel = 0;
    dodgeMeowUntil = 0;
    walkToGiftStarted = false;
    arrivedAtGift = false;
    giftOpened = false;
    greeting.classList.remove('visible');
    startOverlay.classList.add('hidden');

    if (bgMusic) {
      bgMusic.currentTime = 0;
      bgMusic.volume = 0.85;
      bgMusic.play().catch(() => {});
    }

    rafId = requestAnimationFrame(render);
  }

  startBtn.addEventListener('click', startOrReplay);
  replayBtn.addEventListener('click', startOrReplay);
  snowBtn.addEventListener('click', (e) => {
    heavySnow = !heavySnow;
    e.currentTarget.setAttribute('aria-pressed', String(heavySnow));
  });
})();