import { CONTENT } from './content.js';

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const ui = {
  menuOverlay: document.getElementById('menuOverlay'),
  lockerPanel: document.getElementById('lockerPanel'),
  playButton: document.getElementById('playButton'),
  lockerToggle: document.getElementById('lockerToggle'),
  lockerClose: document.getElementById('lockerClose'),
  connectButton: document.getElementById('connectButton'),
  statusText: document.getElementById('statusText'),
  populationBadge: document.getElementById('populationBadge'),
  healthValue: document.getElementById('healthValue'),
  shieldValue: document.getElementById('shieldValue'),
  ammoValue: document.getElementById('ammoValue'),
  woodValue: document.getElementById('woodValue'),
  playersValue: document.getElementById('playersValue'),
  selectedBuildLabel: document.getElementById('selectedBuildLabel'),
  eventFeed: document.getElementById('eventFeed'),
  skinList: document.getElementById('skinList'),
  pickaxeList: document.getElementById('pickaxeList'),
  buildList: document.getElementById('buildList'),
};

const input = {
  up: false,
  down: false,
  left: false,
  right: false,
  shooting: false,
  angle: 0,
  build: false,
  requestedMode: 'solo',
};

const locker = {
  skinId: CONTENT.cosmetics.skins[0].id,
  pickaxeId: CONTENT.cosmetics.pickaxes[0].id,
  buildId: CONTENT.buildingPieces[0].id,
};

const state = {
  events: null,
  connected: false,
  playerId: null,
  serverState: null,
  feed: [],
};

const pointer = { x: canvas.width / 2, y: canvas.height / 2 };

function connect() {
  disconnect(true);
  state.connected = false;
  state.playerId = null;
  state.serverState = null;
  ui.statusText.textContent = 'Connecting...';

  fetch('/api/join', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: input.requestedMode }),
  })
    .then((response) => response.json())
    .then((payload) => {
      state.playerId = payload.playerId;
      state.feed = [payload.message];
      state.connected = true;
      ui.statusText.textContent = 'Connected to multiplayer server';
      renderLocker();
      sendLocker();

      const events = new EventSource(`/api/events?playerId=${payload.playerId}`);
      state.events = events;
      events.onmessage = (event) => {
        const nextState = JSON.parse(event.data);
        if (nextState.type === 'state') {
          state.serverState = nextState;
          state.feed = nextState.feed;
          updateHud();
          updateEventFeed();
        }
      };
      events.onerror = () => {
        ui.statusText.textContent = 'Connection dropped - press reconnect';
      };
    })
    .catch(() => {
      ui.statusText.textContent = 'Unable to join server';
    });
}

function disconnect(notifyServer = true) {
  if (notifyServer && state.playerId) {
    fetch('/api/disconnect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: state.playerId }),
      keepalive: true,
    }).catch(() => {});
  }
  if (state.events) {
    state.events.close();
    state.events = null;
  }
}

