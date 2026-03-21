import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { CONTENT, getDefaultSkin, getDefaultPickaxe, getBuildingById } from './content.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = process.env.PORT || 4173;
const PUBLIC_DIR = __dirname;
const WORLD = {
  width: CONTENT.rules.worldWidth,
  height: CONTENT.rules.worldHeight,
};

const eventStreams = new Map();
const world = createWorld();

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === 'GET' && url.pathname === '/api/events') {
    const playerId = url.searchParams.get('playerId');
    if (!playerId || !world.players.has(playerId)) {
      res.writeHead(404);
      res.end('Unknown player');
      return;
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });
    res.write('\n');
    eventStreams.set(playerId, res);
    req.on('close', () => {
      if (eventStreams.get(playerId) === res) eventStreams.delete(playerId);
    });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/join') {
    const player = spawnPlayer();
    world.players.set(player.id, player);
    world.feed.unshift(`${player.name} joined the island.`);
    world.feed.length = Math.min(world.feed.length, 8);
    return writeJson(res, 200, {
      playerId: player.id,
      content: CONTENT,
      message: 'Connected to Stormforge Royale lobby.',
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/input') {
    const body = await readBody(req);
    const player = world.players.get(body.playerId);
    if (!player) return writeJson(res, 404, { error: 'Player not found' });
    player.input = {
      ...player.input,
      ...body.input,
      angle: Number.isFinite(body.input?.angle) ? body.input.angle : player.input.angle,
    };
    player.teamMode = body.input?.requestedMode ?? player.teamMode;
    return writeJson(res, 200, { ok: true });
  }

  if (req.method === 'POST' && url.pathname === '/api/locker') {
    const body = await readBody(req);
    const player = world.players.get(body.playerId);
    if (!player) return writeJson(res, 404, { error: 'Player not found' });
    if (CONTENT.cosmetics.skins.some((skin) => skin.id === body.skinId)) player.skinId = body.skinId;
    if (CONTENT.cosmetics.pickaxes.some((pickaxe) => pickaxe.id === body.pickaxeId)) player.pickaxeId = body.pickaxeId;
    if (CONTENT.buildingPieces.some((piece) => piece.id === body.buildId)) player.buildId = body.buildId;
    return writeJson(res, 200, { ok: true });
  }

  if (req.method === 'POST' && url.pathname === '/api/disconnect') {
    const body = await readBody(req);
    const player = world.players.get(body.playerId);
    if (player) {
      world.players.delete(body.playerId);
      world.feed.unshift(`${player.name} left the island.`);
      world.feed.length = Math.min(world.feed.length, 8);
    }
    const stream = eventStreams.get(body.playerId);
    if (stream) {
      stream.end();
      eventStreams.delete(body.playerId);
    }
    return writeJson(res, 200, { ok: true });
  }

  if (req.method === 'GET') {
    const requestPath = url.pathname === '/' ? '/index.html' : url.pathname;
    const filePath = path.resolve(PUBLIC_DIR, `.${requestPath}`);
    if (!filePath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    fs.readFile(filePath, (error, data) => {
      if (error) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': mimeTypes[path.extname(filePath)] ?? 'text/plain; charset=utf-8' });
      res.end(data);
    });
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

function createWorld() {
  const pickups = [];
  const pickupTypes = Object.keys(CONTENT.pickups);
  for (let i = 0; i < 48; i += 1) {
    pickups.push({
      id: `pickup-${i}`,
      kind: pickupTypes[i % pickupTypes.length],
      x: random(80, WORLD.width - 80),
      y: random(80, WORLD.height - 80),
      radius: 14,
    });
  }

  return {
    players: new Map(),
    bots: Array.from({ length: 14 }, (_, index) => spawnBot(index)),
    bullets: [],
    pickups,
    builds: [],
    structures: CONTENT.worldStructures.map((item) => ({ ...item, health: Infinity, maxHealth: Infinity })),
    feed: ['Welcome to Stormforge Royale.'],
    storm: {
      x: WORLD.width / 2,
      y: WORLD.height / 2,
      radius: 1120,
      targetRadius: 180,
      damagePerSecond: 8,
    },
    tick: 0,
  };
}

function spawnPlayer() {
  const id = `p_${Math.random().toString(36).slice(2, 9)}`;
  return {
    id,
    name: `Builder ${id.slice(-3).toUpperCase()}`,
    x: random(220, WORLD.width - 220),
    y: random(220, WORLD.height - 220),
    radius: 20,
    angle: 0,
    health: CONTENT.rules.startingHealth,
    shield: CONTENT.rules.startingShield,
    ammo: CONTENT.rules.startingAmmo,
    wood: CONTENT.rules.startingWood,
    speed: 230,
    shootCooldown: 0,
    respawnTimer: 0,
    input: createInputState(),
    skinId: getDefaultSkin().id,
    pickaxeId: getDefaultPickaxe().id,
    buildId: CONTENT.buildingPieces[0].id,
    eliminations: 0,
    alive: true,
    teamMode: 'solo',
  };
}

function spawnBot(index) {
  return {
    id: `bot_${index}`,
    name: `Rival ${index + 1}`,
    x: random(200, WORLD.width - 200),
    y: random(200, WORLD.height - 200),
    radius: 18,
    angle: 0,
    color: ['#7dd3fc', '#fca5a5', '#c4b5fd', '#86efac'][index % 4],
    health: 100,
    shield: 0,
    ammo: 22,
    speed: random(120, 165),
    shootCooldown: random(0, 0.7),
    moveTimer: 0,
    targetX: random(0, WORLD.width),
    targetY: random(0, WORLD.height),
    alive: true,
  };
}

function createInputState() {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    shooting: false,
    angle: 0,
    build: false,
    requestedMode: 'solo',
  };
}

function updatePlayer(player, dt) {
  if (!player.alive) return;
  const moveX = Number(player.input.right) - Number(player.input.left);
  const moveY = Number(player.input.down) - Number(player.input.up);
  const length = Math.hypot(moveX, moveY) || 1;
  const nextX = player.x + (moveX / length) * player.speed * dt;
  const nextY = player.y + (moveY / length) * player.speed * dt;
  const candidate = {
    x: clamp(nextX, player.radius, WORLD.width - player.radius),
    y: clamp(nextY, player.radius, WORLD.height - player.radius),
    radius: player.radius,
  };
  if (!collidesWithAnyBlock(candidate)) {
    player.x = candidate.x;
    player.y = candidate.y;
  }

  player.angle = player.input.angle;
  player.shootCooldown = Math.max(0, player.shootCooldown - dt);
  if (player.input.shooting && player.shootCooldown === 0 && player.ammo > 0) {
    spawnBullet(player, 560, 24);
    player.ammo -= 1;
    player.shootCooldown = 0.2;
  }
  if (player.ammo <= 0 && player.shootCooldown === 0) {
    player.ammo = CONTENT.rules.startingAmmo;
    player.shootCooldown = 1.1;
  }
  if (player.input.build) {
    attemptBuild(player);
    player.input.build = false;
  }
  collectPickups(player);
  applyStormDamage(player, dt);
}

function updateBots(dt) {
  for (const bot of world.bots) {
    if (!bot.alive) continue;
    bot.shootCooldown = Math.max(0, bot.shootCooldown - dt);
    bot.moveTimer -= dt;
    const targetPlayer = nearestLivingPlayer(bot);
    if (targetPlayer && distance(bot, targetPlayer) < 420) {
      bot.angle = angleTo(bot, targetPlayer);
      moveActor(bot, bot.angle, dt);
      if (bot.shootCooldown === 0 && bot.ammo > 0) {
        spawnBullet(bot, 460, 14);
        bot.ammo -= 1;
        bot.shootCooldown = random(0.65, 1.05);
      }
    } else {
      if (bot.moveTimer <= 0) {
        bot.moveTimer = random(0.8, 1.8);
        bot.targetX = random(80, WORLD.width - 80);
        bot.targetY = random(80, WORLD.height - 80);
      }
      const angle = Math.atan2(bot.targetY - bot.y, bot.targetX - bot.x);
      moveActor(bot, angle, dt);
    }
    collectPickups(bot);
    applyStormDamage(bot, dt);
  }
}

function moveActor(actor, angle, dt) {
  const nextX = actor.x + Math.cos(angle) * actor.speed * dt;
  const nextY = actor.y + Math.sin(angle) * actor.speed * dt;
  const candidate = {
    x: clamp(nextX, actor.radius, WORLD.width - actor.radius),
    y: clamp(nextY, actor.radius, WORLD.height - actor.radius),
    radius: actor.radius,
  };
  if (!collidesWithAnyBlock(candidate)) {
    actor.x = candidate.x;
    actor.y = candidate.y;
  }
}

function spawnBullet(shooter, speed, damage) {
  world.bullets.push({
    id: `bullet_${world.tick}_${Math.random().toString(36).slice(2, 7)}`,
    ownerId: shooter.id,
    ownerType: shooter.id.startsWith('bot_') ? 'bot' : 'player',
    x: shooter.x + Math.cos(shooter.angle) * (shooter.radius + 16),
    y: shooter.y + Math.sin(shooter.angle) * (shooter.radius + 16),
    vx: Math.cos(shooter.angle) * speed,
    vy: Math.sin(shooter.angle) * speed,
    radius: 5,
    damage,
    ttl: 1.3,
  });
}

function attemptBuild(player) {
  const piece = getBuildingById(player.buildId);
  if (player.wood < piece.cost) return;
  const x = clamp(player.x + Math.cos(player.angle) * 78 - piece.width / 2, 24, WORLD.width - piece.width - 24);
  const y = clamp(player.y + Math.sin(player.angle) * 78 - piece.height / 2, 24, WORLD.height - piece.height - 24);
  const center = { x: x + piece.width / 2, y: y + piece.height / 2, radius: Math.max(piece.width, piece.height) / 2 };
  if (collidesWithAnyBlock(center)) return;
  world.builds.push({
    id: `build_${Math.random().toString(36).slice(2, 8)}`,
    ownerId: player.id,
    x,
    y,
    width: piece.width,
    height: piece.height,
    health: piece.health,
    maxHealth: piece.health,
    fill: piece.fill,
    stroke: piece.stroke,
    label: piece.name,
  });
  player.wood -= piece.cost;
}

function collectPickups(entity) {
  world.pickups = world.pickups.filter((pickup) => {
    if (!entity.alive || distance(entity, pickup) > entity.radius + pickup.radius + 6) return true;
    const data = CONTENT.pickups[pickup.kind];
    if (pickup.kind === 'ammo') entity.ammo += data.amount;
    if (pickup.kind === 'shield') entity.shield = Math.min(100, entity.shield + data.amount);
    if (pickup.kind === 'medkit') entity.health = Math.min(100, entity.health + data.amount);
    if (pickup.kind === 'wood') entity.wood += data.amount;
    return false;
  });
}

function applyStormDamage(entity, dt) {
  if (entity.alive && distance(entity, world.storm) > world.storm.radius) {
    inflictDamage(entity, world.storm.damagePerSecond * dt, 'the storm');
  }
}

function updateBullets(dt) {
  world.bullets = world.bullets.filter((bullet) => {
    bullet.x += bullet.vx * dt;
    bullet.y += bullet.vy * dt;
    bullet.ttl -= dt;
    if (bullet.ttl <= 0) return false;
    const block = [...world.structures, ...world.builds].find((item) => pointHitsRect(bullet, item));
    if (block) {
      if (Number.isFinite(block.maxHealth)) block.health -= bullet.damage;
      return false;
    }
    if (bullet.ownerType === 'player') {
      for (const bot of world.bots) {
        if (bot.alive && distance(bot, bullet) < bot.radius + bullet.radius) {
          inflictDamage(bot, bullet.damage, bullet.ownerId);
          return false;
        }
      }
    }
    for (const player of world.players.values()) {
      if (player.id !== bullet.ownerId && player.alive && distance(player, bullet) < player.radius + bullet.radius) {
        inflictDamage(player, bullet.damage, bullet.ownerId);
        return false;
      }
    }
    return bullet.x > -20 && bullet.y > -20 && bullet.x < WORLD.width + 20 && bullet.y < WORLD.height + 20;
  });
  world.builds = world.builds.filter((build) => build.health > 0);
}

function inflictDamage(target, amount, sourceId) {
  if (!target.alive) return;
  let remaining = amount;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, remaining);
    target.shield -= absorbed;
    remaining -= absorbed;
  }
  target.health -= remaining;
  if (target.health > 0) return;
  target.alive = false;
  target.health = 0;
  const sourceLabel = formatSource(sourceId);
  world.feed.unshift(`${sourceLabel} eliminated ${target.name}.`);
  world.feed.length = Math.min(world.feed.length, 8);
  if (target.id?.startsWith('bot_')) {
    world.pickups.push({ id: `drop_${Math.random().toString(36).slice(2, 7)}`, kind: 'wood', x: target.x - 10, y: target.y + 10, radius: 14 });
    world.pickups.push({ id: `drop_${Math.random().toString(36).slice(2, 7)}`, kind: 'ammo', x: target.x + 10, y: target.y - 10, radius: 14 });
    setTimeout(() => {
      Object.assign(target, spawnBot(Number(target.id.split('_')[1] || 0)), { id: target.id, name: target.name });
    }, 5000);
    return;
  }
  if (sourceId !== 'the storm' && world.players.has(sourceId)) {
    world.players.get(sourceId).eliminations += 1;
  }
  target.respawnTimer = 4;
}

