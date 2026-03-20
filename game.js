const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const menuOverlay = document.getElementById('menuOverlay');
const playButton = document.getElementById('playButton');
const healthValue = document.getElementById('healthValue');
const shieldValue = document.getElementById('shieldValue');
const ammoValue = document.getElementById('ammoValue');
const woodValue = document.getElementById('woodValue');
const playersValue = document.getElementById('playersValue');
const statusText = document.getElementById('statusText');
const eventFeed = document.getElementById('eventFeed');

const WORLD = { width: 2200, height: 2200 };
const keys = new Set();
const pointer = { x: canvas.width / 2, y: canvas.height / 2, down: false };
let mode = 'solo';
let gameState;
let lastTime = 0;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const rand = (min, max) => Math.random() * (max - min) + min;
const randInt = (min, max) => Math.floor(rand(min, max + 1));
const angleTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

function pushFeed(message) {
  const item = document.createElement('div');
  item.className = 'feed-item';
  item.textContent = message;
  eventFeed.prepend(item);
  while (eventFeed.children.length > 5) {
    eventFeed.lastChild.remove();
  }
}

function circleCollidesWall(circle, wall) {
  const nearestX = clamp(circle.x, wall.x, wall.x + wall.w);
  const nearestY = clamp(circle.y, wall.y, wall.y + wall.h);
  return Math.hypot(circle.x - nearestX, circle.y - nearestY) < circle.radius;
}

function makePlayer() {
  return {
    type: 'player',
    x: WORLD.width / 2,
    y: WORLD.height / 2,
    radius: 20,
    color: '#f0c55b',
    speed: 240,
    angle: 0,
    health: 100,
    shield: 0,
    ammo: 30,
    reloadTimer: 0,
    shootCooldown: 0,
    alive: true,
    wood: 3,
    eliminations: 0,
  };
}

function makeBot(index) {
  return {
    type: 'bot',
    name: `Bot ${index + 1}`,
    x: rand(160, WORLD.width - 160),
    y: rand(160, WORLD.height - 160),
    radius: 18,
    speed: rand(120, 170),
    color: ['#7dd3fc', '#fca5a5', '#c4b5fd', '#86efac'][index % 4],
    health: 100,
    shield: 0,
    ammo: randInt(14, 30),
    reloadTimer: rand(0.2, 1.4),
    shootCooldown: rand(0, 0.7),
    angle: 0,
    alive: true,
    changeDirTimer: 0,
    target: { x: rand(0, WORLD.width), y: rand(0, WORLD.height) },
  };
}

function makeLoot(kind, x, y) {
  return { kind, x, y, radius: 14, pulse: Math.random() * Math.PI * 2 };
}

function makeWall(x, y) {
  return {
    x: clamp(x - 30, 30, WORLD.width - 90),
    y: clamp(y - 18, 30, WORLD.height - 54),
    w: 60,
    h: 36,
    health: 120,
  };
}

function spawnGame() {
  const player = makePlayer();
  const botCount = mode === 'solo' ? 15 : mode === 'duos' ? 18 : 21;
  const bots = Array.from({ length: botCount }, (_, i) => makeBot(i));
  const loot = [];

  for (let i = 0; i < 30; i += 1) {
    const roll = i % 4;
    const kind = roll === 0 ? 'ammo' : roll === 1 ? 'shield' : roll === 2 ? 'medkit' : 'wood';
    loot.push(makeLoot(kind, rand(120, WORLD.width - 120), rand(120, WORLD.height - 120)));
  }

  gameState = {
    player,
    bots,
    bullets: [],
    loot,
    walls: [],
    storm: {
      x: WORLD.width / 2,
      y: WORLD.height / 2,
      radius: 1050,
      targetRadius: 240,
      dps: 8,
    },
    started: true,
    over: false,
    winner: '',
    buildCooldown: 0,
    crateSpawns: 0,
  };

  menuOverlay.classList.add('hidden');
  statusText.textContent = `${mode.toUpperCase()} match live`;
  pushFeed('Match started. Loot fast and stay inside the storm!');
  syncHud();
}

function emitBullet(shooter, angle, speed = 580) {
  gameState.bullets.push({
    owner: shooter.type,
    source: shooter,
    x: shooter.x + Math.cos(angle) * (shooter.radius + 12),
    y: shooter.y + Math.sin(angle) * (shooter.radius + 12),
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    radius: 5,
    damage: shooter.type === 'player' ? 25 : 14,
    ttl: 1.3,
  });
}

