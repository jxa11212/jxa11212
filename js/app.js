
(() => {
  'use strict';

  /* =======================================================================
     阴阳剪 · 折页
     -----------------------------------------------------------------------
     结构：左半边是真正被剪的那张纸（24×24 格），右半边是它的镜像。
     盲剪：剪的时候只看得到左半边；点「展开纸面」后右半边翻平，
     再把整张 48×24 的纸做一次连通性判定 —— 不在最大连通块里的格子都是
     "剪断了"的碎纸，会掉下来。
     ======================================================================= */

  // 纸样：小 36 格 / 中 48 格 / 大 60 格（每格 6px，纸面随之变大）
  const PAPER = (() => {
    let n = 48, name = '中方';
    try {
      const p = JSON.parse(localStorage.getItem('jz_paper') || 'null');
      if (p && p.n) { n = +p.n; name = p.name || ''; }
    } catch (e) {}
    return { n, name };
  })();
  document.documentElement.style.setProperty('--half', (PAPER.n * 6) + 'px');
  document.documentElement.style.setProperty('--full', (PAPER.n * 12) + 'px');
  document.documentElement.style.setProperty('--cell', '6px');
  document.documentElement.style.setProperty('--grid', String(PAPER.n));

  const N = PAPER.n;                 // 半边精度（与 CSS 的 --grid 对应）
  const W = N, H = N;   // 一张方纸：不再用 2N 的伪展开       // 展开后的整幅尺寸

  // ---------- DOM ----------
  const gridL = document.getElementById('gridL');
  const gridR = document.getElementById('gridR');
  const rightHalf = document.getElementById('right');
  rightHalf.style.display = 'none';   // 一折默认：右半不参与，纯阴影表现
  const wrapper = document.getElementById('wrapper');
  const stage = document.getElementById('stage');
  const crease = document.getElementById('crease');
  const fit = document.getElementById('fit');
  const btnUnfold = document.getElementById('btn-unfold');
  const btnExport = document.getElementById('btn-export');
  const btnUndo = document.getElementById('btn-undo');
  const btnClear = document.getElementById('btn-clear');
  const btnGhost = document.getElementById('btn-ghost');
  const statusEl = document.getElementById('status');
  const instruction = document.getElementById('instruction');
  const brushSeg = document.getElementById('brush-seg');
  const foldSeg = document.getElementById('fold-seg');
  const stageEl = document.querySelector('.stage');
  const paperEl = document.getElementById('wrapper');
  let foldCount = 1;                 // 1 = 对折（左右两张）；2 = 折两次（方纸，四重旋转）

  // 一张方纸、对角折两次 → 每剪一刀，会在 4 个方向各出现一次（旋转 90°）
  // 折法 → 展开时的对称群：1 折 = 左右镜像；2 折 = 四重旋转；3 折 = 八重（D4，含镜像）
  function orbitFor(r, c, fold) {
    const M = N - 1, out = [[r, c]];   // 右半由 analyse 展开时镜像，这里不重复
    if (fold >= 2) out.push([c, M - r], [M - r, M - c], [M - c, r]);
    if (fold >= 3) out.push([c, r], [M - r, c], [M - c, M - r], [r, M - c]);
    const seen = new Set(), uniq = [];
    for (const [a, b] of out) {
      if (a < 0 || a >= N || b < 0 || b >= N) continue;
      const k = a * N + b;
      if (seen.has(k)) continue;
      seen.add(k); uniq.push([a, b]);
    }
    return uniq;
  }
  function orbitCells(r, c) { return orbitFor(r, c, foldCount); }

  let triTips = 0;
  function hintTriangle() {
    if (triTips++ > 3) return;
    const h = document.getElementById('hint');
    if (h) { h.classList.add('on'); h.textContent = '折三次只在这半边剪 —— 另外半边是对角折过来的同一层'; }
    setTimeout(() => h && h.classList.remove('on'), 1800);
  }

  function applyFold(v) {
    foldCount = v;
    [...foldSeg.children].forEach(b => b.classList.toggle('on', +b.dataset.fold === v));
    stageEl.classList.toggle('single', v >= 2);
    stageEl.classList.toggle('one', v === 1);
    stageEl.classList.toggle('tri', v === 3);
    paperEl.classList.toggle('folding', v >= 2);
  document.body.classList.toggle('fold-one', Number(v) === 1);
  rightHalf.style.display = (Number(v) === 1) ? 'none' : '';
  if (!document.body.classList.contains('fold-one') && !document.body.classList.contains('fold-two')) document.body.classList.add('fold-one');
  document.body.classList.toggle('half-fold', Number(v) === 1);   // 仅视觉：对折的折痕与背面压暗
    if (v >= 2) paperEl.classList.remove('fully-unfolded');
    document.body.classList.toggle('fold3', v === 3);
    const ins = document.getElementById('instruction');
    if (ins) ins.textContent =
      v === 3 ? '纸折了三次。按住拖拽盲剪 —— 你剪的是八分之一，展开后是一个八瓣。'
      : v === 2 ? '纸折了两次。按住拖拽盲剪 —— 你剪的是四分之一，展开后是一个四瓣。'
      : '纸已对折。按住拖拽盲剪 —— 剪掉的地方，展开后会变成对称的空洞。';
    clearAll();
    rescale();
    statusEl.style.color = '#8f887f';
    statusEl.innerHTML =
      v === 3 ? '折三次 —— 八个方向同时下剪。' +
        '<br><span style="color:#6f6a62">展开后是八瓣团花，折三次成八层，花纹更密。</span>'
      : v === 2 ? '折两次 —— 纸对折成四分之一，剪一刀会同时出现在四个方向。' +
        '<br><span style="color:#6f6a62">展开后是一张方纸上的四瓣团花。</span>'
      : '对折 —— 剪左边，右边会镜像出现。';
  }

  foldSeg.addEventListener('click', e => {
    const b = e.target.closest('button[data-fold]');
    if (!b) return;
    if (unfolded) location.reload();
    applyFold(+b.dataset.fold);
  });

  const topicSeg = document.getElementById('topic-seg');
  const levelSeg = document.getElementById('level-seg');

  // ---------- 状态 ----------
  const cut = new Uint8Array(N * N);      // 1 = 已剪
  const cellsL = new Array(N * N);        // 左半格 DOM
  const cellsR = new Array(N * N);        // 右半格 DOM（按 c 索引，DOM 顺序是反的）
  let brush = 2;
  const BRUSH_RAD = { 1: 0, 2: 2, 3: 3 };   // 32 格精度下：1×1 / 5×5 / 7×7

  // ---------- 关卡：每题一套目标，展开后判过没过 ----------
  const LEVELS = [
    { name: '1 · 直线', topic: 0, holeMin: 0.08, holeMax: 0.30, broken: 0, pieces: 0,
      tip: '剪几道直线，别剪到纸边 —— 先熟悉剪刀。' },
    { name: '2 · 团花', topic: 1, sim: 0.60, broken: 0, pieces: 2,
      tip: '照着团花的脾气剪：中间留实、外面留边。' },
    { name: '3 · 双喜', topic: 2, sim: 0.55, broken: 0, pieces: 2,
      tip: '横竖笔画留住，字才会立起来。' },
    { name: '4 · 回纹', topic: 3, sim: 0.55, holeMin: 0.35, broken: 0,
      tip: '一圈一圈地剪，间距要匀。' }
  ];
  let levelNow = -1;                    // -1 = 自由创作

  function applyLevel(i) {
    levelNow = i;
    [...levelSeg.children].forEach((b, k) => b.classList.toggle('on', k === i + 1));
    if (i >= 0) {
      const L = LEVELS[i];
      topicSeg.children[L.topic].click();
      statusEl.style.color = '#bdb6ac';
      statusEl.innerHTML = `关卡 <b>${L.name}</b> —— ${L.tip}`;
    } else {
      statusEl.style.color = '#8f887f';
      statusEl.innerHTML = '自由创作 —— 想剪什么剪什么，剪完展开看看阴阳。';
    }
  }

  function judge(res, sim, bad, density, loose) {
    if (levelNow < 0) return '';
    const L = LEVELS[levelNow];
    const miss = [];
    if (L.sim != null && (sim == null || sim < L.sim)) miss.push(`相似度要 ≥ ${Math.round(L.sim * 100)}%`);
    if (L.holeMin != null && density < L.holeMin) miss.push(`镂空要 ≥ ${Math.round(L.holeMin * 100)}%`);
    if (L.holeMax != null && density > L.holeMax) miss.push(`镂空要 ≤ ${Math.round(L.holeMax * 100)}%`);
    if (L.broken != null && bad.length > L.broken) miss.push('不能剪到纸边');
    if (L.pieces != null && loose > L.pieces) miss.push(`最多断 ${L.pieces} 片`);
    return miss.length
      ? `<br><span style="color:#ef8f86">差一点：${miss.join('、')}</span>`
      : `<br><span style="color:#8fd694">过关 ✓ 可以进下一关</span>`;
  }

  // ---------- 题目：目标是"该剪掉哪些格"，用于展开后的相似度 ----------
  let topic = 0;
  window.__TOPICS = null;
  const TOPICS = [
    { name: '自由', mask: null },
    {
      name: '团花',
      // 六瓣团花：中间留实、花瓣一圈剪空，四周留边不剪断
      mask: (r, c, n) => {
        const dx = c - (n - 1) / 2, dy = r - (n - 1) / 2;
        const d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
        const petal = 0.05 * n * Math.cos(a * 6);
        const ring = d > 0.13 * n && d < 0.28 * n + petal;
        const eyes = Math.abs(d - 0.34 * n) < 0.015 * n;
        return ring || eyes;
      }
    },
    {
      name: '双喜',
      // 双喜：中间横竖笔画留实，其余剪空；同样不碰边
      mask: (r, c, n) => {
        const u = c / (n - 1), v = r / (n - 1);
        if (u < 0.12 || u > 0.88 || v < 0.12 || v > 0.88) return false;
        const keepV = Math.abs(u - 0.34) < 0.045 || Math.abs(u - 0.66) < 0.045;
        const keepH = Math.abs(v - 0.30) < 0.035 || Math.abs(v - 0.50) < 0.035 ||
                      Math.abs(v - 0.70) < 0.035;
        const node = (Math.abs(u - 0.34) < 0.10 || Math.abs(u - 0.66) < 0.10) &&
                     (Math.abs(v - 0.30) < 0.09 || Math.abs(v - 0.50) < 0.09 || Math.abs(v - 0.70) < 0.09);
        if (node) return true;
        return !(keepV || keepH);
      }
    },
    {
      name: '回纹',
      // 回纹：一圈一圈的方框，最外圈留边
      mask: (r, c, n) => {
        const sx = c / (n - 1) * 2 - 1, sy = r / (n - 1) * 2 - 1;
        const m = Math.max(Math.abs(sx), Math.abs(sy));
        if (m > 0.90) return false;
        const band = (m > 0.30 && m < 0.42) || (m > 0.60 && m < 0.72) || m < 0.14;
        const a = Math.atan2(sy, sx);
        const corner = Math.abs(Math.abs(a - Math.PI / 4) % (Math.PI * 2)) < 0.36;
        return band || (corner && m < 0.74);
      }
    },
    {
      name: '八瓣',
      // 八瓣团花：四个方向各两瓣，靠 cos(4a) 让花瓣成 8 份
      mask: (r, c, n) => {
        const dx = c - (n - 1) / 2, dy = r - (n - 1) / 2;
        const d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
        const ring = d > 0.17 * n && d < 0.27 * n;
        const petal = d >= 0.27 * n && d < 0.345 * n && Math.cos(a * 8) > 0.35;
        const core = d < 0.19 * n;   // 与环相接：整朵八瓣是一整块
        return ring || petal || core;
      }
    },
  ];
  window.__TOPICS = TOPICS;
  function topicMask() {
    const T = TOPICS[topic];
    return (T && T.mask) ? T.mask : () => false;
  }
  let unfolded = false;
  let painting = false;
  let last = null;                        // 上一个落剪的格子 {r,c}
  const history = [];                     // 撤销栈（快照）
  let ghostPinned = false;
  let ghostTemp = false;

  const idx = (r, c) => r * N + c;
  const inRange = (r, c) => r >= 0 && r < N && c >= 0 && c < N;

  // ---------- 音效（首次交互后才建 context） ----------
  let ac = null;
  function audio() {
    if (!ac) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      ac = new Ctx();
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }

  // ---------- 采样音效（assets/audio/*.mp3，双击本地文件也能用 <audio> 播放） ----------
  const SFX_FILES = {
    snip: 'sfx_snip.mp3', snipFast: 'sfx_snip_fast.mp3', paper: 'sfx_paper.mp3',
    stamp: 'sfx_stamp.mp3', coin: 'sfx_coin.mp3', bell: 'sfx_bell.mp3',
    nope: 'sfx_nope.mp3', ui: 'sfx_ui.mp3'
  };
  const SFX_POOL = {};
  // ---------- 音量：jz_vol 持久化，0~1 ----------
  let VOL = 0.8, MUTED = false;
  try { const v = localStorage.getItem('jz_vol'); if (v !== null) VOL = Math.max(0, Math.min(1, +v)); } catch (e) {}
  function volGain() { return MUTED ? 0 : VOL; }
  function saveVol() { try { localStorage.setItem('jz_vol', String(VOL)); localStorage.setItem('jz_mute', MUTED ? '1' : '0'); } catch (e) {} bgmApplyVol(); }
  try { MUTED = localStorage.getItem('jz_mute') === '1'; } catch (e) {}
  function preloadSfx() {
    Object.keys(SFX_FILES).forEach(k => {
      const list = [];
      for (let i = 0; i < 3; i++) {
        const el = new Audio('assets/audio/' + SFX_FILES[k]);
        el.preload = 'auto';
        el.volume = 0.8;
        list.push(el);
      }
      SFX_POOL[k] = { list, i: 0 };
    });
  }
  function playSfx(name, { gain = 1, rate = 1 } = {}) {
    const p = SFX_POOL[name];
    if (!p) return false;
    const el = p.list[p.i++ % p.list.length];
    try {
      el.currentTime = 0;
      el.volume = Math.max(0, Math.min(1, gain)) * volGain();
      el.playbackRate = rate;
      const r = el.play();
      if (r && r.catch) r.catch(() => {});
      return true;
    } catch (e) { return false; }
  }


  // ---------- 背景音乐：单元素换曲 + 淡入淡出（assets/audio/bgm_*.mp3） ----------
  const BGM_FILES = { title: 'bgm_title.mp3', shop: 'bgm_shop.mp3', bench: 'bgm_bench.mp3', end: 'bgm_end.mp3', ending: 'bgm_ending.mp3' };
  const bgmEl = new Audio();
  bgmEl.loop = true; bgmEl.preload = 'auto';
  let bgmCur = '', bgmTimer = 0;
  function bgmTarget() { return volGain() * 0.40; }
  function bgmApplyVol() { if (bgmCur && !bgmEl.paused) bgmEl.volume = bgmTarget(); }
  function bgmPlay(name) {
    if (!BGM_FILES[name] || bgmCur === name) return;
    bgmCur = name;
    const src = 'assets/audio/' + BGM_FILES[name];
    clearInterval(bgmTimer);
    const fadeIn = () => {
      let v = 0; const target = bgmTarget();
      bgmTimer = setInterval(() => {
        v = Math.min(target, v + Math.max(0.004, target / 22));
        bgmEl.volume = v;
        if (v >= target - 0.001) clearInterval(bgmTimer);
      }, 45);
    };
    const startNew = () => {
      try { bgmEl.src = src; bgmEl.currentTime = 0; bgmEl.volume = 0; } catch (e) {}
      const p = bgmEl.play(); if (p && p.catch) p.catch(() => {});
      fadeIn();
    };
    if (bgmEl.paused || !bgmEl.src) { startNew(); return; }
    let v = bgmEl.volume || bgmTarget();
    bgmTimer = setInterval(() => {
      v = Math.max(0, v - Math.max(0.01, v / 6));
      bgmEl.volume = v;
      if (v <= 0.002) { clearInterval(bgmTimer); try { bgmEl.pause(); } catch (e) {} startNew(); }
    }, 45);
  }
  function bgmEndSting() {
    const cur = bgmCur, base = bgmTarget();
    if (cur && !bgmEl.paused) bgmEl.volume = base * 0.25;
    const st = new Audio('assets/audio/' + BGM_FILES.end);
    st.volume = Math.min(1, base * 1.05);
    const p = st.play(); if (p && p.catch) p.catch(() => {});
    setTimeout(() => { if (bgmCur === cur && !bgmEl.paused) bgmEl.volume = bgmTarget(); }, 7000);
  }
  function bgmStop() { bgmCur = ''; clearInterval(bgmTimer); try { bgmEl.pause(); } catch (e) {} }
  ['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, () => {
    if (bgmCur && bgmEl.paused) { const p = bgmEl.play(); if (p && p.catch) p.catch(() => {}); }
  }));

  let lastCutAt = 0, cutStreak = 0;
  function sfxCut(power = 1) {
    // 剪刀节奏：40ms 内最多一声，连剪时音高随速度走
    const now = performance.now();
    if (now - lastCutAt < 40) return;
    cutStreak = now - lastCutAt < 220 ? cutStreak + 1 : 0;
    lastCutAt = now;
    if (playSfx(cutStreak > 2 ? 'snipFast' : 'snip',
                { gain: 0.5 + Math.min(5, cutStreak) * 0.06 * power,
                  rate: 0.94 + Math.random() * 0.12 })) return;
    const a = audio(); if (!a) return;
    const t = a.currentTime;
    const buf = a.createBuffer(1, 1400, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
    const src = a.createBufferSource(); src.buffer = buf;
    const bp = a.createBiquadFilter(); bp.type = 'bandpass';
    bp.frequency.value = 2350 + Math.random() * 650 + Math.min(9, cutStreak) * 55;
    bp.Q.value = 1.05 + Math.min(6, cutStreak) * 0.05;
    const g = a.createGain();
    g.gain.setValueAtTime((0.035 + Math.min(6, cutStreak) * 0.004) * power * volGain(), t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.07);
    src.connect(bp); bp.connect(g); g.connect(a.destination);
    src.start(t);
  }
  function sfxUnfold() {
    if (playSfx('paper', { gain: 0.85 })) return;
    const a = audio(); if (!a) return;
    const t = a.currentTime;
    const o = a.createOscillator(), g = a.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(320, t + 0.35);
    g.gain.setValueAtTime(0.07 * volGain(), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(g); g.connect(a.destination);
    o.start(t); o.stop(t + 0.5);
  }
  function sfxFall() {
    if (playSfx('paper', { gain: 0.28, rate: 1.18 + Math.random() * 0.2 })) return;
    const a = audio(); if (!a) return;
    const t = a.currentTime;
    const o = a.createOscillator(), g = a.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(300 + Math.random() * 120, t);
    o.frequency.exponentialRampToValueAtTime(90, t + 0.18);
    g.gain.setValueAtTime(0.03 * volGain(), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g); g.connect(a.destination);
    o.start(t); o.stop(t + 0.2);
  }

  // ---------- 建格 ----------
  function build() {
    const dL = document.createDocumentFragment();
    const dR = document.createDocumentFragment();
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const el = document.createElement('div');
        el.className = 'cell';
        el.dataset.r = r; el.dataset.c = c;
        cellsL[idx(r, c)] = el;
        dL.appendChild(el);
      }
    }
    // 右半边：DOM 顺序反着放（c 从 23 到 0），展开后自然成为镜像
    for (let r = 0; r < N; r++) {
      for (let c = N - 1; c >= 0; c--) {
        const el = document.createElement('div');
        el.className = 'cell';
        el.dataset.r = r; el.dataset.c = c;
        cellsR[idx(r, c)] = el;
        dR.appendChild(el);
      }
    }
    gridL.appendChild(dL);
    gridR.appendChild(dR);
  }

  // ---------- 画格子（含笔刷） ----------
  function paintAt(r, c) {
    if (typeof tutCut === 'function') tutCut();
    // 折三次：只在对角线一侧剪（扇区），保证每一刀真的映射成 8 个位置
    if (foldCount === 3 && !(r > c)) { hintTriangle(); return; }
    const rad = BRUSH_RAD[brush];
    let painted = 0;
    for (let dr = -rad; dr <= rad; dr++) {
      for (let dc = -rad; dc <= rad; dc++) {
        const rr = r + dr, cc = c + dc;
        if (!inRange(rr, cc)) continue;
        if (rad > 0 && Math.hypot(dr, dc) > rad + 0.35) continue;  // 圆头剪刀
        for (const [or, oc] of orbitCells(rr, cc)) {
          const j = idx(or, oc);
          if (cut[j]) continue;
          cut[j] = 1;
          cellsL[j].classList.add('cut');
          ghostSync(or, oc, true);
          painted++;
        }
      }
    }
    if (painted) sfxCut(Math.min(1.4, 0.6 + painted * 0.12));
    return painted;
  }

  function ghostSync(r, c, on) {
    if (!(ghostPinned || ghostTemp)) return;
    const el = cellsR[idx(r, c)];
    if (el) el.classList.toggle('ghost', on);
  }

  function refreshGhost() {
    const show = ghostPinned || ghostTemp;
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        cellsR[idx(r, c)].classList.toggle('ghost', show && cut[idx(r, c)] === 1);
      }
    }
    btnGhost.style.borderColor = ghostPinned ? 'rgba(255,208,138,.85)' : '';
  }

  // ---------- 指针：整块纸上任一点都能算格子 ----------
  function cellFromPoint(x, y) {
    const el = document.elementFromPoint(x, y);
    if (!el) return null;
    const cell = el.closest ? el.closest('.cell') : null;
    if (!cell || !gridL.contains(cell)) return null;
    return { r: +cell.dataset.r, c: +cell.dataset.c };
  }

  // 两格之间插值落笔，避免快速拖动时漏格
  function strokeTo(to) {
    if (!last) { paintAt(to.r, to.c); last = to; return; }
    const dr = to.r - last.r, dc = to.c - last.c;
    const steps = Math.max(Math.abs(dr), Math.abs(dc));
    if (steps === 0) { paintAt(to.r, to.c); return; }
    for (let s = 1; s <= steps; s++) {
      paintAt(Math.round(last.r + dr * s / steps), Math.round(last.c + dc * s / steps));
    }
    last = to;
  }

  function snapshot() {
    history.push(cut.slice());
    if (history.length > 60) history.shift();
    btnUndo.disabled = false;
  }

  function onDown(e) {
    if (unfolded) return;
    const p = cellFromPoint(e.clientX, e.clientY);
    if (!p) return;
    e.preventDefault();
    painting = true;
    last = null;
    snapshot();
    strokeTo(p);
    if (stage.setPointerCapture && e.pointerId != null) {
      try { stage.setPointerCapture(e.pointerId); } catch (_) {}
    }
  }
  function onMove(e) {
    if (unfolded) return;
    if (!painting) {
      // 悬停提示：当前笔刷会剪到哪几格
      const p = cellFromPoint(e.clientX, e.clientY);
      aim(p);
      return;
    }
    const p = cellFromPoint(e.clientX, e.clientY);
    if (p) strokeTo(p);
  }
  function onUp() { painting = false; last = null; }

  let aimCells = [];
  function aim(p) {
    aimCells.forEach(el => el && el.classList.remove('aim'));
    aimCells = [];
    if (!p) return;
    const rad = BRUSH_RAD[brush];
    for (let dr = -rad; dr <= rad; dr++) {
      for (let dc = -rad; dc <= rad; dc++) {
        const rr = p.r + dr, cc = p.c + dc;
        if (!inRange(rr, cc)) continue;
        if (rad > 0 && Math.hypot(dr, dc) > rad + 0.35) continue;
        const el = cellsL[idx(rr, cc)];
        if (el && !cut[idx(rr, cc)]) { el.classList.add('aim'); aimCells.push(el); }
      }
    }
  }

  // ---------- 展开 ----------
  async function unfoldPaper() {
    if (foldCount >= 2) {
      if (unfolded) return;
      unfolded = true;
      paperEl.classList.remove('folding');
      paperEl.classList.add('fully-unfolded');
      document.body.classList.add('window-mode');
      await wait(120);
      const res = analyse();
      dropPieces(res);
      await wait(560);
      report(res);
      return;
    }
    if (unfolded) return;
    if (!cut.some(v => v === 1)) {
      statusEl.style.color = '#bdb6ac';
      statusEl.innerHTML = '还没下剪 —— 空白的纸展开还是空白。';
      return;
    }
    unfolded = true;
    painting = false;
    btnUnfold.disabled = true;
    btnUndo.disabled = true;
    btnClear.disabled = true;
    aim(null);
    clearGhost();

    sfxUnfold();
    crease.style.opacity = '0';
    instruction.textContent = '正在展开……';

    // 对折：先把左半镜像到右半，再把整张纸（#left 覆盖全幅）按 cut 上色
    for (let r = 0; r < N; r++)
      for (let c = 0; c < N / 2; c++)
        if (cut[idx(r, c)]) cut[idx(r, N - 1 - c)] = 1;
    for (let i = 0; i < cut.length; i++) if (cut[i] && cellsL[i]) cellsL[i].classList.add('cut');
    document.body.classList.add('fold-one-unfolded');

    await wait(1650);
    wrapper.classList.add('fully-unfolded');
    document.body.classList.add('window-mode');
    instruction.textContent = '展开完成。';

    const res = analyse();
    dropPieces(res);
    report(res);
  }

  const wait = ms => new Promise(r => setTimeout(r, ms));

  // ---------- 连通性分析 ----------
  function analyse() {
    const open = new Uint8Array(W * H);
    // 折两次时只有左边那半张（方纸）是作品，右半不参与连通性判定
    const AW = foldCount >= 2 ? N : W;
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < AW; c++) {
        const isCut = c < N ? cut[idx(r, c)] === 1 : cut[idx(r, W - 1 - c)] === 1;
        open[r * W + c] = isCut ? 0 : 1;
      }
    }
    const label = new Int32Array(W * H).fill(-1);
    let best = -1, bestSize = 0, size = 0, pieces = 0;
    const stack = new Int32Array(W * H);
    for (let i = 0; i < W * H; i++) {
      if (!open[i] || label[i] !== -1) continue;
      pieces++;
      let sp = 0, cnt = 0;
      stack[sp++] = i; label[i] = pieces;
      while (sp > 0) {
        const cur = stack[--sp]; cnt++;
        const r = (cur / W) | 0, c = cur % W;
        if (r > 0 && open[cur - W] && label[cur - W] === -1) { label[cur - W] = pieces; stack[sp++] = cur - W; }
        if (r < H - 1 && open[cur + W] && label[cur + W] === -1) { label[cur + W] = pieces; stack[sp++] = cur + W; }
        if (c > 0 && open[cur - 1] && label[cur - 1] === -1) { label[cur - 1] = pieces; stack[sp++] = cur - 1; }
        if (c < W - 1 && open[cur + 1] && label[cur + 1] === -1) { label[cur + 1] = pieces; stack[sp++] = cur + 1; }
      }
      if (cnt > bestSize) { bestSize = cnt; best = pieces; }
      size += cnt;
    }
    let cutCells = 0;
    for (let i = 0; i < cut.length; i++) if (cut[i]) cutCells++;
    return { open, label, best, bestSize, pieces, cutCells, kept: bestSize };
  }

  // 掉纸：不在最大连通块上的空位（未剪的格子）都算被剪断了
  function dropPieces(res) {
    let n = 0;
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        const i = r * W + c;
        if (!res.open[i]) continue;
        if (res.label[i] === res.best) continue;
        n++;
        const el = c < N ? cellsL[idx(r, c)] : cellsR[idx(r, W - 1 - c)];
        if (!el) continue;
        const delay = 60 + Math.random() * 220;
        setTimeout(() => { el.classList.add('fallen'); sfxFall(); }, delay);
      }
    }
    return n;
  }

  function edgeBreaks() {
    const bad = [];
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (!cut[idx(r, c)]) continue;
        if (r === 0 || c === 0 || r === N - 1 || c === N - 1) bad.push([r, c]);
      }
    }
    return bad;
  }

  function report(res) {
    const total = N * N;
    const holes = res.cutCells;
    const density = holes / total;
    const loose = res.pieces - 1;

    // 阴阳：剪掉的是"阴"，留下的是"阳"
    let grade, word;
    if (loose === 0 && density >= 0.12 && density <= 0.55) { grade = '天衣无缝'; word = '整张纸还连成一片，阴阳各得其位。'; }
    else if (loose === 0) { grade = '密不透风'; word = density < 0.12 ? '剪得太少，几乎还是一张白纸。' : '剪得太多，纸快撑不住了。'; }
    else if (loose <= 3 && density <= 0.6) { grade = '藕断丝连'; word = `有 ${loose} 片纸掉了 —— 断口处没有留够连接。`; }
    else { grade = '碎纸一堆'; word = `断了 ${loose} 处，整张纸散成了 ${res.pieces} 片。`; }

    // 断边：剪纸不能剪断纸边
    const bad = edgeBreaks();
    bad.forEach(([r, c]) => cellsL[idx(r, c)] && cellsL[idx(r, c)].classList.add('broken'));

    // 题目相似度（IoU：该剪的剪了、该留的留了）
    let sim = null;
    const tm = topicMask();               // 是个"判定函数"，不是数组
    if (typeof tm === 'function') {
      let inter = 0, uni = 0;
      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          const i = idx(r, c);
          let a = !!tm(r, c, N);
          if (!a) {                       // 1 格宽容：样板边缘 ±1 视为命中
            for (let dr = -1; dr <= 1 && !a; dr++)
              for (let dc = -1; dc <= 1 && !a; dc++) {
                const rr = r + dr, cc = c + dc;
                if (rr < 0 || cc < 0 || rr >= N || cc >= N) continue;
                if (tm(rr, cc, N)) a = true;
              }
          }
          const b = cut[i] === 1;
          if (a && b) inter++;
          if (a || b) uni++;
        }
      }
      sim = uni ? inter / uni : 0;
    }

    let gradeColor = loose === 0 ? '#8fd694' : '#ef8f86';
    if (bad.length) gradeColor = '#ef8f86';

    let extra = '';
    if (bad.length) extra += ` · <span style="color:#ef8f86">破边 ${bad.length} 格</span>`;
    if (sim != null) {
      const pct = Math.round(sim * 100);
      const like = pct >= 70 ? '很像' : pct >= 45 ? '有点像' : '不太像';
      extra += ` · 与「${TOPICS[topic].name}」相似 ${pct}%（${like}）`;
    }

    const lesson = lessonOf(res, sim, bad, density, loose);
    const verdict = judge(res, sim, bad, density, loose);
    tutUnfold();
    statusEl.style.color = gradeColor;
    statusEl.innerHTML =
      `判决：<b>${grade}</b> · 镂空 ${(density * 100).toFixed(0)}% · ${loose === 0 ? '未断' : `断 ${loose} 片`}${extra}<br>` +
      `<span style="color:#8f887f">${bad.length ? '剪到了纸边 —— 剪纸不能断边，破口会散。' : word}</span>` +
      verdict +
      `<span class="lesson">这一剪：${lesson}</span>`;
    try { onReport({ res, sim, bad, density, loose }); } catch (e) { console.warn(e); }
  }

  // ---------- 导出 PNG ----------
  function exportPNG() {
    if (!cut.some(v => v === 1)) {
      statusEl.style.color = '#bdb6ac';
      statusEl.innerHTML = '还没下剪 —— 空的窗花存出来也是一张白纸。';
      return;
    }
    const res = analyse();
    const S = 14;                       // 每格导出 14px
    const W2 = W * S, H2 = H * S;
    const cv = document.createElement('canvas');
    cv.width = W2; cv.height = H2;
    const g = cv.getContext('2d');
    // 纸：保留最大连通块（剪断的碎纸已经掉了，不该出现在成品里）
    g.fillStyle = '#d8342a';
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        const i = r * W + c;
        if (!res.open[i]) continue;          // 剪掉的：透明
        if (res.label[i] !== res.best) continue;  // 掉了的：不画
        g.fillRect(c * S, r * S, S, S);
      }
    }
    // 纸纤维：细横纹
    g.globalAlpha = 0.05; g.fillStyle = '#000';
    for (let y = 0; y < H2; y += 3) g.fillRect(0, y, W2, 1);
    g.globalAlpha = 1;

    const name = `窗花_${TOPICS[topic].name}_${new Date().toISOString().slice(5, 16).replace(/[:T]/g, '')}.png`;
    cv.toBlob(b => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      statusEl.style.color = '#8fd694';
      statusEl.innerHTML = `已存图：<b>${name}</b><br><span style="color:#8f887f">透明底 PNG，可以直接放进 PPT/海报里。</span>`;
    }, 'image/png');
  }
  btnExport.addEventListener('click', exportPNG);

  // ---------- 工具条 ----------
  btnUnfold.addEventListener('click', unfoldPaper);

  brushSeg.addEventListener('click', e => {
    const b = e.target.closest('button[data-brush]');
    if (!b) return;
    brush = +b.dataset.brush;
    [...brushSeg.children].forEach(x => x.classList.toggle('on', x === b));
    aim(null);
  });

  levelSeg.addEventListener('click', e => {
    const b = e.target.closest('button[data-level]');
    if (!b) return;
    if (unfolded) location.reload();
    applyLevel(+b.dataset.level);
  });

  topicSeg.addEventListener('click', e => {
    const b = e.target.closest('button[data-topic]');
    if (!b) return;
    topic = +b.dataset.topic;
    [...topicSeg.children].forEach(x => x.classList.toggle('on', x === b));
  });

  btnGhost.addEventListener('click', () => { ghostPinned = !ghostPinned; refreshGhost(); });

  btnUndo.addEventListener('click', undo);
  btnClear.addEventListener('click', () => { if (unfolded) return; snapshot(); clearAll(); });

  function undo() {
    if (unfolded || !history.length) return;
    const snap = history.pop();
    cut.set(snap);
    for (let i = 0; i < cut.length; i++) cellsL[i].classList.toggle('cut', cut[i] === 1);
    cellsL.forEach((el, i) => el.classList.remove('aim'));
    btnUndo.disabled = history.length === 0;
    refreshGhost();
  }
  function clearAll() {
    cut.fill(0);
    for (let i = 0; i < cut.length; i++) cellsL[i].classList.remove('cut', 'aim', 'fallen');
    for (let i = 0; i < cut.length; i++) cellsR[i].classList.remove('cut', 'ghost', 'fallen');
    refreshGhost();
  }
  function clearGhost() {
    cellsR.forEach(el => el.classList.remove('ghost'));
  }

  // ---------- 键盘 ----------
  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (k === 'escape') closeCodex();
    if (k === 'shift' && !ghostTemp) { ghostTemp = true; refreshGhost(); }
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); undo(); }
    else if (k === 'c') { if (!unfolded) { snapshot(); clearAll(); } }
    else if (k === 'r') { location.reload(); }
    else if (k === 'p') { btnGhost.click(); }
    else if (k === 'b') { exportPNG(); }
    else if (k === 't') { const nb = (topic + 1) % TOPICS.length; topicSeg.children[nb].click(); }
    else if (k === '1' || k === '2' || k === '3') { brush = +k; [...brushSeg.children].forEach((x, i) => x.classList.toggle('on', i === brush - 1)); aim(null); }
    else if (k === 'enter' || k === ' ') { if (!unfolded) { e.preventDefault(); unfoldPaper(); } }
  });
  addEventListener('keyup', e => {
    if (e.key === 'Shift') { ghostTemp = false; refreshGhost(); }
  });

  // ---------- 自适应缩放 ----------
  // ---------- 纸面缩放与平移 ----------
  let zoom = 1, panX = 0, panY = 0;
  function applyZoom() {
    const s = document.querySelector('.stage');
    if (!s) return;
    s.style.setProperty('--zoom', zoom);
    s.style.setProperty('--panx', panX + 'px');
    s.style.setProperty('--pany', panY + 'px');
    document.body.classList.toggle('zoomed', zoom > 1.001);
    const v = document.getElementById('zoomVal');
    if (v) v.textContent = Math.round(zoom * 100) + '%';
  }
  function setZoom(z) {
    zoom = Math.max(1, Math.min(2.2, +z.toFixed(2)));
    if (zoom === 1) { panX = panY = 0; }
    applyZoom();
  }

  function rescale() {
    const _n = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--n')) || 48;
    const needW = _n * 12 + 48;
    const needH = _n * 6 + 210;          // 舞台 + 标题/工具条
    const k = Math.min(1, (innerWidth - 24) / needW, (innerHeight - 24) / needH);
    document.documentElement.style.setProperty('--fit', k.toFixed(3));
  }
  addEventListener('resize', rescale);


  // ---------- 铺子：订单、铜钱、交付 ----------
  const SAVE_KEY = 'jianzhi_shop_v1', TAB_KEY = 'jianzhi_tab';

  const TEMPLATES = [
    { id: 'o1', who: '李家阿婆', face: 'granny',
      title: '元宵灯花', topic: 1, fold: 1, sim: 0.40, pieces: 2,
      desc: '要一张团花，贴在灯笼上。中间留实，别剪断纸边。',
      note: '注：元宵张灯之俗见《荆楚岁时记》；团花取“圆满”意。',
      reward: 20, paper: { n: 48, name: '中方' } },
    { id: 'o2', who: '绸缎庄东家', face: 'merchant',
      title: '新岁双喜', topic: 2, fold: 1, sim: 0.45, pieces: 2,
      desc: '家里办喜事，要一对双喜。笔画要立得住，别缺胳膊少腿。',
      note: '注：“囍”为民间合体字，婚嫁喜花常见，取“双喜临门”。',
      reward: 30, paper: { n: 36, name: '小方' } },
    { id: 'o3', who: '学塾先生', face: 'scholar',
      title: '回纹窗心', topic: 3, fold: 1, sim: 0.45, holeMin: 0.30, pieces: 2,
      desc: '书斋窗心要回纹，一圈套一圈，间距要匀。',
      note: '注：回纹由陶器和青铜器上的雷纹衍化而来，寓意绵延不断。',
      reward: 40, paper: { n: 36, name: '小方' } },
    { id: 'o4', who: '绣坊绣娘', face: 'girl',
      title: '四瓣团花', topic: 1, fold: 2, sim: 0.45, pieces: 2,
      desc: '要一张四方的团花，四个方向都要一样。记得折两次再剪。',
      note: '注：折两次成四重对称，是团花常见的折法。',
      reward: 50, paper: { n: 48, name: '中方' } },
    { id: 'o5', who: '县衙采办', face: 'official',
      title: '八瓣极繁', topic: 4, fold: 3, sim: 0.55, holeMin: 0.34, pieces: 2,
      desc: '衙门年节要挂细活：折三次，八个方向都得匀，镂空要密。',
      note: '注：八瓣团花折三次成八层，八向均称；为游戏中的进阶花样。',
      reward: 80, paper: { n: 60, name: '大方' } }
  ]
  // ---------- 每日随机委托 ----------
  function rngOf(seed) { let s = seed * 9301 + 49297; return () => (s = (s * 9301 + 49297) % 233280) / 233280; }
  const PAPER_POOL = [{ n: 36, name: '小方' }, { n: 48, name: '中方' }, { n: 60, name: '大方' }];
  function pick(rnd, arr) { return arr[Math.floor(rnd() * arr.length) % arr.length]; }

  function buildDay(day) {
    const big = shopState.rep >= 30;
    const bigIdx = big ? (day * 7) % 3 : -1;
    const rnd = rngOf(day * 71 + 13);
    // 第一天固定“教学三单”：团花→双喜→回纹，难度递进
    if (day === 1) {
      const first = ['o1', 'o2', 'o3'];
      return TEMPLATES.filter(x => first.includes(x.id)).map((x, k) => Object.assign({}, x, {
        id: 'd1-' + (k + 1), repNeed: 0
      }));
    }
    const pool = TEMPLATES.slice();
    const out = [];
    for (let k = 0; k < 3; k++) {
      const idx = Math.floor(rnd() * pool.length) % pool.length;
      const base = pool.splice(idx, 1)[0] || TEMPLATES[k];
      let paper = pick(rnd, PAPER_POOL);
      if (!big && paper.n >= 60) paper = { n: 48, name: '中方' };
      if (k === bigIdx) paper = { n: 60, name: '大方' };
      const bump = 0.85 + rnd() * 0.35;
      out.push(Object.assign({}, base, {
        id: 'd' + day + '-' + (k + 1),
        who: base.who, face: base.face, title: base.title,
        paper: { n: paper.n, name: paper.name },
        reward: Math.round(base.reward * bump / 5) * 5,
        sim: +(Math.max(0.32, Math.min(0.66, base.sim + (rnd() - 0.5) * 0.1))).toFixed(2),
        repNeed: base.repNeed || (base.id === 'o5' ? 40 : base.id === 'o4' ? 20 : 0)
      }));
    }
    return out;
  }

  function ensureDayOrders() {
    const st = shopState;
    if (!Array.isArray(st.orders) || !st.orders.length || st.ordersDay !== st.day) {
      st.orders = buildDay(st.day);
      st.ordersDay = st.day;
      saveShop();
    }
  }
  function orderById(id) { return (shopState.orders || []).find(x => x.id === id); }