function updateRespawns(dt) {
  for (const player of world.players.values()) {
    if (player.alive || player.respawnTimer <= 0) continue;
    player.respawnTimer = Math.max(0, player.respawnTimer - dt);
    if (player.respawnTimer === 0) {
      const fresh = spawnPlayer();
      Object.assign(player, fresh, {
        id: player.id,
        name: player.name,
        skinId: player.skinId,
        pickaxeId: player.pickaxeId,
        buildId: player.buildId,
      });
      world.feed.unshift(`${player.name} redeployed.`);
      world.feed.length = Math.min(world.feed.length, 8);
    }
  }
}

function updateStorm(dt) {
  world.storm.radius = Math.max(world.storm.targetRadius, world.storm.radius - 7 * dt);
}

function broadcastState() {
  const payload = JSON.stringify({
    type: 'state',
    tick: world.tick,
    storm: world.storm,
    feed: world.feed,
    pickups: world.pickups,
    builds: world.builds,
    structures: world.structures,
    players: Array.from(world.players.values()).map(serializePlayer),
    bots: world.bots.map(serializeBot),
    bullets: world.bullets,
  });
  for (const stream of eventStreams.values()) {
    stream.write(`data: ${payload}\n\n`);
  }
}

function serializePlayer(player) {
  return {
    id: player.id,
    name: player.name,
    x: player.x,
    y: player.y,
    radius: player.radius,
    angle: player.angle,
    health: player.health,
    shield: player.shield,
    ammo: player.ammo,
    wood: player.wood,
    eliminations: player.eliminations,
    alive: player.alive,
    skinId: player.skinId,
    pickaxeId: player.pickaxeId,
    buildId: player.buildId,
    teamMode: player.teamMode,
    respawnTimer: player.respawnTimer,
  };
}