function placeWall() {
  if (!gameState || !gameState.started || gameState.over) return;
  if (gameState.buildCooldown > 0 || gameState.player.wood <= 0) return;
  const player = gameState.player;
  const x = player.x + Math.cos(player.angle) * 62;
  const y = player.y + Math.sin(player.angle) * 62;
  gameState.walls.push(makeWall(x, y));
  gameState.player.wood -= 1;
  gameState.buildCooldown = 0.5;
  pushFeed('Placed a cover wall.');
  syncHud();
}

function restartToMenu(message = 'Lobby reset.') {
  statusText.textContent = message;
  menuOverlay.classList.remove('hidden');
}

function syncHud() {
  if (!gameState) return;
  const { player, bots } = gameState;
  healthValue.textContent = Math.max(0, Math.ceil(player.health));
  shieldValue.textContent = Math.max(0, Math.ceil(player.shield));
  ammoValue.textContent = player.ammo;
  woodValue.textContent = player.wood;
  playersValue.textContent = 1 + bots.filter((bot) => bot.alive).length;
}

function takeDamage(target, amount, attackerLabel) {
  if (!target.alive) return;
  let remaining = amount;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, remaining);
    target.shield -= absorbed;
    remaining -= absorbed;
  }
  if (remaining > 0) {
    target.health -= remaining;
  }
  if (target.health <= 0) {
    target.alive = false;
    if (target.type === 'player') {
      gameState.over = true;
      gameState.winner = attackerLabel;
      statusText.textContent = `Eliminated by ${attackerLabel}`;
      menuOverlay.classList.remove('hidden');
      pushFeed(`You were eliminated by ${attackerLabel}. Press Play to try again.`);
    } else {
      pushFeed(`${attackerLabel} eliminated ${target.name}.`);
      gameState.player.eliminations += attackerLabel === 'You' ? 1 : 0;
      gameState.loot.push(makeLoot('ammo', target.x + 12, target.y));
      gameState.loot.push(makeLoot('wood', target.x - 12, target.y + 8));
      if (gameState.bots.filter((bot) => bot.alive).length === 0) {
        gameState.over = true;
        gameState.winner = 'You';
        statusText.textContent = 'Victory Royale-ish!';
        menuOverlay.classList.remove('hidden');
        pushFeed('You won the match! Press Play to drop again.');
      }
    }
  }
  syncHud();
}

function collectLoot() {
  const player = gameState.player;
  gameState.loot = gameState.loot.filter((item) => {
    item.pulse += 0.08;
    if (distance(player, item) > player.radius + item.radius + 8) return true;

    if (item.kind === 'ammo') player.ammo += 10;
    if (item.kind === 'shield') player.shield = Math.min(100, player.shield + 25);
    if (item.kind === 'medkit') player.health = Math.min(100, player.health + 30);
    if (item.kind === 'wood') player.wood += 1;
    pushFeed(`Collected ${item.kind}.`);
    syncHud();
    return false;
  });
}

function updatePlayer(dt) {
  const player = gameState.player;
  if (!player.alive) return;

  let moveX = 0;
  let moveY = 0;
  if (keys.has('w')) moveY -= 1;
  if (keys.has('s')) moveY += 1;
  if (keys.has('a')) moveX -= 1;
  if (keys.has('d')) moveX += 1;

  const magnitude = Math.hypot(moveX, moveY) || 1;
  const nextX = player.x + (moveX / magnitude) * player.speed * dt;
  const nextY = player.y + (moveY / magnitude) * player.speed * dt;
  const candidate = { x: nextX, y: nextY, radius: player.radius };

  if (!gameState.walls.some((wall) => circleCollidesWall(candidate, wall))) {
    player.x = clamp(nextX, player.radius, WORLD.width - player.radius);
    player.y = clamp(nextY, player.radius, WORLD.height - player.radius);
  }

  const worldMouse = screenToWorld(pointer.x, pointer.y);
  player.angle = angleTo(player, worldMouse);
  player.shootCooldown = Math.max(0, player.shootCooldown - dt);
  player.reloadTimer = Math.max(0, player.reloadTimer - dt);

  const wantsShoot = pointer.down || keys.has(' ');
  if (wantsShoot && player.shootCooldown === 0 && player.ammo > 0 && !gameState.over) {
    emitBullet(player, player.angle);
    player.ammo -= 1;
    player.shootCooldown = 0.18;
    syncHud();
  }

  if (player.ammo === 0 && player.reloadTimer === 0) {
    player.reloadTimer = 1.2;
    setTimeout(() => {
      if (gameState?.player) {
        gameState.player.ammo = 30;
        syncHud();
        pushFeed('Reloaded your rifle.');
      }
    }, 1200);
  }

  collectLoot();
}