function send(type, payload = {}) {
  if (!state.connected || !state.playerId) return;
  fetch(`/api/${type}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ playerId: state.playerId, ...payload }),
  }).catch(() => {});
}
function sendInput() {
  send('input', { input });
}

function sendLocker() {
  send('locker', locker);
}

function toggleLocker(force) {
  const shouldOpen = typeof force === 'boolean' ? force : ui.lockerPanel.classList.contains('hidden');
  ui.lockerPanel.classList.toggle('hidden', !shouldOpen);
}

function renderLocker() {
  renderLockerList(ui.skinList, CONTENT.cosmetics.skins, locker.skinId, (skin) => {
    locker.skinId = skin.id;
    sendLocker();
    renderLocker();
  }, (skin) => `${skin.name} · default starter skin`);

  renderLockerList(ui.pickaxeList, CONTENT.cosmetics.pickaxes, locker.pickaxeId, (pickaxe) => {
    locker.pickaxeId = pickaxe.id;
    sendLocker();
    renderLocker();
  }, (pickaxe) => `${pickaxe.name} · default starter tool`);

  renderLockerList(ui.buildList, CONTENT.buildingPieces, locker.buildId, (piece) => {
    locker.buildId = piece.id;
    ui.selectedBuildLabel.textContent = piece.name;
    sendLocker();
    renderLocker();
  }, (piece) => `${piece.name} · ${piece.cost} wood · ${piece.health} hp`);
}

function renderLockerList(container, items, selectedId, onSelect, subtitle) {
  container.innerHTML = '';
  for (const item of items) {
    const button = document.createElement('button');
    button.className = `locker-item ${item.id === selectedId ? 'active' : ''}`;
    button.innerHTML = `<span>${item.name}</span><small>${subtitle(item)}</small>`;
    button.addEventListener('click', () => onSelect(item));
    container.appendChild(button);
  }
}

function updateHud() {
  if (!state.serverState) return;
  const players = state.serverState.players;
  const me = players.find((player) => player.id === state.playerId);
  const aliveCount = players.filter((player) => player.alive).length + state.serverState.bots.filter((bot) => bot.alive).length;
  ui.populationBadge.textContent = `${players.length} Builders Online`;
  ui.playersValue.textContent = aliveCount;

  if (!me) return;
  ui.healthValue.textContent = Math.ceil(me.health);
  ui.shieldValue.textContent = Math.ceil(me.shield);
  ui.ammoValue.textContent = me.ammo;
  ui.woodValue.textContent = me.wood;
  ui.statusText.textContent = me.alive ? `${me.teamMode.toUpperCase()} deployed` : `Respawn in ${me.respawnTimer.toFixed(1)}s`;
  ui.selectedBuildLabel.textContent = CONTENT.buildingPieces.find((piece) => piece.id === me.buildId)?.name ?? CONTENT.buildingPieces[0].name;
}

function updateEventFeed() {
  ui.eventFeed.innerHTML = '';
  for (const message of state.feed.slice(0, 6)) {
    const item = document.createElement('div');
    item.className = 'feed-item';
    item.textContent = message;
    ui.eventFeed.appendChild(item);
  }
}

function screenToWorld(screenX, screenY) {
  const me = getLocalPlayer();
  if (!me) return { x: screenX, y: screenY };
  const camX = clamp(me.x - canvas.width / 2, 0, CONTENT.rules.worldWidth - canvas.width);
  const camY = clamp(me.y - canvas.height / 2, 0, CONTENT.rules.worldHeight - canvas.height);
  return { x: camX + screenX, y: camY + screenY };
}

function getCamera() {
  const me = getLocalPlayer();
  if (!me) return { x: 0, y: 0 };
  return {
    x: clamp(me.x - canvas.width / 2, 0, CONTENT.rules.worldWidth - canvas.width),
    y: clamp(me.y - canvas.height / 2, 0, CONTENT.rules.worldHeight - canvas.height),
  };
}

function getLocalPlayer() {
  return state.serverState?.players.find((player) => player.id === state.playerId);
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGridBackdrop();
  if (!state.serverState) {
    drawSplashText('Connecting to server...');
    requestAnimationFrame(draw);
    return;
  }

  const camera = getCamera();
  ctx.save();
  ctx.translate(-camera.x, -camera.y);
  drawTerrain();
  drawStorm(state.serverState.storm);
  drawStructures(state.serverState.structures);
  drawBuilds(state.serverState.builds);
  drawPickups(state.serverState.pickups);
  drawPlayers(state.serverState.players);
  drawBots(state.serverState.bots);
  drawBullets(state.serverState.bullets);
  ctx.restore();
  drawCrosshair();
  requestAnimationFrame(draw);
}

function drawGridBackdrop() {
  ctx.fillStyle = '#2e5f1c';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function drawTerrain() {
  ctx.fillStyle = '#356720';
  ctx.fillRect(0, 0, CONTENT.rules.worldWidth, CONTENT.rules.worldHeight);

  ctx.strokeStyle = 'rgba(10, 40, 10, 0.22)';
  ctx.lineWidth = 1.2;
  for (let x = 0; x <= CONTENT.rules.worldWidth; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, CONTENT.rules.worldHeight);
    ctx.stroke();
  }
  for (let y = 0; y <= CONTENT.rules.worldHeight; y += 80) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(CONTENT.rules.worldWidth, y);
    ctx.stroke();
  }

  for (let i = 0; i < 120; i += 1) {
    const x = (i * 149) % CONTENT.rules.worldWidth;
    const y = (i * 197) % CONTENT.rules.worldHeight;
    ctx.fillStyle = i % 4 === 0 ? '#2a5318' : '#3d7426';
    ctx.fillRect(x, y, 14, 14);
  }
}

function drawStorm(storm) {
  ctx.save();
  ctx.fillStyle = 'rgba(65, 152, 255, 0.08)';
  ctx.beginPath();
  ctx.rect(0, 0, CONTENT.rules.worldWidth, CONTENT.rules.worldHeight);
  ctx.arc(storm.x, storm.y, storm.radius, 0, Math.PI * 2, true);
  ctx.fill('evenodd');
  ctx.strokeStyle = 'rgba(93, 205, 255, 0.45)';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(storm.x, storm.y, storm.radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawStructures(structures) {
  for (const structure of structures) {
    ctx.fillStyle = structure.fill;
    ctx.fillRect(structure.x, structure.y, structure.width, structure.height);
    ctx.fillStyle = structure.roof;
    ctx.fillRect(structure.x + 12, structure.y + 12, structure.width - 24, structure.height - 24);
    ctx.strokeStyle = '#261408';
    ctx.lineWidth = 4;
    ctx.strokeRect(structure.x, structure.y, structure.width, structure.height);
    ctx.fillStyle = '#fff8dd';
    ctx.font = '700 18px Baloo 2';
    ctx.textAlign = 'center';
    ctx.fillText(structure.label, structure.x + structure.width / 2, structure.y + structure.height / 2 + 6);
  }
}

function drawBuilds(builds) {
  for (const build of builds) {
    ctx.fillStyle = build.fill;
    ctx.fillRect(build.x, build.y, build.width, build.height);
    ctx.strokeStyle = build.stroke;
    ctx.lineWidth = 3;
    ctx.strokeRect(build.x, build.y, build.width, build.height);
    ctx.fillStyle = '#f9edc9';
    ctx.fillRect(build.x, build.y - 10, build.width * (build.health / build.maxHealth), 6);
  }
}

function drawPickups(pickups) {
  for (const pickup of pickups) {
    const data = CONTENT.pickups[pickup.kind];
    ctx.fillStyle = data.color;
    ctx.beginPath();
    ctx.arc(pickup.x, pickup.y, pickup.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#122016';
    ctx.font = '700 12px Inter';
    ctx.textAlign = 'center';
    ctx.fillText(data.label[0], pickup.x, pickup.y + 4);
  }
}

function drawPlayers(players) {
  for (const player of players) {
    drawCharacter(player, getSkin(player.skinId), getPickaxe(player.pickaxeId), player.id === state.playerId);
  }
}

function drawBots(bots) {
  for (const bot of bots) {
    drawCharacter(bot, {
      bodyColor: bot.color,
      accentColor: '#23150a',
      outlineColor: '#ffffff',
      name: bot.name,
    }, CONTENT.cosmetics.pickaxes[0], false);
  }
}

function drawCharacter(entity, skin, pickaxe, isLocalPlayer) {
  if (!entity.alive) return;
  ctx.save();
  ctx.translate(entity.x, entity.y);
  ctx.rotate(entity.angle || 0);
  ctx.strokeStyle = pickaxe.handleColor || '#7a4b23';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(entity.radius + 16, 0);
  ctx.stroke();
  ctx.fillStyle = pickaxe.headColor || '#d8e2f0';
  ctx.fillRect(entity.radius + 8, -4, 10, 8);
  ctx.rotate(-(entity.angle || 0));

  ctx.fillStyle = skin.bodyColor;
  ctx.beginPath();
  ctx.arc(0, 0, entity.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = skin.accentColor;
  ctx.lineWidth = 4;
  ctx.stroke();
  if (isLocalPlayer) {
    ctx.strokeStyle = skin.outlineColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, entity.radius + 6, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-5, -6, 4, 0, Math.PI * 2);
  ctx.arc(5, -6, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#101010';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 5, 8, 0.15, Math.PI - 0.15);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(entity.x - 26, entity.y - entity.radius - 22, 52, 8);
  ctx.fillStyle = '#8ded41';
  ctx.fillRect(entity.x - 26, entity.y - entity.radius - 22, 52 * (entity.health / 100), 8);
  ctx.fillStyle = '#fff8dd';
  ctx.font = '700 14px Inter';
  ctx.textAlign = 'center';
  ctx.fillText(entity.name, entity.x, entity.y - entity.radius - 30);
}

function drawBullets(bullets) {
  ctx.fillStyle = '#fff6cc';
  for (const bullet of bullets) {
    ctx.beginPath();
    ctx.arc(bullet.x, bullet.y, bullet.radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCrosshair() {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(pointer.x, pointer.y, 12, 0, Math.PI * 2);
  ctx.moveTo(pointer.x - 18, pointer.y);
  ctx.lineTo(pointer.x - 6, pointer.y);
  ctx.moveTo(pointer.x + 6, pointer.y);
  ctx.lineTo(pointer.x + 18, pointer.y);
  ctx.moveTo(pointer.x, pointer.y - 18);
  ctx.lineTo(pointer.x, pointer.y - 6);
  ctx.moveTo(pointer.x, pointer.y + 6);
  ctx.lineTo(pointer.x, pointer.y + 18);
  ctx.stroke();
  ctx.restore();
}

function drawSplashText(message) {
  ctx.fillStyle = 'rgba(0,0,0,0.36)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff8dd';
  ctx.font = '700 28px Baloo 2';
  ctx.textAlign = 'center';
  ctx.fillText(message, canvas.width / 2, canvas.height / 2);
}

function getSkin(id) {
  return CONTENT.cosmetics.skins.find((skin) => skin.id === id) ?? CONTENT.cosmetics.skins[0];
}

function getPickaxe(id) {
  return CONTENT.cosmetics.pickaxes.find((pickaxe) => pickaxe.id === id) ?? CONTENT.cosmetics.pickaxes[0];
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

ui.playButton.addEventListener('click', () => {
  ui.menuOverlay.classList.add('hidden');
  toggleLocker(false);
});
ui.lockerToggle.addEventListener('click', () => toggleLocker());
ui.lockerClose.addEventListener('click', () => toggleLocker(false));
ui.connectButton.addEventListener('click', connect);

for (const button of document.querySelectorAll('.mode-button')) {
  button.addEventListener('click', () => {
    input.requestedMode = button.dataset.mode;
    for (const sibling of document.querySelectorAll('.mode-button')) {
      sibling.classList.toggle('selected', sibling === button);
    }
    sendInput();
  });
}

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'w') input.up = true;
  if (key === 's') input.down = true;
  if (key === 'a') input.left = true;
  if (key === 'd') input.right = true;
  if (key === ' ') input.shooting = true;
  if (key === 'e') input.build = true;
  if (key === 'l') toggleLocker();
  sendInput();
});

window.addEventListener('keyup', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'w') input.up = false;
  if (key === 's') input.down = false;
  if (key === 'a') input.left = false;
  if (key === 'd') input.right = false;
  if (key === ' ') input.shooting = false;
  sendInput();
});

canvas.addEventListener('mousemove', (event) => {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * canvas.width;
  pointer.y = ((event.clientY - rect.top) / rect.height) * canvas.height;
  const worldPoint = screenToWorld(pointer.x, pointer.y);
  const me = getLocalPlayer();
  if (!me) return;
  input.angle = Math.atan2(worldPoint.y - me.y, worldPoint.x - me.x);
  sendInput();
});

canvas.addEventListener('mousedown', () => {
  input.shooting = true;
  sendInput();
});
window.addEventListener('mouseup', () => {
  input.shooting = false;
  sendInput();
});

window.addEventListener('blur', () => {
  input.up = false;
  input.down = false;
  input.left = false;
  input.right = false;
  input.shooting = false;
  sendInput();
});

window.addEventListener('beforeunload', () => {
  disconnect(true);
});

renderLocker();
updateEventFeed();
connect();
requestAnimationFrame(draw);
setInterval(sendInput, 1000 / 20);
