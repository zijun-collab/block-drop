// Surf Stack — a small surf-themed falling-block puzzle game.
(() => {
  const COLS = 10;
  const ROWS = 20;
  const CELL = 30;
  const CLEAR_MS = 320;

  // Neighbor bits: which sides of a cell connect to another cell of the same piece.
  const U = 1, R = 2, D = 4, L = 8;

  // Shape layouts. Letters give each cell its role:
  // b = surfboard, c = sandcastle, f = palm fronds, k = palm trunk, w = wave.
  const SHAPES = [
    { kind: 'board',  layout: ['....', 'bbbb', '....', '....'], color: '#ff7f50' },
    { kind: 'castle', layout: ['cc', 'cc'],                     color: '#f4d08a' },
    { kind: 'palm',   layout: ['fff', '.k.', '...'],            color: '#2f9e44', coconuts: true },
    { kind: 'wave',   layout: ['.ww', 'ww.', '...'],            color: '#22b8cf' },
    { kind: 'wave',   layout: ['ww.', '.ww', '...'],            color: '#1c6fd6' },
    { kind: 'palm',   layout: ['f..', 'fkk', '...'],            color: '#94d82d' },
    { kind: 'palm',   layout: ['..f', 'kkf', '...'],            color: '#0ca678' },
  ];

  const LINE_POINTS = [0, 100, 300, 500, 800];

  const sfx = name => window.SurfAudio && window.SurfAudio.play(name);

  const board = document.getElementById('board');
  const ctx = board.getContext('2d');
  const nextCanvas = document.getElementById('next');
  const nctx = nextCanvas.getContext('2d');
  const overlay = document.getElementById('overlay');
  const overlayTitle = document.getElementById('overlay-title');
  const startBtn = document.getElementById('start-btn');
  const el = {
    score: document.getElementById('score'),
    lines: document.getElementById('lines'),
    level: document.getElementById('level'),
    best: document.getElementById('best'),
  };

  let grid, piece, nextPiece, bag, score, lines, level, best, clearing = null;
  let dropTimer = 0, lastTime = 0, now = 0, running = false, paused = false;

  try { best = Number(localStorage.getItem('surfstack-best')) || 0; } catch { best = 0; }
  el.best.textContent = best;

  const emptyGrid = () => Array.from({ length: ROWS }, () => Array(COLS).fill(null));

  // 7-bag randomizer: every shape appears once per bag.
  function takeFromBag() {
    if (!bag || bag.length === 0) {
      bag = SHAPES.map((_, i) => i);
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
    }
    const t = bag.pop();
    let seg = 0;
    const m = SHAPES[t].layout.map(row => [...row].map(ch =>
      ch === '.' ? 0 : { t, role: ch, seg: seg++ }));
    return { t, m, x: 0, y: 0 };
  }

  function spawn() {
    piece = nextPiece || takeFromBag();
    nextPiece = takeFromBag();
    piece.x = Math.floor((COLS - piece.m[0].length) / 2);
    piece.y = piece.m[0].some(Boolean) ? 0 : -1;
    if (collides(piece.m, piece.x, piece.y)) gameOver();
  }

  function collides(m, ox, oy) {
    for (let y = 0; y < m.length; y++) {
      for (let x = 0; x < m[y].length; x++) {
        if (!m[y][x]) continue;
        const gx = ox + x, gy = oy + y;
        if (gx < 0 || gx >= COLS || gy >= ROWS) return true;
        if (gy >= 0 && grid[gy][gx]) return true;
      }
    }
    return false;
  }

  // Which neighbors of matrix cell (x, y) belong to the same piece.
  function connOf(m, x, y) {
    let c = 0;
    if (m[y - 1] && m[y - 1][x]) c |= U;
    if (m[y][x + 1]) c |= R;
    if (m[y + 1] && m[y + 1][x]) c |= D;
    if (m[y][x - 1]) c |= L;
    return c;
  }

  const rotateCW = m => m[0].map((_, i) => m.map(r => r[i]).reverse());

  function tryRotate() {
    if (SHAPES[piece.t].kind === 'castle') return false; // the square doesn't need rotating
    const r = rotateCW(piece.m);
    for (const dx of [0, -1, 1, -2, 2]) {          // simple wall kicks
      if (!collides(r, piece.x + dx, piece.y)) {
        piece.m = r; piece.x += dx; return true;
      }
    }
    return false;
  }

  function move(dx, dy) {
    if (!collides(piece.m, piece.x + dx, piece.y + dy)) {
      piece.x += dx; piece.y += dy; return true;
    }
    return false;
  }

  function lock(sound = 'land') {
    sfx(sound);
    piece.m.forEach((row, y) => row.forEach((cell, x) => {
      if (cell && piece.y + y >= 0) {
        grid[piece.y + y][piece.x + x] = { ...cell, conn: connOf(piece.m, x, y) };
      }
    }));
    piece = null;
    const full = [];
    grid.forEach((row, y) => { if (row.every(Boolean)) full.push(y); });
    if (full.length) {
      clearing = { rows: full, start: now };
      sfx(full.length >= 4 ? 'bigclear' : 'clear');
    } else spawn();
  }

  // Runs after the foam sweep animation: removes rows, scores, spawns.
  function finishClear() {
    const rows = clearing.rows;
    clearing = null;
    // Cells next to a removed row lose their connection to it.
    rows.forEach(r => {
      if (r > 0) grid[r - 1].forEach(c => c && (c.conn &= ~D));
      if (r < ROWS - 1) grid[r + 1].forEach(c => c && (c.conn &= ~U));
    });
    grid = grid.filter((_, y) => !rows.includes(y));
    while (grid.length < ROWS) grid.unshift(Array(COLS).fill(null));

    const cleared = rows.length;
    const oldLevel = level;
    lines += cleared;
    score += LINE_POINTS[cleared] * level;
    level = Math.floor(lines / 10) + 1;
    if (level > oldLevel) sfx('levelup');
    updateStats();
    spawn();
  }

  function softDrop() {
    if (move(0, 1)) { score += 1; updateStats(); }
    else lock();
    dropTimer = 0;
  }

  function hardDrop() {
    let d = 0;
    while (move(0, 1)) d++;
    score += d * 2;
    updateStats();
    lock('drop');
    dropTimer = 0;
  }

  const dropInterval = () => Math.max(80, 800 - (level - 1) * 70);

  function updateStats() {
    el.score.textContent = score;
    el.lines.textContent = lines;
    el.level.textContent = level;
    if (score > best) {
      best = score;
      el.best.textContent = best;
      try { localStorage.setItem('surfstack-best', best); } catch {}
    }
  }

  // ---------- tile drawing ----------

  // Rounded tile path; sides joined to the same piece stay flush so the piece reads as one object.
  function tilePath(c, x, y, s, conn, r = 6, g = 1.5) {
    const l = conn & L ? 0 : g, t = conn & U ? 0 : g, rt = conn & R ? 0 : g, b = conn & D ? 0 : g;
    const corner = mask => (conn & mask) ? 0 : r;
    c.beginPath();
    c.roundRect(x + l, y + t, s - l - rt, s - t - b,
      [corner(U | L), corner(U | R), corner(D | R), corner(D | L)]);
  }

  function drawBoard(c, x, y, s, cell, conn) {
    const horiz = (conn & (L | R)) || !(conn & (U | D));
    const startOpen = horiz ? !(conn & L) : !(conn & U);   // left / top end of the board
    const endOpen = horiz ? !(conn & R) : !(conn & D);     // right / bottom end
    const side = s * 0.12, endGap = 2;
    const thick = s - side * 2;
    const rEnd = Math.min(thick / 2, cell.seg === 0 ? s * 0.5 : s * 0.32); // nose is rounder

    let x0, y0, w, h, radii;
    if (horiz) {
      x0 = x + (startOpen ? endGap : 0); w = s - (startOpen ? endGap : 0) - (endOpen ? endGap : 0);
      y0 = y + side; h = thick;
      radii = [startOpen ? rEnd : 0, endOpen ? rEnd : 0, endOpen ? rEnd : 0, startOpen ? rEnd : 0];
    } else {
      y0 = y + (startOpen ? endGap : 0); h = s - (startOpen ? endGap : 0) - (endOpen ? endGap : 0);
      x0 = x + side; w = thick;
      radii = [startOpen ? rEnd : 0, startOpen ? rEnd : 0, endOpen ? rEnd : 0, endOpen ? rEnd : 0];
    }
    c.beginPath();
    c.roundRect(x0, y0, w, h, radii);
    c.fillStyle = SHAPES[cell.t].color;
    c.fill();
    c.save();
    c.clip();
    // racing stripe on the second segment
    if (cell.seg === 1) {
      c.fillStyle = '#1aa6b7';
      if (horiz) c.fillRect(x + s * 0.55, y0, s * 0.2, h); else c.fillRect(x0, y + s * 0.55, w, s * 0.2);
    }
    // deck highlight
    c.fillStyle = 'rgba(255,255,255,0.28)';
    if (horiz) c.fillRect(x0, y0, w, h * 0.22); else c.fillRect(x0, y0, w * 0.22, h);
    // stringer down the middle
    c.fillStyle = '#fff1d6';
    if (horiz) c.fillRect(x0, y + s / 2 - 1.5, w, 3); else c.fillRect(x + s / 2 - 1.5, y0, 3, h);
    c.fillStyle = 'rgba(80,40,20,0.55)';
    if (horiz) c.fillRect(x0, y + s / 2 - 0.5, w, 1); else c.fillRect(x + s / 2 - 0.5, y0, 1, h);
    c.restore();
    // leash plug on the tail
    if (cell.seg === 3) {
      c.fillStyle = '#4a2a18';
      c.beginPath();
      const px = horiz ? (endOpen ? x + s * 0.7 : x + s * 0.3) : x + s * 0.5 + 5;
      const py = horiz ? y + s * 0.5 + 5 : (endOpen ? y + s * 0.7 : y + s * 0.3);
      c.arc(px, py, 2, 0, Math.PI * 2);
      c.fill();
    }
  }

  function drawPalm(c, x, y, s, cell, conn) {
    const shape = SHAPES[cell.t];
    tilePath(c, x, y, s, conn);
    if (cell.role === 'k') {
      c.fillStyle = '#8b5a2b';
      c.fill();
      c.save();
      c.clip();
      c.strokeStyle = 'rgba(214,160,96,0.7)';
      c.lineWidth = 1.5;
      for (let i = -s; i < s * 2; i += s / 4) {     // diamond bark pattern
        c.beginPath(); c.moveTo(x + i, y); c.lineTo(x + i + s, y + s); c.stroke();
        c.beginPath(); c.moveTo(x + i + s, y); c.lineTo(x + i, y + s); c.stroke();
      }
      c.restore();
      return;
    }
    c.fillStyle = '#1d5a2c';
    c.fill();
    c.save();
    c.clip();
    const cx = x + s / 2, cy = y + s / 2;
    c.strokeStyle = shape.color;
    c.lineCap = 'round';
    c.lineWidth = s * 0.13;
    const leaves = [[-0.48, -0.3], [0.48, -0.3], [-0.5, 0.25], [0.5, 0.25], [0, -0.5], [-0.15, 0.5], [0.2, 0.5]];
    leaves.forEach(([dx, dy]) => {
      c.beginPath();
      c.moveTo(cx, cy);
      c.quadraticCurveTo(cx + dx * s * 0.5, cy + dy * s * 0.5 - s * 0.18, cx + dx * s, cy + dy * s);
      c.stroke();
    });
    c.restore();
    if (shape.coconuts && cell.seg === 1) {
      c.fillStyle = '#6b3f1d';
      [[-0.12, 0.12], [0.12, 0.12], [0, -0.02]].forEach(([dx, dy]) => {
        c.beginPath(); c.arc(cx + dx * s, cy + dy * s, s * 0.09, 0, Math.PI * 2); c.fill();
      });
    }
  }

  function drawWave(c, x, y, s, cell, conn) {
    tilePath(c, x, y, s, conn);
    c.fillStyle = SHAPES[cell.t].color;
    c.fill();
    c.save();
    c.clip();
    c.fillStyle = 'rgba(0,30,60,0.22)';
    c.fillRect(x, y + s * 0.6, s, s * 0.4);
    // curling foam crest
    c.strokeStyle = '#f2fbff';
    c.lineWidth = s * 0.1;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(x - 2, y + s * 0.38);
    c.bezierCurveTo(x + s * 0.2, y + s * 0.1, x + s * 0.55, y + s * 0.08, x + s * 0.62, y + s * 0.3);
    c.quadraticCurveTo(x + s * 0.6, y + s * 0.42, x + s * 0.47, y + s * 0.38);
    c.moveTo(x + s * 0.62, y + s * 0.3);
    c.quadraticCurveTo(x + s * 0.8, y + s * 0.22, x + s + 2, y + s * 0.34);
    c.stroke();
    c.fillStyle = 'rgba(242,251,255,0.75)';
    [[0.25, 0.6], [0.7, 0.7], [0.45, 0.82]].forEach(([dx, dy]) => {
      c.beginPath(); c.arc(x + dx * s, y + dy * s, s * 0.05, 0, Math.PI * 2); c.fill();
    });
    c.restore();
  }

  function drawCastle(c, x, y, s, cell, conn) {
    const sand = SHAPES[cell.t].color, dark = '#c3954a';
    const top = cell.seg < 2;
    c.fillStyle = sand;
    if (top && !(conn & U)) {
      // battlements: body starts lower, with merlons rising at the corners
      const g = 1.5;
      const l = conn & L ? 0 : g, rt = conn & R ? 0 : g;
      c.beginPath();
      c.roundRect(x + l, y + s * 0.28, s - l - rt, s * 0.72 - (conn & D ? 0 : g), [0, 0, conn & (D | R) ? 0 : 6, conn & (D | L) ? 0 : 6]);
      c.fill();
      c.beginPath();
      c.roundRect(x + l, y + g, s * 0.3, s * 0.3, [3, 3, 0, 0]);
      c.roundRect(x + s - rt - s * 0.3, y + g, s * 0.3, s * 0.3, [3, 3, 0, 0]);
      c.fill();
    } else {
      tilePath(c, x, y, s, conn);
      c.fill();
    }
    // sand speckles
    c.fillStyle = dark;
    [[0.25, 0.55], [0.7, 0.45], [0.45, 0.8], [0.8, 0.85]].forEach(([dx, dy]) => {
      c.beginPath(); c.arc(x + dx * s, y + dy * s, 1.3, 0, Math.PI * 2); c.fill();
    });
    // arched door across the seam of the two bottom cells
    if (!top) {
      const doorW = s * 0.36, doorTop = y + s * 0.35;
      const dx = cell.seg === 2 ? x + s - doorW : x;
      c.fillStyle = '#8a5a2b';
      c.beginPath();
      if (cell.seg === 2) c.roundRect(dx, doorTop, doorW, s - s * 0.35, [doorW, 0, 0, 0]);
      else c.roundRect(dx, doorTop, doorW, s - s * 0.35, [0, doorW, 0, 0]);
      c.fill();
    }
  }

  const DRAWERS = { board: drawBoard, palm: drawPalm, wave: drawWave, castle: drawCastle };

  function drawTile(c, px, py, s, cell, conn, alpha = 1) {
    c.save();
    c.globalAlpha = alpha;
    DRAWERS[SHAPES[cell.t].kind](c, px, py, s, cell, conn);
    c.restore();
  }

  // ---------- board background ----------
  const W = COLS * CELL, H = ROWS * CELL, HORIZON = H * 0.62;
  const bg = document.createElement('canvas');
  bg.width = W; bg.height = H;
  (() => {
    const b = bg.getContext('2d');
    const sky = b.createLinearGradient(0, 0, 0, HORIZON);
    sky.addColorStop(0, '#16123a');
    sky.addColorStop(0.6, '#4a2a62');
    sky.addColorStop(1, '#a34d6d');
    b.fillStyle = sky; b.fillRect(0, 0, W, HORIZON);
    // setting sun
    b.fillStyle = 'rgba(255,170,110,0.35)';
    b.beginPath(); b.arc(W * 0.68, HORIZON, 46, Math.PI, 0); b.fill();
    const sea = b.createLinearGradient(0, HORIZON, 0, H);
    sea.addColorStop(0, '#0f5d7a');
    sea.addColorStop(1, '#06243a');
    b.fillStyle = sea; b.fillRect(0, HORIZON, W, H - HORIZON);
    // dim everything so the pieces pop
    b.fillStyle = 'rgba(5,10,25,0.35)';
    b.fillRect(0, 0, W, H);
    b.strokeStyle = 'rgba(255,255,255,0.05)';
    for (let x = 1; x < COLS; x++) { b.beginPath(); b.moveTo(x * CELL, 0); b.lineTo(x * CELL, H); b.stroke(); }
    for (let y = 1; y < ROWS; y++) { b.beginPath(); b.moveTo(0, y * CELL); b.lineTo(W, y * CELL); b.stroke(); }
  })();

  function drawSea() {
    for (let k = 0; k < 4; k++) {
      const base = HORIZON + 22 + k * 52;
      const phase = now / 1000 * (0.5 + k * 0.25);
      ctx.strokeStyle = `rgba(190,235,255,${0.07 + k * 0.025})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 6) {
        const yy = base + Math.sin(x / 26 + phase + k) * 3;
        x === 0 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
  }

  function drawFoam() {
    const p = Math.min(1, (now - clearing.start) / CLEAR_MS);
    const edge = W * p;
    clearing.rows.forEach(r => {
      const y = r * CELL;
      ctx.fillStyle = 'rgba(240,250,255,0.9)';
      ctx.fillRect(0, y, edge, CELL);
      for (let i = 0; i < 4; i++) {                 // bubbly leading edge
        ctx.beginPath();
        ctx.arc(edge, y + CELL * (0.15 + i * 0.24), CELL * 0.18, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(bg, 0, 0);
    drawSea();

    grid.forEach((row, y) => row.forEach((cell, x) => {
      if (cell) drawTile(ctx, x * CELL, y * CELL, CELL, cell, cell.conn);
    }));

    if (piece) {
      let gy = piece.y;
      while (!collides(piece.m, piece.x, gy + 1)) gy++;
      [[gy, 0.25], [piece.y, 1]].forEach(([oy, alpha]) => {
        piece.m.forEach((row, y) => row.forEach((cell, x) => {
          if (cell && oy + y >= 0) {
            drawTile(ctx, (piece.x + x) * CELL, (oy + y) * CELL, CELL, cell, connOf(piece.m, x, y), alpha);
          }
        }));
      });
    }
    if (clearing) drawFoam();
    drawNext();
  }

  function drawNext() {
    nctx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
    if (!nextPiece) return;
    const size = 26;
    const m = nextPiece.m;
    const cells = [];
    m.forEach((row, y) => row.forEach((v, x) => v && cells.push([x, y])));
    const minX = Math.min(...cells.map(c => c[0])), maxX = Math.max(...cells.map(c => c[0]));
    const minY = Math.min(...cells.map(c => c[1])), maxY = Math.max(...cells.map(c => c[1]));
    const offX = (nextCanvas.width - (maxX - minX + 1) * size) / 2 - minX * size;
    const offY = (nextCanvas.height - (maxY - minY + 1) * size) / 2 - minY * size;
    cells.forEach(([x, y]) => drawTile(nctx, offX + x * size, offY + y * size, size, m[y][x], connOf(m, x, y)));
  }

  // ---------- game loop ----------
  function loop(t) {
    const dt = t - lastTime;
    lastTime = t;
    now = t;
    if (running && !paused) {
      if (clearing) {
        if (now - clearing.start >= CLEAR_MS) finishClear();
      } else if (piece) {
        dropTimer += dt;
        if (dropTimer >= dropInterval()) {
          if (!move(0, 1)) lock();
          dropTimer = 0;
        }
      }
    }
    if (!paused) draw();
    requestAnimationFrame(loop);
  }

  function start() {
    grid = emptyGrid();
    bag = null; nextPiece = null; clearing = null;
    score = 0; lines = 0; level = 1;
    updateStats();
    spawn();
    running = true; paused = false;
    overlay.classList.add('hidden');
    dropTimer = 0;
    if (window.SurfAudio) window.SurfAudio.unlock();
    sfx('start');
  }

  function gameOver() {
    running = false;
    piece = null;
    sfx('gameover');
    overlayTitle.textContent = `Wipeout!\nScore: ${score}`;
    startBtn.textContent = 'Paddle out again';
    overlay.classList.remove('hidden');
  }

  function togglePause() {
    if (!running) return;
    paused = !paused;
    overlayTitle.textContent = 'Paused';
    startBtn.textContent = 'Resume';
    overlay.classList.toggle('hidden', !paused);
  }

  function act(action) {
    if (!running || paused || !piece) return;
    switch (action) {
      case 'left': if (move(-1, 0)) sfx('move'); break;
      case 'right': if (move(1, 0)) sfx('move'); break;
      case 'down': softDrop(); break;
      case 'rotate': if (tryRotate()) sfx('rotate'); break;
      case 'drop': hardDrop(); break;
    }
  }

  // ---------- input ----------
  const KEYS = {
    ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'down',
    ArrowUp: 'rotate', x: 'rotate', X: 'rotate', ' ': 'drop',
  };

  document.addEventListener('keydown', e => {
    if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { togglePause(); return; }
    if (e.key === 'Enter' && !running) { start(); return; }
    if ((e.key === 'm' || e.key === 'M') && window.SurfAudio) { window.SurfAudio.toggleMute(); return; }
    if ((e.key === 'o' || e.key === 'O') && window.SurfAudio) { window.SurfAudio.toggleOcean(); return; }
    const a = KEYS[e.key];
    if (a) { e.preventDefault(); act(a); }
  });

  startBtn.addEventListener('click', () => {
    if (running && paused) togglePause(); else start();
  });

  document.querySelectorAll('.touch button').forEach(b => {
    b.addEventListener('pointerdown', e => { e.preventDefault(); act(b.dataset.action); });
  });

  // Sound toggles
  const soundBtn = document.getElementById('sound-btn');
  const oceanBtn = document.getElementById('ocean-btn');
  if (window.SurfAudio && soundBtn && oceanBtn) {
    soundBtn.addEventListener('click', () => { window.SurfAudio.toggleMute(); soundBtn.blur(); });
    oceanBtn.addEventListener('click', () => { window.SurfAudio.toggleOcean(); oceanBtn.blur(); });
    window.SurfAudio.onChange(p => {
      soundBtn.textContent = p.muted ? '🔇 Sound off' : '🔊 Sound on';
      soundBtn.setAttribute('aria-pressed', String(!p.muted));
      oceanBtn.textContent = p.ocean ? '🌊 Ocean on' : '🌊 Ocean off';
      oceanBtn.setAttribute('aria-pressed', String(p.ocean));
    });
  }

  grid = emptyGrid();
  requestAnimationFrame(loop);

  // Testing hook: open the page with #debug to inspect or set up the board from the console.
  if (location.hash === '#debug') {
    window.surfStack = {
      get grid() { return grid; },
      set grid(g) { grid = g; },
      get piece() { return piece; },
      takeFromBag, start,
    };
  }
})();