function updateBots(dt) {
  const livingBots = gameState.bots.filter((bot) => bot.alive);
  for (const bot of livingBots) {
    bot.changeDirTimer -= dt;
    bot.shootCooldown = Math.max(0, bot.shootCooldown - dt);

    const distToPlayer = distance(bot, gameState.player);
    if (distToPlayer < 360 && gameState.player.alive) {
      bot.angle = angleTo(bot, gameState.player);
      bot.target.x = gameState.player.x;
      bot.target.y = gameState.player.y;
      if (bot.shootCooldown === 0 && bot.ammo > 0) {
        emitBullet(bot, bot.angle, 460);
        bot.ammo -= 1;
        bot.shootCooldown = rand(0.65, 1.05);
      }
    } else if (bot.changeDirTimer <= 0) {
      bot.changeDirTimer = rand(0.8, 2.4);
      bot.target = { x: rand(60, WORLD.width - 60), y: rand(60, WORLD.height - 60) };
    }

    const angle = angleTo(bot, bot.target);
    const nextX = bot.x + Math.cos(angle) * bot.speed * dt;
    const nextY = bot.y + Math.sin(angle) * bot.speed * dt;
    const candidate = { x: nextX, y: nextY, radius: bot.radius };

    if (!gameState.walls.some((wall) => circleCollidesWall(candidate, wall))) {
      bot.x = clamp(nextX, bot.radius, WORLD.width - bot.radius);
      bot.y = clamp(nextY, bot.radius, WORLD.height - bot.radius);
    }

    for (const item of gameState.loot) {
      if (distance(bot, item) < bot.radius + item.radius + 4) {
        if (item.kind === 'shield') bot.shield = Math.min(50, bot.shield + 20);
        if (item.kind === 'medkit') bot.health = Math.min(100, bot.health + 18);
      }
    }
  }
}

function updateBullets(dt) {
  gameState.bullets = gameState.bullets.filter((bullet) => {
    bullet.x += bullet.vx * dt;
    bullet.y += bullet.vy * dt;
    bullet.ttl -= dt;

    if (
      bullet.ttl <= 0 ||
      bullet.x < -20 ||
      bullet.y < -20 ||
      bullet.x > WORLD.width + 20 ||
      bullet.y > WORLD.height + 20
    ) {
      return false;
    }

    for (const wall of gameState.walls) {
      if (
        bullet.x > wall.x &&
        bullet.x < wall.x + wall.w &&
        bullet.y > wall.y &&
        bullet.y < wall.y + wall.h
      ) {
        wall.health -= bullet.damage;
        return false;
      }
    }

    if (bullet.owner === 'player') {
      for (const bot of gameState.bots) {
        if (bot.alive && distance(bullet, bot) < bot.radius + bullet.radius) {
          takeDamage(bot, bullet.damage, 'You');
          return false;
        }
      }
    } else if (gameState.player.alive && distance(bullet, gameState.player) < gameState.player.radius + bullet.radius) {
      takeDamage(gameState.player, bullet.damage, bullet.source.name ?? 'a bot');
      return false;
    }

    return true;
  });

  gameState.walls = gameState.walls.filter((wall) => wall.health > 0);
}

function updateStorm(dt) {
  const storm = gameState.storm;
  storm.radius = Math.max(storm.targetRadius, storm.radius - 7 * dt);

  const everyone = [gameState.player, ...gameState.bots.filter((bot) => bot.alive)];
  for (const entity of everyone) {
    const dist = distance(entity, storm);
    if (dist > storm.radius) {
      takeDamage(entity, storm.dps * dt, 'the storm');
    }
  }
}

function screenToWorld(screenX, screenY) {
  const camX = clamp(gameState.player.x - canvas.width / 2, 0, WORLD.width - canvas.width);
  const camY = clamp(gameState.player.y - canvas.height / 2, 0, WORLD.height - canvas.height);
  return { x: camX + screenX, y: camY + screenY };
}

function drawWorld() {
  const player = gameState.player;
  const camX = clamp(player.x - canvas.width / 2, 0, WORLD.width - canvas.width);
  const camY = clamp(player.y - canvas.height / 2, 0, WORLD.height - canvas.height);

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(-camX, -camY);

  drawMap();
  drawStorm();
  drawLoot();
  drawWalls();
  drawEntities();
  drawBullets();

  ctx.restore();
  drawCrosshair();
}

