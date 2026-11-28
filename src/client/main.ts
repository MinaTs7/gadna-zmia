import { ABILITY_DEFINITIONS, ABILITY_TYPES, SKINS, massToLength } from '../shared/constants.js';
import type { ActiveAbilities, DeathSummary, KillFeedEntry } from '../shared/protocol.js';
import { NetworkClient } from './network.js';
import { GameRenderer } from './renderer.js';

// DOM references
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hud = document.getElementById('hud') as HTMLDivElement;
const hudLength = document.getElementById('hud-length') as HTMLElement;
const hudRank = document.getElementById('hud-rank') as HTMLElement;
const hudKills = document.getElementById('hud-kills') as HTMLElement;
const abilityHud = document.getElementById('ability-hud') as HTMLDivElement;
const hudOnline = document.getElementById('hud-online') as HTMLElement;
const hudPing = document.getElementById('hud-ping') as HTMLElement;
const leaderboardList = document.getElementById('leaderboard-list') as HTMLOListElement;
const killFeedList = document.getElementById('kill-feed') as HTMLUListElement;

const lobbyDialog = document.getElementById('lobby-dialog') as HTMLDialogElement;
const lobbyForm = document.getElementById('lobby-form') as HTMLFormElement;
const nicknameInput = document.getElementById('nickname-input') as HTMLInputElement;
const skinGrid = document.getElementById('skin-grid') as HTMLDivElement;
const playBtn = document.getElementById('play-btn') as HTMLButtonElement;
const connectionStatus = document.getElementById('connection-status') as HTMLDivElement;
const connectionText = document.getElementById('connection-text') as HTMLSpanElement;

const gameoverDialog = document.getElementById('gameover-dialog') as HTMLDialogElement;
const gameoverReason = document.getElementById('gameover-reason') as HTMLParagraphElement;
const goLength = document.getElementById('go-length') as HTMLElement;
const goRank = document.getElementById('go-rank') as HTMLElement;
const goKills = document.getElementById('go-kills') as HTMLElement;
const goTime = document.getElementById('go-time') as HTMLElement;
const respawnBtn = document.getElementById('respawn-btn') as HTMLButtonElement;
const changeSkinBtn = document.getElementById('change-skin-btn') as HTMLButtonElement;

// Prevent Esc from dismissing mandatory lobby/gameover modals without a choice
for (const dialog of [lobbyDialog, gameoverDialog]) {
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
  });
}

// Persisted player preferences
const savedName = localStorage.getItem('slither_name') || '';
let selectedSkinId = localStorage.getItem('slither_skin') || SKINS[0].id;
if (!SKINS.some((s) => s.id === selectedSkinId)) {
  selectedSkinId = SKINS[0].id;
}
nicknameInput.value = savedName;

// Render skin selector swatches
function renderSkinPicker(): void {
  skinGrid.innerHTML = '';
  for (const skin of SKINS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'skin-btn';
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(skin.id === selectedSkinId));

    const swatch = document.createElement('span');
    swatch.className = 'skin-swatch';
    swatch.style.background = `linear-gradient(90deg, ${skin.colors.join(', ')})`;

    const label = document.createElement('span');
    label.className = 'skin-label';
    label.textContent = skin.name;

    btn.append(swatch, label);
    btn.addEventListener('click', () => {
      selectedSkinId = skin.id;
      localStorage.setItem('slither_skin', selectedSkinId);
      for (const child of skinGrid.children) {
        child.setAttribute('aria-checked', String(child === btn));
      }
    });
    skinGrid.appendChild(btn);
  }
}
renderSkinPicker();

// Game state & input tracking
let isPlaying = false;
let targetAngle = 0;
let pointerBoost = false;
let keyBoost = false;
let lastInputSentAt = 0;

let myId: string | null = null;

const renderer = new GameRenderer(canvas);

// Kill feed: newest entry on top, capped and auto-expiring
const KILL_FEED_MAX = 5;
const KILL_FEED_TTL_MS = 6000;
const KILL_FEED_FADE_MS = 400;

