const $ = s => document.querySelector(s);
/* ---------- Maze ---------- */
(() => {
  const cv = $('#maze'), ctx = cv.getContext('2d'), msg = $('#mazeMsg'), C = 13, R = 8;
  const D = { ArrowUp: [0, -1, 1], ArrowRight: [1, 0, 2], ArrowDown: [0, 1, 4], ArrowLeft: [-1, 0, 8] }, opposite = { 1: 4, 2: 8, 4: 1, 8: 2 };
  let open, me, won, swipe = null;
  function make() {
    open = Array.from({ length: R }, () => Array(C).fill(0));
    const seen = new Set(['0,0']), path = [[0, 0]];
    while (path.length) {
      const [x, y] = path.at(-1);
      const next = Object.values(D).filter(([a, b]) => x + a >= 0 && y + b >= 0 && x + a < C && y + b < R && !seen.has(`${x + a},${y + b}`));
      if (!next.length) { path.pop(); continue; }
      const [a, b, bit] = next[Math.random() * next.length | 0];
      open[y][x] |= bit; open[y + b][x + a] |= opposite[bit];
      seen.add(`${x + a},${y + b}`); path.push([x + a, y + b]);
    }
    me = [0, 0]; won = false; msg.textContent = 'Use the arrow keys, or swipe on the maze. The house leaves a light on for you.'; draw();
  }
  function draw() {
    const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    if (!w) return;
    cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const s = Math.min((w - 24) / C, (h - 24) / R), ox = (w - s * C) / 2, oy = (h - s * R) / 2;
    ctx.strokeStyle = '#e8ece9'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.beginPath();
    for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) {
      const X = ox + x * s, Y = oy + y * s, o = open[y][x];
      if (!(o & 1)) { ctx.moveTo(X, Y); ctx.lineTo(X + s, Y); }
      if (!(o & 8)) { ctx.moveTo(X, Y); ctx.lineTo(X, Y + s); }
      if (y === R - 1) { ctx.moveTo(X, Y + s); ctx.lineTo(X + s, Y + s); }
      if (x === C - 1) { ctx.moveTo(X + s, Y); ctx.lineTo(X + s, Y + s); }
    }
    ctx.stroke();
    // Only what the torch and the porch light reach can be seen.
    const glow = (x, y, r, c = '255,255,255') => { const X = ox + (x + .5) * s, Y = oy + (y + .5) * s, l = ctx.createRadialGradient(X, Y, 0, X, Y, r * s); l.addColorStop(0, `rgb(${c})`); l.addColorStop(.45, `rgba(${c},.75)`); l.addColorStop(1, `rgba(${c},0)`); return l; };
    if (!won) {
      const mask = document.createElement('canvas'); mask.width = w; mask.height = h; const k = mask.getContext('2d');
      for (const l of [glow(...me, 2.9), glow(C - 1, R - 1, 1.7)]) { k.fillStyle = l; k.fillRect(0, 0, w, h); }
      ctx.globalCompositeOperation = 'destination-in'; ctx.drawImage(mask, 0, 0, w, h);
      ctx.globalCompositeOperation = 'destination-over'; ctx.globalAlpha = .2; const lamp = glow(...me, 2.9, '255,205,135');
      ctx.fillStyle = lamp; ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    ctx.font = `${s * .56}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const put = (t, x, y) => ctx.fillText(t, ox + (x + .5) * s, oy + (y + .55) * s);
    if (!won) put('🏠', C - 1, R - 1);
    put(won ? '🥳' : '🥺', ...me);
  }
  function go(key) {
    const [a, b, bit] = D[key];
    if (won || !(open[me[1]][me[0]] & bit)) return;
    me = [me[0] + a, me[1] + b];
    if (me[0] === C - 1 && me[1] === R - 1) { won = true; msg.textContent = 'You made it home!'; }
    draw();
  }
  cv.addEventListener('keydown', e => { if (D[e.key]) { e.preventDefault(); go(e.key); } });
  cv.addEventListener('pointerdown', e => { swipe = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => {
    if (!swipe) return;
    const dx = e.clientX - swipe[0], dy = e.clientY - swipe[1];
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
    go(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : (dy > 0 ? 'ArrowDown' : 'ArrowUp'));
    swipe = [e.clientX, e.clientY];
  });
  ['pointerup', 'pointercancel'].forEach(n => cv.addEventListener(n, () => swipe = null));
  $('#mazeNew').addEventListener('click', () => { make(); cv.focus({ preventScroll: true }); });
  new ResizeObserver(draw).observe(cv);
  make();
})();

/* ---------- Contact ---------- */
const write = $('#write');
$('#writeOpen').addEventListener('click', () => write.showModal());
$('#closeWrite').addEventListener('click', () => write.close());
$('#copyMail').addEventListener('click', async e => {
  const b = e.currentTarget;
  try { await navigator.clipboard.writeText('work@harisrizvi.com'); b.textContent = 'Copied'; }
  catch { getSelection().selectAllChildren($('.mail')); b.textContent = 'Selected, now copy'; }
  setTimeout(() => { b.textContent = 'Copy email'; }, 2500);
});

$('#form').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.currentTarget, btn = form.querySelector('button'), msg = $('#formMsg');
  btn.disabled = true; btn.textContent = 'Sending'; msg.textContent = '';
  try {
    const res = await fetch(form.action, { method: 'POST', headers: { Accept: 'application/json' }, body: new FormData(form) });
    if (!res.ok) throw new Error(res.status);
    form.reset(); msg.textContent = 'Message sent. I’ll reply by email.';
  } catch {
    msg.textContent = 'That didn’t send. Please try again, or write to work@harisrizvi.com.';
  }
  btn.disabled = false; btn.textContent = 'Send message';
});


/* ---------- Tic-tac-toe, two players ---------- */
(() => {
  const box = $('#ttt'), msg = $('#tMsg'), lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  let turn = 'X', over = false;
  const cells = Array.from({ length: 9 }, (_, i) => { const b = document.createElement('button'); b.type = 'button'; b.addEventListener('click', () => put(i)); box.append(b); return b; });
  const label = () => cells.forEach((c, i) => c.setAttribute('aria-label', `Square ${i + 1}, ${c.textContent || 'empty'}`));
  function put(i) {
    if (over || cells[i].textContent) return;
    cells[i].textContent = turn;
    const win = lines.find(l => l.every(k => cells[k].textContent === turn));
    if (win) { over = true; win.forEach(k => cells[k].classList.add('win')); msg.textContent = `${turn} wins!`; }
    else if (cells.every(c => c.textContent)) { over = true; msg.textContent = 'A draw.'; }
    else { turn = turn === 'X' ? 'O' : 'X'; msg.textContent = `${turn} to play.`; }
    label();
  }
  function reset() { cells.forEach(c => { c.textContent = ''; c.className = ''; }); turn = 'X'; over = false; msg.textContent = 'Two players. X goes first.'; label(); }
  $('#tNew').addEventListener('click', reset); reset();
})();
const dlg = $('#games');
$('#play').addEventListener('click', () => dlg.showModal());
$('#closeGames').addEventListener('click', () => dlg.close());