function drawMap() {
  ctx.fillStyle = '#356720';
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);

  ctx.strokeStyle = 'rgba(10, 40, 10, 0.18)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= WORLD.width; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, WORLD.height);
    ctx.stroke();
  }
  for (let y = 0; y <= WORLD.height; y += 80) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WORLD.width, y);
    ctx.stroke();
  }

  for (let i = 0; i < 50; i += 1) {
    const x = (i * 233) % WORLD.width;
    const y = (i * 347) % WORLD.height;
    ctx.fillStyle = i % 3 === 0 ? '#244814' : '#3f7426';
    ctx.beginPath();
    ctx.arc(x, y, 14 + (i % 5) * 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawStorm() {
  const storm = gameState.storm;
  ctx.save();
  ctx.fillStyle = 'rgba(65, 152, 255, 0.08)';
  ctx.beginPath();
  ctx.rect(0, 0, WORLD.width, WORLD.height);
  ctx.arc(storm.x, storm.y, storm.radius, 0, Math.PI * 2, true);
  ctx.fill('evenodd');

  ctx.strokeStyle = 'rgba(93, 205, 255, 0.45)';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(storm.x, storm.y, storm.radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawLoot() {
  for (const item of gameState.loot) {
    const pulse = Math.sin(item.pulse) * 2;
    ctx.beginPath();
    ctx.fillStyle = item.kind === 'ammo' ? '#ffd166' : item.kind === 'shield' ? '#67e8f9' : item.kind === 'medkit' ? '#fb7185' : '#b6e45f';
    ctx.arc(item.x, item.y, item.radius + pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(20, 20, 20, 0.8)';
    ctx.font = '700 12px Inter';
    ctx.textAlign = 'center';
    ctx.fillText(item.kind[0].toUpperCase(), item.x, item.y + 4);
  }
}

function drawWalls() {
  for (const wall of gameState.walls) {
    ctx.fillStyle = '#7a4b23';
    ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
    ctx.strokeStyle = '#301706';
    ctx.lineWidth = 3;
    ctx.strokeRect(wall.x, wall.y, wall.w, wall.h);
  }
}

function drawCharacter(entity, isPlayer = false) {
  if (!entity.alive) return;
  ctx.save();
  ctx.translate(entity.x, entity.y);
  ctx.rotate(entity.angle || 0);

  ctx.strokeStyle = '#1f160d';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(entity.radius + 20, 0);
  ctx.stroke();

  ctx.rotate(-(entity.angle || 0));
  ctx.fillStyle = entity.color;
  ctx.beginPath();
  ctx.arc(0, 0, entity.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#23150a';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-5, -6, 4, 0, Math.PI * 2);
  ctx.arc(5, -6, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#101010';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 5, 8, 0.1, Math.PI - 0.1);
  ctx.stroke();

  if (isPlayer) {
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, entity.radius + 6, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();

  const barWidth = entity.radius * 2.4;
  const x = entity.x - barWidth / 2;
  const y = entity.y - entity.radius - 20;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(x, y, barWidth, 8);
  ctx.fillStyle = '#8ded41';
  ctx.fillRect(x, y, barWidth * Math.max(0, entity.health) / 100, 8);
}

function drawEntities() {
  for (const bot of gameState.bots) drawCharacter(bot, false);
  drawCharacter(gameState.player, true);
}

function drawBullets() {
  ctx.fillStyle = '#fff6cc';
  for (const bullet of gameState.bullets) {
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

function drawMenuBackdrop() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawMap();
  ctx.save();
  ctx.fillStyle = 'rgba(9, 14, 8, 0.18)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}

function gameLoop(timestamp) {
  const dt = Math.min(0.032, (timestamp - lastTime) / 1000 || 0.016);
  lastTime = timestamp;

  if (!gameState || !gameState.started) {
    drawMenuBackdrop();
    requestAnimationFrame(gameLoop);
    return;
  }

  if (!gameState.over) {
    gameState.buildCooldown = Math.max(0, gameState.buildCooldown - dt);
    updatePlayer(dt);
    updateBots(dt);
    updateBullets(dt);
    updateStorm(dt);
    syncHud();
  }

  drawWorld();
  requestAnimationFrame(gameLoop);
}

playButton.addEventListener('click', () => spawnGame());

for (const button of document.querySelectorAll('.mode-button')) {
  button.addEventListener('click', () => {
    mode = button.dataset.mode;
    for (const sibling of document.querySelectorAll('.mode-button')) {
      sibling.classList.toggle('selected', sibling === button);
    }
    statusText.textContent = `${mode.toUpperCase()} queued`;
  });
}

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  keys.add(key);

  if (key === 'e') placeWall();
  if (key === 'r') restartToMenu('Returned to lobby');
});

window.addEventListener('keyup', (event) => {
  keys.delete(event.key.toLowerCase());
});

canvas.addEventListener('mousemove', (event) => {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * canvas.width;
  pointer.y = ((event.clientY - rect.top) / rect.height) * canvas.height;
});

canvas.addEventListener('mousedown', () => {
  pointer.down = true;
});
window.addEventListener('mouseup', () => {
  pointer.down = false;
});

window.addEventListener('resize', () => drawMenuBackdrop());

restartToMenu('Choose a mode and press Play');
requestAnimationFrame(gameLoop);