function feedName(id: string | null, name: string): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = id !== null && id === myId ? 'kf-name kf-you' : 'kf-name';
  span.textContent = id !== null && id === myId ? 'You' : name;
  return span;
}

function addKillFeedEntry(entry: KillFeedEntry): void {
  const li = document.createElement('li');
  li.className = 'kf-item';
  if (myId !== null && entry.killerId === myId) li.classList.add('kf-self-kill');
  else if (myId !== null && entry.victimId === myId) li.classList.add('kf-self-death');

  const action = document.createElement('span');
  action.className = 'kf-action';

  if (entry.killerName !== null) {
    action.textContent = 'eliminated';
    li.append(feedName(entry.killerId, entry.killerName), action, feedName(entry.victimId, entry.victimName));
  } else {
    action.textContent = 'hit the wall';
    li.append(feedName(entry.victimId, entry.victimName), action);
  }

  const length = document.createElement('span');
  length.className = 'kf-length';
  length.textContent = String(entry.victimLength);
  li.append(length);

  killFeedList.prepend(li);
  while (killFeedList.children.length > KILL_FEED_MAX) {
    killFeedList.lastElementChild?.remove();
  }

  window.setTimeout(() => {
    li.classList.add('kf-fade');
    window.setTimeout(() => li.remove(), KILL_FEED_FADE_MS);
  }, KILL_FEED_TTL_MS);
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function showGameOver(summary: DeathSummary): void {
  isPlaying = false;
  pointerBoost = false;
  keyBoost = false;
  abilityHud.innerHTML = '';
  hud.classList.add('hidden');

  gameoverReason.textContent =
    summary.killedBy === 'Arena Wall'
      ? 'You hit the arena boundary'
      : `Eliminated by ${summary.killedBy}`;
  goLength.textContent = String(summary.finalLength);
  goRank.textContent = `#${summary.bestRank}`;
  goKills.textContent = String(summary.kills);
  goTime.textContent = formatDuration(summary.survivalSeconds);

  if (lobbyDialog.open) lobbyDialog.close();
  if (!gameoverDialog.open) gameoverDialog.showModal();
}

const network = new NetworkClient({
  onConnect: () => {
    connectionStatus.className = 'status-pill connected';
    connectionText.textContent = 'Connected to arena';
    playBtn.disabled = false;
  },
  onDisconnect: () => {
    connectionStatus.className = 'status-pill disconnected';
    connectionText.textContent = 'Reconnecting…';
    playBtn.disabled = true;
    if (isPlaying) {
      isPlaying = false;
      abilityHud.innerHTML = '';
      hud.classList.add('hidden');
      if (!lobbyDialog.open && !gameoverDialog.open) {
        lobbyDialog.showModal();
      }
    }
  },
  onWelcome: (id, worldRadius) => {
    myId = id;
    renderer.setWorldRadius(worldRadius);
  },
  onDead: (summary) => {
    showGameOver(summary);
  },
  onKillFeed: (entry) => {
    addKillFeedEntry(entry);
  },
  onPing: (ms) => {
    hudPing.textContent = `${ms} ms`;
  },
});

function startGame(): void {
  if (!network.isConnected()) return;
  const name = nicknameInput.value.trim() || 'Player';
  localStorage.setItem('slither_name', name);
  localStorage.setItem('slither_skin', selectedSkinId);

  if (lobbyDialog.open) lobbyDialog.close();
  if (gameoverDialog.open) gameoverDialog.close();

  isPlaying = true;
  hud.classList.remove('hidden');
  network.sendJoin(name, selectedSkinId);
}

lobbyForm.addEventListener('submit', (e) => {
  e.preventDefault();
  startGame();
});

respawnBtn.addEventListener('click', () => {
  startGame();
});

changeSkinBtn.addEventListener('click', () => {
  if (gameoverDialog.open) gameoverDialog.close();
  if (!lobbyDialog.open) lobbyDialog.showModal();
});

// Input listeners (mouse, touch, keyboard)
function updateAngleFromPointer(clientX: number, clientY: number): void {
  const dx = clientX - window.innerWidth / 2;
  const dy = clientY - window.innerHeight / 2;
  if (dx * dx + dy * dy > 16) {
    targetAngle = Math.atan2(dy, dx);
  }
}

window.addEventListener('pointermove', (e) => {
  if (!isPlaying) return;
  updateAngleFromPointer(e.clientX, e.clientY);
});

window.addEventListener('pointerdown', (e) => {
  if (!isPlaying) return;
  if (e.button === 0 || e.pointerType === 'touch') {
    updateAngleFromPointer(e.clientX, e.clientY);
    pointerBoost = true;
  }
});

window.addEventListener('pointerup', () => {
  pointerBoost = false;
});

window.addEventListener('blur', () => {
  pointerBoost = false;
  keyBoost = false;
});

window.addEventListener('keydown', (e) => {
  if (!isPlaying) return;
  if (e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') {
    e.preventDefault();
    keyBoost = true;
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') {
    keyBoost = false;
  }
});

window.addEventListener('resize', () => {
  renderer.resize();
});

// Render & HUD update loop
let lastHudTick = -1;

function renderAbilityHud(abilities: ActiveAbilities | undefined): void {
  abilityHud.innerHTML = '';
  if (!abilities) return;

  for (const type of ABILITY_TYPES) {
    const remaining = abilities[type];
    if (!remaining || remaining <= 0) continue;

    const def = ABILITY_DEFINITIONS[type];
    const pct = Math.max(0, Math.min(100, (remaining / def.duration) * 100));

    const pill = document.createElement('div');
    pill.className = 'ability-pill';
    pill.style.setProperty('--ability-color', def.color);

    const header = document.createElement('div');
    header.className = 'ability-pill-header';
    pill.title = def.description;

    const name = document.createElement('span');
    name.className = 'ability-pill-name';
    name.textContent = def.label;

    const timer = document.createElement('span');
    timer.className = 'ability-pill-timer';
    timer.textContent = `${remaining.toFixed(1)}s`;

    const bar = document.createElement('div');
    bar.className = 'ability-pill-bar';

    const fill = document.createElement('div');
    fill.className = 'ability-pill-fill';
    fill.style.width = `${pct}%`;

    header.append(name, timer);
    bar.appendChild(fill);
    pill.append(header, bar);
    abilityHud.appendChild(pill);
  }
}

function frame(now: number): void {
  const state = network.getInterpolatedState(now);
  renderer.render(state, now);

  if (isPlaying && now - lastInputSentAt >= 33) {
    lastInputSentAt = now;
    network.sendInput(targetAngle, pointerBoost || keyBoost);
  }

  // Update DOM HUD only when a new server tick arrives
  if (state && state.tick !== lastHudTick) {
    lastHudTick = state.tick;

    const selfSnake = state.selfId
      ? state.snakes.find((s) => s.id === state.selfId)
      : undefined;

    if (selfSnake) {
      hudLength.textContent = String(massToLength(selfSnake.mass));
      hudRank.textContent = `${state.selfRank || '-'} / ${state.totalSnakes}`;
      hudKills.textContent = String(state.selfKills);
      renderAbilityHud(selfSnake.abilities);
    } else {
      renderAbilityHud(undefined);
    }

    hudOnline.textContent = `${state.playerCount} ${state.playerCount === 1 ? 'player' : 'players'}`;

    leaderboardList.innerHTML = '';
    for (let i = 0; i < state.leaderboard.length; i++) {
      const entry = state.leaderboard[i];
      const li = document.createElement('li');
      if (entry.id === state.selfId) {
        li.className = 'is-self';
      }

      const nameSpan = document.createElement('span');
      nameSpan.className = 'lb-name';
      nameSpan.textContent = `${i + 1}. ${entry.name}`;

      const scoreSpan = document.createElement('span');
      scoreSpan.className = 'lb-score';
      scoreSpan.textContent = String(entry.length);

      li.append(nameSpan, scoreSpan);
      leaderboardList.appendChild(li);
    }
  }

  requestAnimationFrame(frame);
}

// Boot
lobbyDialog.showModal();
network.connect();
requestAnimationFrame(frame);