function serializeBot(bot) {
  return {
    id: bot.id,
    name: bot.name,
    x: bot.x,
    y: bot.y,
    radius: bot.radius,
    angle: bot.angle,
    health: bot.health,
    shield: bot.shield,
    alive: bot.alive,
    color: bot.color,
  };
}

function gameTick() {
  const dt = 1 / 30;
  world.tick += 1;
  updateStorm(dt);
  for (const player of world.players.values()) updatePlayer(player, dt);
  updateBots(dt);
  updateBullets(dt);
  updateRespawns(dt);
  broadcastState();
}

function collidesWithAnyBlock(circle) {
  return [...world.structures, ...world.builds].some((block) => circleHitsRect(circle, block));
}

function circleHitsRect(circle, block) {
  const nearestX = clamp(circle.x, block.x, block.x + block.width);
  const nearestY = clamp(circle.y, block.y, block.y + block.height);
  return distance(circle, { x: nearestX, y: nearestY }) < circle.radius;
}

function pointHitsRect(point, block) {
  return point.x > block.x && point.x < block.x + block.width && point.y > block.y && point.y < block.y + block.height;
}

function nearestLivingPlayer(bot) {
  let best = null;
  let bestDistance = Infinity;
  for (const player of world.players.values()) {
    if (!player.alive) continue;
    const dist = distance(bot, player);
    if (dist < bestDistance) {
      best = player;
      bestDistance = dist;
    }
  }
  return best;
}

function formatSource(id) {
  if (id === 'the storm') return 'The storm';
  if (id?.startsWith('bot_')) return world.bots.find((bot) => bot.id === id)?.name ?? 'A rival';
  return world.players.get(id)?.name ?? 'A builder';
}

function writeJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function angleTo(a, b) {
  return Math.atan2(b.y - a.y, b.x - a.x);
}

function random(min, max) {
  return Math.random() * (max - min) + min;
}

server.listen(PORT, () => {
  console.log(`Stormforge Royale listening on http://localhost:${PORT}`);
});

setInterval(gameTick, 1000 / 30);
