// Block Drop — a small falling-block puzzle game.
(() => {
  const COLS = 10;
  const ROWS = 20;
  const CELL = 30;

  // Each shape: matrix of 0/1 plus a color.
  const SHAPES = [
    { color: '#5ad1b3', m: [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]] }, // bar
    { color: '#f2c14e', m: [[1,1],[1,1]] },                             // square
    { color: '#b084f5', m: [[0,1,0],[1,1,1],[0,0,0]] },                 // tee
    { color: '#6fbf73', m: [[0,1,1],[1,1,0],[0,0,0]] },                 // s
    { color: '#ef6f6c', m: [[1,1,0],[0,1,1],[0,0,0]] },                 // z
    { color: '#5b8def', m: [[1,0,0],[1,1,1],[0,0,0]] },                 // j
    { color: '#f59e5b', m: [[0,0,1],[1,1,1],[0,0,0]] },                 // l
  ];

  const LINE_POINTS = [0, 100, 300, 500, 800];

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

  let grid, piece, nextPiece, bag, score, lines, level, best;
  let dropTimer = 0, lastTime = 0, running = false, paused = false, rafId = null;

  try { best = Number(localStorage.getItem('blockdrop-best')) || 0; } catch { best = 0; }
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
    const s = SHAPES[bag.pop()];
    return { m: s.m.map(r => r.slice()), color: s.color, x: 0, y: 0 };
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

  const rotateCW = m => m[0].map((_, i) => m.map(r => r[i]).reverse());

  function tryRotate() {
    const r = rotateCW(piece.m);
    for (const dx of [0, -1, 1, -2, 2]) {          // simple wall kicks
      if (!collides(r, piece.x + dx, piece.y)) {
        piece.m = r; piece.x += dx; return;
      }
    }
  }

  function move(dx, dy) {
    if (!collides(piece.m, piece.x + dx, piece.y + dy)) {
      piece.x += dx; piece.y += dy; return true;
    }
    return false;
  }

  function lock() {
    piece.m.forEach((row, y) => row.forEach((v, x) => {
      if (v && piece.y + y >= 0) grid[piece.y + y][piece.x + x] = piece.color;
    }));
    clearLines();
    spawn();
  }

  function clearLines() {
    let cleared = 0;
    for (let y = ROWS - 1; y >= 0; y--) {
      if (grid[y].every(Boolean)) {
        grid.splice(y, 1);
        grid.unshift(Array(COLS).fill(null));
        cleared++; y++;
      }
    }
    if (!cleared) return;
    lines += cleared;
    score += LINE_POINTS[cleared] * level;
    level = Math.floor(lines / 10) + 1;
    updateStats();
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
    lock();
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
      try { localStorage.setItem('blockdrop-best', best); } catch {}
    }
  }

  // ---------- drawing ----------
  function drawCell(c, x, y, color, size, alpha = 1) {
    c.globalAlpha = alpha;
    c.fillStyle = color;
    c.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
    c.fillStyle = 'rgba(255,255,255,0.18)';
    c.fillRect(x * size + 1, y * size + 1, size - 2, 4);
    c.globalAlpha = 1;
  }

  function draw() {
    ctx.clearRect(0, 0, board.width, board.height);
    ctx.strokeStyle = '#141b2a';
    for (let x = 1; x < COLS; x++) { ctx.beginPath(); ctx.moveTo(x * CELL, 0); ctx.lineTo(x * CELL, ROWS * CELL); ctx.stroke(); }
    for (let y = 1; y < ROWS; y++) { ctx.beginPath(); ctx.moveTo(0, y * CELL); ctx.lineTo(COLS * CELL, y * CELL); ctx.stroke(); }

    grid.forEach((row, y) => row.forEach((c, x) => c && drawCell(ctx, x, y, c, CELL)));

    if (piece) {
      // ghost
      let gy = piece.y;
      while (!collides(piece.m, piece.x, gy + 1)) gy++;
      piece.m.forEach((row, y) => row.forEach((v, x) => {
        if (v && gy + y >= 0) drawCell(ctx, piece.x + x, gy + y, piece.color, CELL, 0.22);
      }));
      piece.m.forEach((row, y) => row.forEach((v, x) => {
        if (v && piece.y + y >= 0) drawCell(ctx, piece.x + x, piece.y + y, piece.color, CELL);
      }));
    }
    drawNext();
  }

  function drawNext() {
    nctx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
    if (!nextPiece) return;
    const size = 24;
    const m = nextPiece.m;
    const cells = [];
    m.forEach((row, y) => row.forEach((v, x) => v && cells.push([x, y])));
    const minX = Math.min(...cells.map(c => c[0])), maxX = Math.max(...cells.map(c => c[0]));
    const minY = Math.min(...cells.map(c => c[1])), maxY = Math.max(...cells.map(c => c[1]));
    const offX = (nextCanvas.width / size - (maxX - minX + 1)) / 2 - minX;
    const offY = (nextCanvas.height / size - (maxY - minY + 1)) / 2 - minY;
    nctx.save();
    nctx.translate(offX * size, offY * size);
    cells.forEach(([x, y]) => drawCell(nctx, x, y, nextPiece.color, size));
    nctx.restore();
  }

  // ---------- game loop ----------
  function loop(t) {
    const dt = t - lastTime;
    lastTime = t;
    if (running && !paused) {
      dropTimer += dt;
      if (dropTimer >= dropInterval()) {
        if (!move(0, 1)) lock();
        dropTimer = 0;
      }
      draw();
    }
    rafId = requestAnimationFrame(loop);
  }

  function start() {
    grid = emptyGrid();
    bag = null; nextPiece = null;
    score = 0; lines = 0; level = 1;
    updateStats();
    spawn();
    running = true; paused = false;
    overlay.classList.add('hidden');
    lastTime = performance.now(); dropTimer = 0;
    if (!rafId) rafId = requestAnimationFrame(loop);
  }

  function gameOver() {
    running = false;
    piece = null;
    draw();
    overlayTitle.textContent = `Game Over\nScore: ${score}`;
    startBtn.textContent = 'Play again';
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
    if (!running || paused) return;
    switch (action) {
      case 'left': move(-1, 0); break;
      case 'right': move(1, 0); break;
      case 'down': softDrop(); break;
      case 'rotate': tryRotate(); break;
      case 'drop': hardDrop(); break;
    }
    if (running) draw();
  }

  // ---------- input ----------
  const KEYS = {
    ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'down',
    ArrowUp: 'rotate', x: 'rotate', X: 'rotate', ' ': 'drop',
  };

  document.addEventListener('keydown', e => {
    if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { togglePause(); return; }
    if (e.key === 'Enter' && !running) { start(); return; }
    const a = KEYS[e.key];
    if (a) { e.preventDefault(); act(a); }
  });

  startBtn.addEventListener('click', () => {
    if (running && paused) togglePause(); else start();
  });

  document.querySelectorAll('.touch button').forEach(b => {
    b.addEventListener('pointerdown', e => { e.preventDefault(); act(b.dataset.action); });
  });

  // initial empty board
  grid = emptyGrid();
  draw();
})();
