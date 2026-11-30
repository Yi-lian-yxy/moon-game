(function () {
  'use strict';

  var EMOJIS = ['🍎', '🍊', '🍋', '🍉', '🍇', '🍓', '🍒', '🍑'];
  var CARD_W = 48;
  var CARD_H = 56;
  var GAP_X = 50;
  var GAP_Y = 58;
  var SLOT_MAX = 7;

  var LEVELS = [
    {
      name: '第一关',
      hint: '热身局',
      types: 6,
      layers: [
        { cols: 4, rows: 4 },
        { cols: 3, rows: 3 },
        { cols: 2, rows: 2 },
        { cols: 1, rows: 1 }
      ]
    },
    {
      name: '第二关',
      hint: '地狱难度',
      types: 8,
      layers: [
        { cols: 6, rows: 6 },
        { cols: 5, rows: 5 },
        { cols: 4, rows: 4 },
        { cols: 3, rows: 3 },
        { cols: 2, rows: 2 },
        { cols: 1, rows: 1 }
      ]
    }
  ];

  var boardEl = document.getElementById('board');
  var boardWrapper = document.getElementById('boardWrapper');
  var slotEl = document.getElementById('slot');
  var levelNameEl = document.getElementById('levelName');
  var levelHintEl = document.getElementById('levelHint');
  var shuffleBtn = document.getElementById('shuffleBtn');
  var undoBtn = document.getElementById('undoBtn');
  var removeBtn = document.getElementById('removeBtn');
  var shuffleCountEl = document.getElementById('shuffleCount');
  var undoCountEl = document.getElementById('undoCount');
  var removeCountEl = document.getElementById('removeCount');
  var overlay = document.getElementById('overlay');
  var dialogEmoji = document.getElementById('dialogEmoji');
  var dialogTitle = document.getElementById('dialogTitle');
  var dialogText = document.getElementById('dialogText');
  var dialogBtn = document.getElementById('dialogBtn');
  var toastEl = document.getElementById('toast');

  var cards = [];
  var slot = [];
  var history = [];
  var props = { shuffle: 2, undo: 3, remove: 1 };
  var levelIndex = 0;
  var status = 'idle';
  var busy = false;
  var toastTimer = null;
  var audioCtx = null;

  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function beep(freq, duration) {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch (e) { /* 音频不可用时静默 */ }
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('show');
    }, 1400);
  }

  function buildLevel(cfg) {
    var maxCols = Math.max.apply(null, cfg.layers.map(function (l) { return l.cols; }));
    var maxRows = Math.max.apply(null, cfg.layers.map(function (l) { return l.rows; }));
    var boardW = maxCols * GAP_X + 24;
    var boardH = maxRows * GAP_Y + 24;
    var positions = [];

    cfg.layers.forEach(function (layerCfg, layerIdx) {
      var offsetX = (boardW - layerCfg.cols * GAP_X) / 2 + layerIdx * 4;
      var offsetY = (boardH - layerCfg.rows * GAP_Y) / 2 + layerIdx * 4;
      for (var r = 0; r < layerCfg.rows; r++) {
        for (var c = 0; c < layerCfg.cols; c++) {
          positions.push({
            x: Math.round(offsetX + c * GAP_X + (Math.random() - 0.5) * 6),
            y: Math.round(offsetY + r * GAP_Y + (Math.random() - 0.5) * 6),
            layer: layerIdx
          });
        }
      }
    });

    var total = positions.length - (positions.length % 3);
    positions = positions.slice(0, total);

    var cards = positions.map(function (pos, i) {
      return {
        id: i,
        x: pos.x,
        y: pos.y,
        layer: pos.layer,
        type: '',
        removed: false
      };
    });

    // 逐张推导可点击顺序，每 3 张分配同一图案，保证存在通关路径
    var pending = cards.slice();
    var order = [];
    while (pending.length > 0) {
      var available = pending.filter(function (c) {
        return !pending.some(function (o) {
          if (o === c || o.layer <= c.layer) return false;
          return Math.abs((o.x + CARD_W / 2) - (c.x + CARD_W / 2)) < CARD_W * 0.62 &&
                 Math.abs((o.y + CARD_H / 2) - (c.y + CARD_H / 2)) < CARD_H * 0.62;
        });
      });
      if (available.length === 0) available = pending.slice();
      var pick = available[Math.floor(Math.random() * available.length)];
      order.push(pick);
      pending = pending.filter(function (c) { return c !== pick; });
    }
    order.forEach(function (c, i) {
      c.type = EMOJIS[Math.floor(i / 3) % cfg.types];
    });

    return {
      width: boardW,
      height: boardH,
      cards: cards
    };
  }

  function isBlocked(card) {
    if (card.removed) return false;
    var cx = card.x + CARD_W / 2;
    var cy = card.y + CARD_H / 2;
    for (var i = 0; i < cards.length; i++) {
      var other = cards[i];
      if (other === card || other.removed || other.layer <= card.layer) continue;
      var ox = other.x + CARD_W / 2;
      var oy = other.y + CARD_H / 2;
      if (Math.abs(ox - cx) < CARD_W * 0.62 && Math.abs(oy - cy) < CARD_H * 0.62) {
        return true;
      }
    }
    return false;
  }

  function renderBoard() {
    boardEl.innerHTML = '';

    cards.forEach(function (card) {
      if (card.removed) return;
      var el = document.createElement('div');
      var blocked = isBlocked(card);
      el.className = 'card' + (blocked ? ' blocked' : '');
      el.style.left = card.x + 'px';
      el.style.top = card.y + 'px';
      el.style.zIndex = String(card.layer + 1);
      el.textContent = card.type;
      if (!blocked && status === 'playing') {
        el.addEventListener('click', function () { onCardClick(card); });
      }
      boardEl.appendChild(el);
    });
  }

  function renderSlot() {
    slotEl.innerHTML = '';
    for (var i = 0; i < SLOT_MAX; i++) {
      var cell = document.createElement('div');
      cell.className = 'slot-cell';
      if (slot[i]) {
        cell.textContent = slot[i].type;
        cell.classList.add('filled');
      }
      slotEl.appendChild(cell);
    }
  }

  function renderProps() {
    shuffleCountEl.textContent = String(props.shuffle);
    undoCountEl.textContent = String(props.undo);
    removeCountEl.textContent = String(props.remove);
    shuffleBtn.disabled = props.shuffle <= 0 || status !== 'playing';
    undoBtn.disabled = props.undo <= 0 || history.length === 0 || status !== 'playing';
    removeBtn.disabled = props.remove <= 0 || slot.length === 0 || status !== 'playing';
  }

  function render() {
    renderBoard();
    renderSlot();
    renderProps();
  }

  function snapshot() {
    history.push({
      cards: cards.map(function (c) { return { removed: c.removed, type: c.type, layer: c.layer, x: c.x, y: c.y }; }),
      slot: slot.map(function (c) { return c.id; })
    });
    if (history.length > 20) history.shift();
  }

  function sortSlot() {
    slot.sort(function (a, b) {
      var ia = EMOJIS.indexOf(a.type);
      var ib = EMOJIS.indexOf(b.type);
      return ia - ib;
    });
  }

  function resolveMatches() {
    var matched = false;
    var changed = true;
    while (changed) {
      changed = false;
      var i = 0;
      while (i + 2 < slot.length) {
        if (slot[i].type === slot[i + 1].type && slot[i].type === slot[i + 2].type) {
          slot.splice(i, 3);
          matched = true;
          changed = true;
          beep(760, 0.12);
        } else {
          i++;
        }
      }
    }
    return matched;
  }

  function onCardClick(card) {
    if (busy || status !== 'playing' || card.removed || isBlocked(card)) return;
    if (slot.length >= SLOT_MAX) return;

    snapshot();
    card.removed = true;
    slot.push(card);
    sortSlot();
    beep(420, 0.06);

    var matched = resolveMatches();
    render();

    if (matched && slot.length === 0 && cards.every(function (c) { return c.removed; })) {
      win();
      return;
    }
    if (slot.length >= SLOT_MAX) lose();
  }

  function useShuffle() {
    if (busy || props.shuffle <= 0 || status !== 'playing') return;
    var remaining = cards.filter(function (c) { return !c.removed; });
    if (remaining.length < 3) return;
    snapshot();
    var types = remaining.map(function (c) { return c.type; });
    shuffle(types);
    remaining.forEach(function (c, i) { c.type = types[i]; });
    props.shuffle--;
    beep(520, 0.1);
    toast('已洗牌');
    render();
  }

  function useUndo() {
    if (busy || props.undo <= 0 || history.length === 0 || status !== 'playing') return;
    var snap = history.pop();
    snap.cards.forEach(function (s, i) {
      cards[i].removed = s.removed;
      cards[i].type = s.type;
      cards[i].layer = s.layer;
      cards[i].x = s.x;
      cards[i].y = s.y;
    });
    slot = snap.slot.map(function (id) { return cards[id]; });
    props.undo--;
    beep(360, 0.1);
    toast('已撤销一步');
    render();
  }

  function useRemove() {
    if (busy || props.remove <= 0 || slot.length === 0 || status !== 'playing') return;
    snapshot();
    var picked = slot.slice(0, 3);
    slot = slot.slice(3);
    var maxLayer = 0;
    cards.forEach(function (c) { if (!c.removed && c.layer > maxLayer) maxLayer = c.layer; });
    picked.forEach(function (card, i) {
      card.removed = false;
      card.layer = maxLayer + 1;
      card.x = Math.round(boardEl.clientWidth / 2 - CARD_W / 2 + (i - 1) * 30);
      card.y = 4;
    });
    props.remove--;
    beep(620, 0.12);
    toast('已移出 3 张');
    render();
  }

  function showDialog(emoji, title, text, btnText, action) {
    dialogEmoji.textContent = emoji;
    dialogTitle.textContent = title;
    dialogText.textContent = text;
    dialogBtn.textContent = btnText;
    dialogBtn.onclick = action;
    overlay.classList.remove('hidden');
  }

  function hideDialog() {
    overlay.classList.add('hidden');
  }

  function loadLevel(index) {
    levelIndex = index;
    var cfg = LEVELS[index];
    var data = buildLevel(cfg);
    cards = data.cards;
    slot = [];
    history = [];
    props = { shuffle: 2, undo: 3, remove: 1 };
    status = 'idle';
    busy = false;
    levelNameEl.textContent = cfg.name;
    levelHintEl.textContent = cfg.hint;
    boardEl.style.width = data.width + 'px';
    boardEl.style.height = data.height + 'px';

    var scale = Math.min(1, (boardWrapper.parentElement.clientWidth - 36) / data.width);
    boardEl.style.transform = 'scale(' + scale + ')';
    boardWrapper.style.width = Math.round(data.width * scale) + 'px';
    boardWrapper.style.height = Math.round(data.height * scale) + 'px';

    render();
    showDialog('🐑', cfg.name, '点击未被遮挡的卡牌放入槽位，三张相同自动消除', '开始游戏', function () {
      status = 'playing';
      hideDialog();
      render();
    });
  }

  function win() {
    status = 'win';
    busy = true;
    render();
    beep(880, 0.2);
    setTimeout(function () { beep(1040, 0.25); }, 180);

    if (levelIndex + 1 < LEVELS.length) {
      showDialog('🎉', '过关！', '恭喜通过' + LEVELS[levelIndex].name + '，下一关更刺激', '挑战第二关', function () {
        loadLevel(levelIndex + 1);
      });
    } else {
      showDialog('🏆', '全部通关！', '两关都过了，实力选手', '再玩一次', function () {
        loadLevel(0);
      });
    }
  }

  function lose() {
    status = 'lose';
    busy = true;
    render();
    beep(220, 0.3);
    showDialog('😵', '槽位满了', '没凑齐三张相同的牌，再来一次？', '重新挑战', function () {
      loadLevel(levelIndex);
    });
  }

  shuffleBtn.addEventListener('click', useShuffle);
  undoBtn.addEventListener('click', useUndo);
  removeBtn.addEventListener('click', useRemove);
  window.addEventListener('resize', function () {
    if (!cards.length) return;
    var width = parseFloat(boardEl.style.width);
    var scale = Math.min(1, (boardWrapper.parentElement.clientWidth - 36) / width);
    boardEl.style.transform = 'scale(' + scale + ')';
    boardWrapper.style.width = Math.round(width * scale) + 'px';
    boardWrapper.style.height = Math.round(parseFloat(boardEl.style.height) * scale) + 'px';
  });

  loadLevel(0);
})();