;

  const ACHS = [
    { id: 'a1', label: '剪', name: '开张', test: s => s.done.length >= 1,
      k: '剪纸行当里，头一单叫“开张”，要剪个最稳的团花，图个圆圆满满。' },
    { id: 'a2', label: '喜', name: '五单全清', test: s => s.done.length >= 5,
      k: '“囍”是民俗合体字，两个“喜”并置，多用于婚嫁等喜庆场合；笔画相连，取喜气不断之意。' },
    { id: 'a3', label: '巧', name: '一次成型', test: s => s.perfect >= 1,
      k: '老话说“巧手不如熟手”，剪纸讲究一刀到底，中途不停。' },
    { id: 'a4', label: '满', name: '镂空过半', test: s => (s.bestHole || 0) >= 0.5,
      k: '窗花讲“满”：留白要有，但每处留白都得被纹样围住，才不散。' },
    { id: 'a5', label: '断', name: '连而不断', test: s => (s.noBleed || 0) >= 5,
      k: '剪纸的第一条规矩是“连而不断”：纸边是整张的筋骨，剪到边就散了。' },
    { id: 'a6', label: '八', name: '八瓣极繁', test: s => (s.readKnow || []).includes('八瓣'),
      k: '折三次得八层，八个方向都要匀；八瓣极繁是游戏里的进阶花样。' },
    { id: 'a7', label: '星', name: '口碑满堂', test: s => (s.rep || 0) >= 80,
      k: '旧时铺子靠“口碑”接重礼单，名声比铜钱值钱。' },
    { id: 'a8', label: '饰', name: '门面三件', test: s => (s.deco || []).length >= 3,
      k: '年节前铺面要“挂灯、贴对、请门神”，一年一次的讲究。' },
    { id: 'a9', label: '典', name: '通读五款', test: s => (s.readKnow || []).length >= 5,
      k: '花样都有说法：团花取圆、回纹不断头、八瓣向阳——图必有意，意必吉祥。' }
  ];


  // ---------- 文化知识：花样 / 寓意 / 出处 / 剪法 ----------
  const KNOW = [
    { name: '团花', fold: '对折', mean: '团圆圆满',
      src: '团花是剪纸常见的布局形式之一，呈圆形、四面均齐，取“圆”的谐音；岁时节令贴窗、婚嫁喜庆也常用来装饰。',
      how: '四面匀停，中心留实，外圈开花。' },
    { name: '双喜', fold: '对折', mean: '成双成对',
      src: '“囍”由两个“喜”并置而成，寓意成双成对，多用于婚嫁等喜庆场合；剪纸中常让笔画相连，取喜气不断之意。',
      how: '先把“喜”折半刻，展开便是双喜；横画不可断。' },
    { name: '回纹', fold: '对折', mean: '富贵不断头',
      src: '回纹由陶器和青铜器上的雷纹衍化而来，回环反复、延绵不断，民间称“富贵不断头”。',
      how: '一圈套一圈，线与线等距，转角要方。' },
    { name: '四瓣', fold: '折两次', mean: '四方平安',
      src: '方纸折两次得四层，是剪纸常见的折法之一；展开后四方对称，多贴于窗心。',
      how: '折两次，剪一刀出四刀；四向要一样重。' },
    { name: '八瓣', fold: '折三次', mean: '八方向荣',
      src: '折三次成八层，可剪出八向均称的团花；游戏里把进阶花样取名为“八瓣极繁”。',
      how: '折三次，八个方向都要匀；镂空密而不碎。' }
  ];

  function knowOf(o) {
    const nm = TOPICS[o.topic] && TOPICS[o.topic].name;
    const i = KNOW.findIndex(k => k.name === nm);
    return KNOW[i >= 0 ? i : 0];
  }

  // 判决之外的“这一剪”讲解：为什么成这样
  function lessonOf(res, sim, bad, density, loose) {
    if (bad.length) return '断边了 —— 剪纸讲“连而不断”，纸边是整张的筋骨，剪到边就散了。';
    if (loose > 3) return '剪碎了 —— 镂空之间要靠“线”彼此牵住：阳刻留线，阴刻留面，留不住线就成了碎纸。';
    if (loose > 0) return '断了 ' + loose + ' 片 —— 有些镂空没和主体连上，掉了；让每处镂空都挂在一根“筋”上。';
    if (density < 0.12) return '太素了 —— 剪纸的“满”是有讲究的：留白要有，但每处留白都得被纹样围住。';
    if (sim != null && sim < 0.45) return '形不对 —— 折多少层，展开就是几重；先对着“样子”找准一个方向的花，其余几重会自己长出来。';
    return '留线不断、阴阳相生 —— 这正是剪纸的两条老规矩。';
  }


  const DECO = [
    { id: 'd1', name: '红灯笼一对', mark: '灯', price: 30, rep: 1, where: '门面' },
    { id: 'd2', name: '春联一副',   mark: '联', price: 40, rep: 1, where: '门面' },
    { id: 'd3', name: '门神一对',   mark: '神', price: 60, rep: 2, where: '门面' },
    { id: 'd4', name: '手题匾额',   mark: '匾', price: 80, rep: 2, where: '门面' },
    { id: 'd5', name: '案头茶壶',   mark: '壶', price: 35, rep: 1, where: '案头' },
    { id: 'd6', name: '竹帘一幅',   mark: '帘', price: 50, rep: 1, where: '案头' }
  ];
  const REP_REQ = { o4: 20, o5: 40 };

  let shopState = { coins: 12, done: [], works: {}, perfect: 0, cur: null,
                    day: 1, rep: 10, deco: [], today: 0, qsum: 0, refund: 0,
                    bestHole: 0, noBleed: 0, readKnow: [], shelf: [], ending: false, endDay: 0 };
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) Object.assign(shopState, JSON.parse(raw));
  } catch (e) { /* 存档坏了就当新档 */ }
  shopState.cur = null;

  function saveShop() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify({
      coins: shopState.coins, done: shopState.done, works: shopState.works, perfect: shopState.perfect,
      day: shopState.day, rep: shopState.rep, deco: shopState.deco, today: shopState.today,
      qsum: shopState.qsum, refund: shopState.refund,
      bestHole: shopState.bestHole, noBleed: shopState.noBleed, readKnow: shopState.readKnow,
      shelf: shopState.shelf || [], ending: shopState.ending || false, endDay: shopState.endDay || 0,
      orders: shopState.orders || [], ordersDay: shopState.ordersDay || 0
    })); 
      const si = curSlot(); if (si) localStorage.setItem(SLOT_OF(si), localStorage.getItem(SAVE_KEY) || '');
    } catch (e) {}
  }

  const $ = id => document.getElementById(id);
  const FACE_SVG = {
    granny: '<svg viewBox="0 0 44 44"><circle cx="22" cy="19" r="12" fill="#231610"/><path d="M6 44c0-9 7-14 16-14s16 5 16 14z" fill="#231610"/><circle cx="14" cy="10" r="5" fill="#231610"/><circle cx="22" cy="7" r="4.5" fill="#231610"/></svg>',
    merchant: '<svg viewBox="0 0 44 44"><circle cx="22" cy="20" r="11.5" fill="#231610"/><path d="M6 44c0-8.5 7-13 16-13s16 4.5 16 13z" fill="#231610"/><rect x="9" y="6" width="26" height="5" rx="2.5" fill="#231610"/></svg>',
    scholar: '<svg viewBox="0 0 44 44"><circle cx="22" cy="20" r="11" fill="#231610"/><path d="M11 12h22l-2-6H13z" fill="#231610"/><path d="M6 44c0-8.5 7-13 16-13s16 4.5 16 13z" fill="#231610"/></svg>',
    girl: '<svg viewBox="0 0 44 44"><circle cx="22" cy="20" r="11" fill="#231610"/><circle cx="11" cy="14" r="4.5" fill="#231610"/><circle cx="33" cy="14" r="4.5" fill="#231610"/><path d="M7 44c0-8 7-12.5 15-12.5S37 36 37 44z" fill="#231610"/></svg>',
    official: '<svg viewBox="0 0 44 44"><circle cx="22" cy="21" r="11" fill="#231610"/><rect x="10" y="5" width="24" height="6" rx="2" fill="#231610"/><rect x="15" y="1" width="14" height="5" rx="2" fill="#231610"/><path d="M6 44c0-8.5 7-13 16-13s16 4.5 16 13z" fill="#231610"/></svg>'
  };

  function toast(msg, ms = 1800) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('on');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('on'), ms);
  }

  function setTab(name, reloadIfNeeded) {
    const isShop = name === 'shop';
    document.body.classList.toggle('shop', isShop);
    $('tab-shop').classList.toggle('on', isShop);
    $('tab-bench').classList.toggle('on', !isShop);
    try { localStorage.setItem(TAB_KEY, name); } catch (e) {}
    bgmPlay(isShop ? 'shop' : 'bench');
    if (!isShop) { if (reloadIfNeeded && unfolded) location.reload(); }
  }

  function renderCoins() { $('coinNum').textContent = shopState.coins; }

  function renderAch() {
    $('ach').innerHTML = ACHS.map(a =>
      `<div class="b ${a.test(shopState) ? '' : 'off'}" title="${a.name}">${a.label}</div>`).join('');
  }

  function renderQueue() {
    const q = $('queue');
    q.innerHTML = (shopState.orders || []).map(o => {
      const done = shopState.done.includes(o.id);
      const lockRep = repLock(o);
      return `<div class="cust ${done ? 'done' : ''}${lockRep ? ' locked' : ''}">
        <div class="face">${FACE_SVG[o.face] || FACE_SVG.girl}</div>
        <div class="txt">
          <div class="who">${o.who}</div>
          <div class="want">「${o.title}」<span style="font-weight:400;opacity:.72">　${o.paper ? o.paper.n + ' 格 · ' + o.paper.name : ''}</span></div>
          <div class="note">${o.desc}</div>
          <button data-order="${o.id}" ${done || lockRep ? 'disabled' : ''}>${done ? '已交付' : lockRep ? '口碑 ' + lockRep + ' 解锁' : `接 单 · ${o.reward} 文`}</button>
        </div>
      </div>`;
    }).join('');
  }

  function renderShelf() {
    const slots = [];
    (shopState.shelf || []).forEach(it => {
      const pk = it.paper === 'white' ? 'white' : it.paper === 'gold' ? 'gold' : 'red';
      slots.push(`<div class="slot" data-paper="${pk}" title="${it.t}"><img src="${it.src}" alt="${it.t}"></div>`);
    });
    while (slots.length < 6) slots.push('<div class="slot">空</div>');
    $('shelf').innerHTML = slots.slice(0, 6).join('');
  }

  function renderShop() {
    renderCoins(); renderAch(); renderQueue(); renderShelf();
    const d = $('dayNum'), r = $('repNum');
    if (d) d.textContent = shopState.day;
    if (r) r.textContent = shopState.rep;
    const s = document.querySelector('.season');
    if (s) s.textContent = shopState.day >= 7 ? '正月 · 新岁' : shopState.day === 6 ? '除夕 · 守岁' : '腊月 · 备年货';
  }

  function repLock(o) {
    const need = o.repNeed || 0;
    return shopState.rep >= need ? 0 : need;
  }

  function closeDay() {
    if (!shopState.today) { toast('今天还没开张呢'); return; }
    const avg = shopState.qsum / shopState.today;
    const delta = Math.round(avg * 10) - shopState.refund * 2;
    shopState.rep = Math.max(0, Math.min(100, shopState.rep + delta));
    const line = `第 ${shopState.day} 天 · 交 ${shopState.today} 单 · 均分 ${Math.round(avg * 100)}% · 口碑 ${delta >= 0 ? '+' : ''}${delta}`;
    const finishing = shopState.day === 6;          // 第六日打烊：除夜终章
    if (finishing) { shopState.endDay = shopState.day; shopState.ending = true; }
    shopState.day += 1;
    shopState.today = 0; shopState.qsum = 0; shopState.refund = 0;
    ensureDayOrders();
    saveShop(); renderShop();
    if (finishing) { showEnding(); }
    else { bgmEndSting(); toast(line + '　明天见'); }
  }

  // ---------- 终章：除夜 · 灯亮了 ----------
  const END_STORY = [
    '腊月廿三，灶王爷上天；从那天起，红纸铺的灯便一日日亮到了除夜。一张红纸，几番折叠，剪去的是留白，留下的是周全。老辈人讲，剪花要“连而不断”——做人、过日子，也是一个理：该舍的舍，该连的连。',
    '团花取“圆”，回纹取“续”，双喜成双，八瓣向阳。图必有意，意必吉祥。纸上剪出的阴阳，不只是一时好看，更是中国人把日子过成年的法子：把五谷丰登、平安团圆的心愿，都剪进一扇窗里。',
    '今夜守岁，檐下的灯笼、门上的春联、案头的热茶，都添了年味。窗花会旧，红纸会褪，可这门手艺、这份盼头，会在下一个腊月里，被人重新拿起剪刀。愿新岁——纸上生花，人间皆安。'
  ];
  function renderEnding() {
    $('eStory').innerHTML = END_STORY.map(p => `<p>${p}</p>`).join('');
    const gotAch = ACHS.filter(a => a.test(shopState)).length;
    const days = shopState.endDay || Math.min(shopState.day, 6);
    const tone = shopState.rep >= 80 ? '口碑满堂，岁岁生香' : shopState.rep >= 50 ? '门庭若市，手艺渐熟' : '新铺初亮，来年更旺';
    $('eSub').textContent = `从腊月廿三的一叠红纸，到今夜的满街灯火 · ${tone}`;
    const stats = [
      [days, '经营天数'], [(shopState.done || []).length, '交付单数'], [shopState.coins, '铜钱'], [shopState.rep, '口碑'],
      [(shopState.readKnow || []).length + '/5', '花样图鉴'], [gotAch + '/9', '成就'], [(shopState.deco || []).length + '/6', '装饰']
    ];
    $('eStats').innerHTML = stats.map(([v, l]) => `<div class="e-stat"><b>${v}</b><span>${l}</span></div>`).join('');
    const deco = DECO.filter(x => (shopState.deco || []).includes(x.id));
    $('eDeco').innerHTML = deco.length
      ? deco.map(x => `<span class="d"><i>${x.mark}</i>${x.name}</span>`).join('')
      : '<span class="e-empty">门面还素着，一盏新灯、半张红纸，也能把年味亮起来。</span>';
    let items = (shopState.shelf || []).slice(-6).filter(it => it && it.src);
    if (!items.length) {
      items = Object.values(shopState.works || {}).filter(Boolean).slice(-6).map(src => ({ src, t: '窗花' }));
    }
    $('eWall').innerHTML = items.length
      ? items.map(it => `<div class="e-slot" title="${it.t || ''}"><img src="${it.src}" alt="${it.t || '窗花'}"></div>`).join('')
      : '<span class="e-empty">还没有留下窗花。</span>';
  }
  function showEnding() { renderEnding(); $('ending').classList.add('on'); bgmPlay('ending'); }
  function hideEnding() { $('ending').classList.remove('on'); }

  let panelKind = 'ach';
  function renderPanel(kind) {
    panelKind = kind || 'ach';
    const box = $('pBody'); if (!box) return;
    $('pTitle').textContent = panelKind === 'ach' ? '成就' : '门面装饰';
    $('pSub').textContent = panelKind === 'ach'
      ? `已得 ${ACHS.filter(a => a.test(shopState)).length} / ${ACHS.length}`
      : `铜钱 ${shopState.coins} · 口碑 ${shopState.rep}`;
    box.innerHTML = '';
    if (panelKind === 'ach') {
      ACHS.forEach(a => {
        const got = a.test(shopState);
        const d = document.createElement('div');
        d.className = 'kd' + (got ? ' got' : '');
        d.innerHTML = `<div class="seal">${a.label}</div>
          <div class="ki"><b>${a.name}</b><i>${got ? '已得' : '未得'}</i><p>${a.k}</p></div>`;
        box.appendChild(d);
      });
    } else {
      DECO.forEach(x => {
        const own = (shopState.deco || []).indexOf(x.id) >= 0;
        const can = shopState.coins >= x.price;
        const d = document.createElement('div');
        d.className = 'kd' + (own ? ' got' : '');
        d.innerHTML = `<div class="seal">${x.mark}</div>
          <div class="ki"><b>${x.name}</b><i>${x.where} · 口碑 +${x.rep}</i>
          <p>${own ? '已置办' : can ? `价 ${x.price} 文` : `还差 ${x.price - shopState.coins} 文`}</p></div>`;
        if (!own) {
          const b = document.createElement('button');
          b.className = 'ghost'; b.textContent = '置办';
          b.disabled = !can; b.style.marginLeft = 'auto';
          b.onclick = () => {
            if (shopState.coins < x.price) return;
            shopState.coins -= x.price;
            shopState.deco = (shopState.deco || []).concat(x.id);
            shopState.rep = Math.min(100, shopState.rep + x.rep);
            saveShop(); renderPanel('deco'); renderShop(); toast('置办下了：' + x.name);
          };
          d.appendChild(b);
        }
        box.appendChild(d);
      });
    }
    $('panel').classList.add('on');
  }
  function closePanel() { $('panel').classList.remove('on'); }

  // 样子图：把目标纹样按当前折法展开，画成"完成后的窗花"
  function sampleCanvas(topicIdx, fold, size = 108) {
    const T = TOPICS[topicIdx];
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d');
    const cols = N, rows = N;   // 样板直接画整张纸（mask 已是整幅图案），不再左右镜像重复
    const s = size / Math.max(cols, rows);
    const ox = (size - cols * s) / 2, oy = (size - rows * s) / 2;
    g.fillStyle = '#bf2a22';
    g.fillRect(ox, oy, cols * s, rows * s);
    const MK = (T && T.mask) ? T.mask : null;   // 回退：样板用整幅
    if (MK) {
      g.fillStyle = 'rgba(248,238,220,.95)';
      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          if (fold < 2 && c >= N / 2) continue;
          if (!MK(r, c, N)) continue;
          const cells = fold >= 2 ? orbitFor(r, c, fold) : [[r, c]];
          for (const [rr, cc] of cells) {
            g.fillRect(ox + cc * s, oy + rr * s, s + .4, s + .4);

          }
        }
      }
      if (fold < 2) {
        g.save(); g.strokeStyle = 'rgba(255,255,255,.55)'; g.setLineDash([3, 3]);
        g.beginPath(); g.moveTo(ox + (N / 2) * s, oy); g.lineTo(ox + (N / 2) * s, oy + N * s); g.stroke(); g.restore();
      }
    }
    return cv;
  }
  function paintSample(topicIdx, fold) {
    const wrap = $('ocSampleWrap'), cv = $('ocSample');
    const T = TOPICS[topicIdx];
    if (!T || !T.mask) { wrap.classList.add('off'); return; }
    wrap.classList.remove('off');
    const g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(sampleCanvas(topicIdx, fold, cv.width), 0, 0);
  }

  // 缩略图：只画留下来的纸，透明底
  function makeThumb() {
    const res = analyse();
    const S = 5, cv = document.createElement('canvas');
    cv.width = W * S; cv.height = H * S;
    const g = cv.getContext('2d');
    g.fillStyle = '#d8342a';
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const i = r * W + c;
      if (!res.open[i] || res.label[i] !== res.best) continue;
      g.fillRect(c * S, r * S, S, S);
    }
    return cv.toDataURL('image/png');
  }

  let pendingOrder = null;   // 本次展开对应的订单（交付用）

  function applyPaper(o) {
    const p = (o && o.paper) || { n: 48 };
    const n = Math.max(12, Math.min(96, Math.round(+p.n) || 48));   // 36 / 48 / 60 真生效：换纸时 ensurePaper 已 reload，N 随之重建
    document.documentElement.style.setProperty('--n', n);
    document.documentElement.style.setProperty('--grid', String(n));
  if (typeof rescale === 'function') rescale();
    const stage = document.querySelector('.stage');
    if (stage) { stage.style.setProperty('--full', (n * 6) + 'px'); stage.style.setProperty('--half', (n * 6) + 'px');   // 方纸：宽=高=格数×6
      stage.classList.remove('paper-in'); void stage.offsetWidth; stage.classList.add('paper-in'); }
    const tp = p.tex || (o && o.topic === 3 ? 'white' : o && o.topic === 6 ? 'gold' : '');
    const tex = tp === 'white' ? 'paper_white' : tp === 'gold' ? 'paper_gold' : '';
    document.documentElement.style.setProperty('--tex', tex ? `url(assets/img/${tex}.jpg)` : 'none');
    document.body.dataset.paper = tp || 'red';
    let el = document.getElementById('paperTex');
    if (!el) { el = document.createElement('div'); el.id = 'paperTex'; document.querySelector('.stage').appendChild(el); }
    let tag = document.getElementById('paperTag');
    if (!tag) { tag = document.createElement('div'); tag.id = 'paperTag'; document.querySelector('.stage').appendChild(tag); }
    tag.textContent = n + ' 格 · ' + (p.name || '中方纸');
    el.style.opacity = tex ? (tp === 'gold' ? '.34' : '.26') : '0';
  }

  function ensurePaper(o) {
    const p = o.paper || { n: 48, name: '中方' };
    let cur = null;
    try { cur = JSON.parse(localStorage.getItem('jz_paper') || 'null'); } catch (e) {}
    if (cur && +cur.n === p.n) return true;
    try {
      localStorage.setItem('jz_paper', JSON.stringify(p));
      localStorage.setItem('jz_pending', o.id);
    } catch (e) {}
    location.reload();
    return false;
  }

  function startOrder(id) {
    const o = orderById(id);
    if (!o) return;
    if (!ensurePaper(o)) return;
    pendingOrder = o;
    shopState.cur = id;
    applyPaper(o);
    setTab('bench');
    // 先重置纸面：已经展开过就重载（存档里有铺子状态，不会丢进度）
    if (unfolded) { try { localStorage.setItem(TAB_KEY, 'bench'); } catch (e) {} location.reload(); return; }
    foldSeg.children[o.fold - 1].click();
    topicSeg.children[o.topic].click();
    clearAll();
    $('ocTitle').textContent = `接单：${o.who} · ${o.title}`;
    $('ocDesc').textContent = o.desc;
    const pn = (o.paper && o.paper.name) || '中方';
    const pgn = (o.paper && o.paper.n) || 48;
    $('ocDesc').textContent = o.desc + `（纸样：${pn} · ${pgn} 格）`;
    const k = knowOf(o);
    $('ocNote').innerHTML =
      `<b>寓意</b>　${k.mean}　<span class="sep">|</span>　<b>折法</b>　${k.fold}` +
      `<br><b>说法</b>　${k.src}`;
    $('ocDeliver').disabled = true;
    $('orderCard').classList.add('on');
    try { paintSample(o.topic, o.fold); } catch (e) {}
    const tg = document.querySelector('#topic-seg').parentElement;
    tg.style.opacity = '.45';
    tg.style.pointerEvents = 'none';
    tg.title = '接单中：题目由客人指定';
    statusEl.style.color = '#bdb6ac';
    statusEl.innerHTML = `接了<b>${o.who}</b>的活：${o.title} —— ${o.desc}`;
    toast('接单成功，剪好展开再交');
    tutSay(1, '接单了。按住纸面拖动，先随便剪一刀试试。');
  }

  function unlockTopic() {
    const tg = document.querySelector('#topic-seg').parentElement;
    if (tg) { tg.style.opacity = ''; tg.style.pointerEvents = ''; tg.title = '题目：展开后看剪得像不像'; }
  }
  function renderCodex() {
    const box = $('codexCards');
    if (!box) return;
    box.innerHTML = '';
    KNOW.forEach((k, i) => {
      const got = (shopState.readKnow || []).includes(k.name) ||
        (shopState.orders || []).concat(TEMPLATES).some(o => {
          const tp = TOPICS[o.topic] && TOPICS[o.topic].name;
          const nm = tp === '团花' && o.fold >= 2 ? '四瓣' : tp;
          return shopState.done.includes(o.id) && nm === k.name;
        });
      const d = document.createElement('div');
      d.className = 'kd' + (got ? ' got' : '');
      const seal = document.createElement('div');
      seal.className = 'seal';
      seal.textContent = k.name.charAt(0);
      d.appendChild(seal);
      const info = document.createElement('div');
      info.className = 'ki';
      info.innerHTML =
        `<b>${k.name}</b><i>${k.fold} · ${k.mean}</i>` +
        (got ? `<p>${k.src}</p>` : `<p class="lock">还没剪过这一款。剪一单试试。</p>`);
      d.appendChild(info);
      box.appendChild(d);
    });
    $('codex').classList.add('on');
  }
  function closeCodex() { $('codex').classList.remove('on'); }

  function backToShop() {
    unlockTopic();
    if (unfolded) { try { localStorage.setItem(TAB_KEY, 'shop'); } catch (e) {} location.reload(); return; }
    pendingOrder = null;
    shopState.cur = null;
    $('orderCard').classList.remove('on');
    setTab('shop');
    renderShop();
  }

  // 展开后由 report() 调用：算完成度、给铜钱、解锁
  function onReport(info) {
    const o = pendingOrder;
    if (!o) return;
    const { sim, bad, density, loose } = info;
    const simv = sim == null ? 0 : sim;
    const pass = (!o.sim || simv >= o.sim) && bad.length === 0 && loose <= o.pieces &&
                 (!o.holeMin || density >= o.holeMin);
    const q = Math.max(0, Math.min(1,
      0.62 * simv + (bad.length ? 0 : 0.2) + (loose <= 1 ? 0.18 : loose <= 2 ? 0.08 : 0)));
    if (!bad.length) shopState.bestHole = Math.max(shopState.bestHole || 0, density);
    $('ocDeliver').dataset.nobleed = bad.length ? '0' : '1';
    const coin = Math.max(4, Math.round(o.reward * (pass ? 1 : 0.35 + 0.35 * q)));
    const star = pass ? '✓ 收活' : '△ 退回重剪';

    statusEl.innerHTML +=
      `<br><span style="color:${pass ? '#8fd694' : '#ef8f86'}">` +
      `${star}：完成度 ${Math.round(q * 100)}%，可得铜钱 ${coin}</span>` +
      (pass ? '' : `<br><span style="color:#8f887f">客人说：${o.desc}</span>`);

    $('ocDeliver').disabled = false;
    $('ocDeliver').textContent = pass ? `交 付 · +${coin} 文` : `勉强交付 · +${coin} 文`;
    $('ocDeliver').dataset.coin = coin;
    $('ocDeliver').dataset.pass = pass ? '1' : '0';
    $('ocDeliver').dataset.sim = simv.toFixed(3);
  }

  function deliver() {
    const o = pendingOrder;
    if (!o) return;
    const btn = $('ocDeliver');
    const coin = +(btn.dataset.coin || 0);
    if (!coin) return;
    tutDone();
    shopState.coins += coin;
    let thumb = '';
    try { thumb = makeThumb(); shopState.works[o.id] = thumb; } catch (e) {}
    try {
      shopState.shelf = (shopState.shelf || []).slice(-5);
      shopState.shelf.push({ t: o.title, src: thumb, paper: (o.topic === 3 ? 'white' : o.topic === 6 ? 'gold' : 'red') });
    } catch (e) {}
    shopState.today = (shopState.today || 0) + 1;
    shopState.qsum = (shopState.qsum || 0) + (btn.dataset.pass === '1' ? 1 : 0.55);
    if (btn.dataset.pass !== '1') shopState.refund = (shopState.refund || 0) + 1;
    if (!shopState.done.includes(o.id)) shopState.done.push(o.id);
    {
      const tp = TOPICS[o.topic] && TOPICS[o.topic].name;
      const kname = tp === '团花' && o.fold >= 2 ? '四瓣' : tp;
      if (kname && kname !== '自由' && !(shopState.readKnow || []).includes(kname)) {
        shopState.readKnow = shopState.readKnow || [];
        shopState.readKnow.push(kname);   // 图鉴点亮：交付过这一款
      }
    }
    if (+btn.dataset.sim >= 0.8 && +btn.dataset.pass === 1) shopState.perfect++;
    if (btn.dataset.nobleed === '1') shopState.noBleed = (shopState.noBleed || 0) + 1;
    saveShop();
    pendingOrder = null;
    shopState.cur = null;
    btn.disabled = true;
    toast(`交付完成，+${coin} 文`);
    setTimeout(() => {
      $('orderCard').classList.remove('on');
      try { localStorage.setItem(TAB_KEY, 'shop'); } catch (e) {}
      location.reload();
    }, 900);
  }

  // ---------- 新手教程（可跳过） ----------
  const TUT_KEY = 'jz_tut_done';
  let tutStep = 0;
  function tutOn() { try { return !localStorage.getItem(TUT_KEY); } catch (e) { return true; } }
  function tutSay(step, text) {
    if (!tutOn()) return;
    tutStep = step;
    const box = $('coach'), tx = $('coachText');
    if (!box || !tx) return;
    tx.textContent = text;
    box.classList.add('on');
  }
  function tutDone() {
    try { localStorage.setItem(TUT_KEY, '1'); } catch (e) {}
    tutStep = 0;
    const box = $('coach'); if (box) box.classList.remove('on');
  }
  function tutSkip() { tutDone(); }
  function tutCut() { if (tutStep === 1) tutSay(2, '剪好了 —— 点右边「展开纸面」，看看四（八）重对称。'); }
  function tutUnfold() { if (tutStep <= 2) tutSay(3, '这就是展开的样子。回到订单卡，点「交付」交给客人。'); }

  function initShop() {
    renderShop();
    $('tab-shop').addEventListener('click', () => setTab('shop'));
    $('tab-bench').addEventListener('click', () => setTab('bench'));
    $('queue').addEventListener('click', e => {
      const b = e.target.closest('button[data-order]');
      if (b && !b.disabled) startOrder(b.dataset.order);
    });
    $('ocDeliver').addEventListener('click', deliver);
    $('ocBack').addEventListener('click', backToShop);
    $('codexBtn').addEventListener('click', renderCodex);
  // ---- 设置 ----
  function syncVolUI() {
    const r = $('volRange'), v = $('volVal');
    if (!r) return;
    r.value = Math.round(VOL * 100);
    v.textContent = MUTED ? '静音' : Math.round(VOL * 100) + '%';
    $('volMute').textContent = MUTED ? '取消静音' : '静音';
  }
  function openSettings() { syncVolUI(); $('settings').classList.add('on'); }
  window.__openSettings = openSettings;   // 标题页也要能叫起来
  function closeSettings() { $('settings').classList.remove('on'); }
  $('setBtn').addEventListener('click', openSettings);
  $('setClose').addEventListener('click', closeSettings);
  $('settings').addEventListener('click', e => { if (e.target.id === 'settings') closeSettings(); });
  $('volRange').addEventListener('input', e => {
    VOL = Math.max(0, Math.min(1, e.target.value / 100)); MUTED = false; saveVol(); syncVolUI();
    playSfx('ui', { gain: .6 });
  });
  $('volMute').addEventListener('click', () => { MUTED = !MUTED; saveVol(); syncVolUI(); });
  $('toTitle').addEventListener('click', () => {
    try { sessionStorage.removeItem('jz_booted'); } catch (e) {}
    closeSettings(); location.reload();
  });
  $('tutReset').addEventListener('click', () => {
    try { localStorage.removeItem(TUT_KEY); } catch (e) {}
    tutStep = 0;
    closeSettings();               // 设置面板 z-index 300 会盖住教程条(75)，先关掉
    const inBench = !document.body.classList.contains('shop');
    if (inBench && pendingOrder && !unfolded) {
      tutSay(1, '先随便剪一刀 —— 纸已经折好了，你剪的是四分之一。');
      toast('教程已重置：现在从第一刀重新讲。');
    } else {
      toast('教程已重置：下一次接单会从第一刀重新讲。');
    }
  });
  // ---- 自由创作 ----
  function segPick(id, key, cls) {
    const box = $(id);
    box.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      [...box.querySelectorAll('button')].forEach(x => x.classList.toggle('on', x === b));
    });
  }
  segPick('freePaper'); segPick('freeFold'); segPick('freeTopic');
  $('freeBtn').addEventListener('click', () => $('freeMenu').classList.add('on'));
  $('freeClose').addEventListener('click', () => $('freeMenu').classList.remove('on'));
  $('freeMenu').addEventListener('click', e => { if (e.target.id === 'freeMenu') $('freeMenu').classList.remove('on'); });
  $('freeGo').addEventListener('click', () => {
    const paper = $('freePaper').querySelector('.on').dataset.paper;
    const fold = +$('freeFold').querySelector('.on').dataset.fold;
    const topic = +$('freeTopic').querySelector('.on').dataset.topic;
    try { localStorage.setItem('jz_free', JSON.stringify({ paper, fold, topic })); } catch (e) {}
    location.reload();
  });
  // 进自由创作模式（页面加载时若存在 jz_free 则恢复）
  let FREE = null;
  try { const f = localStorage.getItem('jz_free'); if (f) FREE = JSON.parse(f); } catch (e) {}
  if (FREE) {
    document.body.classList.add('free-mode');
    const texMap = { white: 'paper_white', gold: 'paper_gold' };
    document.documentElement.style.setProperty('--tex',
      FREE.paper !== 'red' ? `url(assets/img/${texMap[FREE.paper]}.jpg)` : 'none');
    document.body.dataset.paper = FREE.paper;
    const PAPER_COLOR = { red: ['#c62828', '#8e1616'], white: ['#f2ebe0', '#d8ccb8'], gold: ['#d8a748', '#a9791f'] };
    const pc = PAPER_COLOR[FREE.paper] || PAPER_COLOR.red;
    document.documentElement.style.setProperty('--paper', pc[0]);
    document.documentElement.style.setProperty('--paper-dark', pc[1]);
    let pt = document.getElementById('paperTex');
    if (!pt) { pt = document.createElement('div'); pt.id = 'paperTex'; const st = document.querySelector('.stage'); if (st) st.appendChild(pt); }
    if (pt) {
      pt.style.zIndex = '9';
      pt.style.mixBlendMode = 'multiply';
      pt.style.backgroundSize = '420px 420px';
      pt.style.backgroundImage = FREE.paper !== 'red' ? `url(assets/img/${texMap[FREE.paper]}.jpg)` : 'none';
      pt.style.opacity = FREE.paper === 'red' ? '0' : (FREE.paper === 'gold' ? '.34' : '.26');
    }
    setTab('bench');
    setTimeout(() => {
      const A = window.__yx || {};
      try { if (A.setFold) A.setFold(FREE.fold); } catch (e) {}
      try { if (A.setTopic) A.setTopic(FREE.topic); } catch (e) {}
    }, 150);
    toast('自由创作：纸与折法已按你的选择备好。');
  }
  $('tab-shop').addEventListener('click', () => {
    if (FREE) { try { localStorage.removeItem('jz_free'); } catch (e) {} location.reload(); }
  });
    $('codexClose').addEventListener('click', closeCodex);
    $('codex').addEventListener('click', e => { if (e.target.id === 'codex') closeCodex(); });
    $('closeBtn').addEventListener('click', closeDay);
    ensureDayOrders();
    $('achBtn').addEventListener('click', () => renderPanel('ach'));
    $('decoBtn').addEventListener('click', () => renderPanel('deco'));
    $('pClose').addEventListener('click', closePanel);
    $('panel').addEventListener('click', e => { if (e.target.id === 'panel') closePanel(); });
    $('pTabAch').addEventListener('click', () => renderPanel('ach'));
    $('pTabDeco').addEventListener('click', () => renderPanel('deco'));
    $('coachSkip').addEventListener('click', tutSkip);
    $('zoomIn').addEventListener('click', () => setZoom(zoom + 0.2));
    $('zoomOut').addEventListener('click', () => setZoom(zoom - 0.2));
    $('zoomVal').addEventListener('click', () => setZoom(1));
    window.addEventListener('wheel', e => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setZoom(zoom + (e.deltaY < 0 ? 0.15 : -0.15));
    }, { passive: false });
    setTimeout(applyZoom, 60);
    if (tutOn()) tutSay(1, '先随便剪一刀 —— 纸已经折好了，你剪的是四分之一。');
    $('coachSkip').addEventListener('click', tutSkip);
    let pendingId = null;
    try { pendingId = localStorage.getItem('jz_pending'); localStorage.removeItem('jz_pending'); } catch (e) {}
    let startTab = 'shop';
    try { startTab = localStorage.getItem(TAB_KEY) || 'shop'; } catch (e) {}
    setTab(startTab === 'bench' ? 'bench' : 'shop');
    renderShop();
    if (pendingId) { try { startOrder(pendingId); } catch (e) { console.warn(e); } }
  }

  // ---------- 标题 / 存档 / 开场 ----------
  const SLOT_OF = i => 'jz_slot_' + i;
  const CUR_SLOT = 'jz_slot_cur';
  const readSlot = i => { try { const r = localStorage.getItem(SLOT_OF(i)); return r ? JSON.parse(r) : null; } catch (e) { return null; } };
  const curSlot = () => { try { return +(localStorage.getItem(CUR_SLOT) || 0); } catch (e) { return 0; } };

  // ---------- 快速演示存档：第六日除夕，留一单团花，交付后打烊即入终章 ----------
  function demoThumb(kind) {
    const red = '#bf2a22', cream = '#f8eedc';
    const light = kind === 'hui';
    const bg = light ? '#f2ebe0' : red;
    const ink = light ? red : cream;
    let art = '';
    if (kind === 'xi') {
      art = `<rect x="18" y="16" width="24" height="28" fill="none" stroke="${ink}" stroke-width="4"/>` +
            `<path d="M24 26h12M24 32h12M24 38h12" stroke="${ink}" stroke-width="4"/>`;
    } else if (kind === 'hui') {
      art = `<rect x="14" y="14" width="32" height="32" fill="none" stroke="${ink}" stroke-width="4"/>` +
            `<rect x="22" y="22" width="16" height="16" fill="none" stroke="${ink}" stroke-width="3"/>`;
    } else {
      art = `<circle cx="30" cy="30" r="16" fill="none" stroke="${ink}" stroke-width="4"/>` +
            `<circle cx="30" cy="30" r="5" fill="${ink}"/>` +
            `<circle cx="30" cy="12" r="3" fill="${ink}"/><circle cx="30" cy="48" r="3" fill="${ink}"/>` +
            `<circle cx="12" cy="30" r="3" fill="${ink}"/><circle cx="48" cy="30" r="3" fill="${ink}"/>`;
    }
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><rect width="60" height="60" fill="${bg}"/>${art}</svg>`);
  }

  function loadDemo() {
    shopState.rep = 62;
    const orders = buildDay(6);
    orders[2] = Object.assign({}, TEMPLATES[0], {
      id: 'd6-3', who: '李家阿婆', face: 'granny', title: '元宵灯花', topic: 1, fold: 1,
      sim: 0.40, pieces: 2, reward: 30, paper: { n: 48, name: '中方' }, repNeed: 0
    });
    const tXi = demoThumb('xi'), tHui = demoThumb('hui'), tTuan = demoThumb('tuan');
    const demo = {
      coins: 128, done: ['d1-1', 'd1-2', 'd1-3', 'd2-1', 'd2-2', 'd3-1', 'd4-1', 'd5-1', 'd6-1', 'd6-2'],
      works: { 'd6-1': tTuan, 'd6-2': tXi },
      perfect: 1, cur: null, day: 6, rep: 62, deco: ['d1', 'd2', 'd3'],
      today: 2, qsum: 2, refund: 0, bestHole: 0.52, noBleed: 5,
      readKnow: ['双喜', '回纹', '四瓣', '八瓣'],
      shelf: [
        { t: '回纹窗心', src: tHui, paper: 'white' },
        { t: '新岁双喜', src: tXi, paper: 'red' },
        { t: '四瓣团花', src: tTuan, paper: 'red' }
      ],
      orders, ordersDay: 6,
      ending: false, endDay: 0
    };
    Object.assign(shopState, demo);
    try {
      localStorage.setItem(SLOT_OF(4), JSON.stringify(demo));
      localStorage.setItem(SAVE_KEY, JSON.stringify(demo));
      localStorage.setItem(CUR_SLOT, '4');
      localStorage.setItem(TAB_KEY, 'shop');
      localStorage.setItem('jz_paper', JSON.stringify({ n: 48, name: '中方' }));
      localStorage.setItem(TUT_KEY, '1');
      localStorage.removeItem('jz_free');
      localStorage.removeItem('jz_pending');
      sessionStorage.setItem('jz_booted', '1');
    } catch (e) {}
    location.reload();
  }
  let slotMode = 'load';

  function renderSlots(mode) {
    slotMode = mode;
    $('slotMode').textContent = mode === 'new' ? '选一个格子，覆盖新开' : '选一个格子载入';
    $('slotList').innerHTML = [1, 2, 3].map(i => {
      const d = readSlot(i);
      const info = d
        ? `第 ${d.day || 1} 天 · 铜钱 ${d.coins || 0} · 口碑 ${d.rep || 10} · 已交 ${(d.done || []).length} 单`
        : '空格子';
      return `<div class="slot" data-slot="${i}">
        <b>存 档 ${i}</b><span>${info}</span>
        ${d ? `<button class="ghost" data-act="load">载入</button><button class="ghost" data-act="del">删除</button>`
            : `<button class="ghost" data-act="new">在此新开</button>`}
      </div>`;
    }).join('');
  }

  function openSlots(mode) { renderSlots(mode); $('slots').classList.add('on'); }
  function closeSlots() { $('slots').classList.remove('on'); }

  function enterGame() {
    try { sessionStorage.setItem('jz_booted', '1'); } catch (e) {}
    $('title').classList.remove('on');
    document.body.classList.remove('booting');
  }

  function bootTitle() {
    let booted = false;
    try { booted = sessionStorage.getItem('jz_booted') === '1'; } catch (e) {}
    if (booted) { document.body.classList.remove('booting'); return; }
    document.body.classList.add('booting');
    let d = null; try { d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) {}
    $('tDay').textContent = d ? `第 ${d.day || 1} 天` : '还没开张';
    const endLi = $('tEndLi');
    if (endLi) endLi.style.display = (d && (d.ending || d.endDay)) ? '' : 'none';
    $('title').classList.add('on');
  }

  $('title').addEventListener('click', e => {
    const b = e.target.closest('button[data-t]'); if (!b) return;
    const act = b.dataset.t;
    if (act === 'continue') { enterGame(); if (curSlot()) toast('接着上次的铺子。'); }
    else if (act === 'new') openSlots('new');
    else if (act === 'load') openSlots('load');
    else if (act === 'ending') { showEnding(); }
    else if (act === 'demo') { loadDemo(); }
    else if (act === 'free') { enterGame(); $('freeMenu').classList.add('on'); }
    else if (act === 'settings') { if (window.__openSettings) window.__openSettings(); }
  });

  $('slotClose').addEventListener('click', closeSlots);
  $('slots').addEventListener('click', e => {
    if (e.target.id === 'slots') return closeSlots();
    const btn = e.target.closest('button[data-act]');
    const box = e.target.closest('.slot');
    if (!btn || !box) return;
    const i = +box.dataset.slot, act = btn.dataset.act;
    if (act === 'load') {
      try { localStorage.setItem(SAVE_KEY, localStorage.getItem(SLOT_OF(i)) || ''); localStorage.setItem(CUR_SLOT, String(i)); } catch (e) {}
      try { sessionStorage.setItem('jz_booted', '1'); } catch (e) {}
      location.reload();
    } else if (act === 'del') {
      try { localStorage.removeItem(SLOT_OF(i)); } catch (e) {}
      if (curSlot() === i) { try { localStorage.removeItem(CUR_SLOT); } catch (e) {} }
      renderSlots(slotMode);
    } else if (act === 'new') {
      try {
        localStorage.removeItem(SAVE_KEY); localStorage.removeItem(TAB_KEY);
        localStorage.setItem(CUR_SLOT, String(i)); localStorage.removeItem(SLOT_OF(i));
      } catch (e) {}
      closeSlots();
      $('title').classList.remove('on');
      $('intro').classList.add('on');
    }
  });
  $('intro').addEventListener('click', () => {
    try { sessionStorage.setItem('jz_booted', '1'); } catch (e) {}
    location.reload();
  });

  // ---------- 终章按钮 ----------
  $('eCont').addEventListener('click', () => {
    const fromTitle = $('title').classList.contains('on');
    hideEnding();
    if (fromTitle) enterGame();
    setTab('shop'); renderShop();
    toast('继续经营。');
  });
  $('eTitle').addEventListener('click', () => {
    hideEnding();
    if ($('title').classList.contains('on')) { bgmPlay('title'); }
    else { try { sessionStorage.removeItem('jz_booted'); } catch (e) {} location.reload(); }
  });
  $('eNew').addEventListener('click', () => {
    hideEnding();
    try { sessionStorage.removeItem('jz_booted'); } catch (e) {}
    bootTitle();
    bgmPlay('title');
    openSlots('new');
  });

  // 打烊/回铺子时就写进当前格子；设置里也能回主菜单
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSlots(); });

  // ---------- 启动 ----------
  build();
  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);
  addEventListener('contextmenu', e => { if (!unfolded) e.preventDefault(); });
  rescale();
  initShop();
  bootTitle();
  preloadSfx();
  bgmPlay(document.body.classList.contains('booting') ? 'title'
        : (document.body.classList.contains('shop') ? 'shop' : 'bench'));
  // 调试入口：便于自动化检查（不影响玩法）
  window.__bgmState = () => ({ cur: bgmCur, src: bgmEl.src.split('/').pop(), paused: bgmEl.paused, vol: +bgmEl.volume.toFixed(2), rs: bgmEl.readyState, dur: +(bgmEl.duration || 0).toFixed(1) });
  window.__yx = { N, cut, idx, paintAt, analyse, unfold: unfoldPaper, clearAll, report,
                  setTopic: i => { topicSeg.children[i].click(); }, getTopic: () => topic,
                  setLevel: i => { levelSeg.children[i + 1].click(); }, getLevel: () => levelNow,
                  setFold: v => { foldSeg.children[v - 1].click(); }, getFold: () => foldCount,
                  exportPNG,
                  edgeBreaks, topicMask,
                  shop: { orders: () => (shopState.orders || []), state: () => shopState, start: startOrder, closeDay,
                          deliver: () => deliver(), tab: setTab, render: renderShop, ending: showEnding } };
  statusEl.innerHTML = '<span style="color:#8f887f">剪完点「展开纸面」—— 纸会从中间翻开，看阴阳是否相连。</span>';
})();
