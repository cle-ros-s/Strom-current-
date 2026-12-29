const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const startOverlay = document.getElementById("startOverlay");
const startBtn = document.getElementById("startBtn");
const hudSpeed = document.getElementById("hud-speed");
const hudCurrent = document.getElementById("hud-current");
const hudHealth = document.getElementById("hud-health");
const healthFill = document.getElementById("healthFill");
const hudSupplies = document.getElementById("hud-supplies");
const hudScore = document.getElementById("hud-score");
const hudLevel = document.getElementById("hud-level");
const hudTimer = document.getElementById("hud-timer");
const muteBtn = document.getElementById("muteBtn");
const pauseBtn = document.getElementById("pauseBtn");
const restartBtn = document.getElementById("restartBtn");

const LOGICAL_WIDTH = 960;
const LOGICAL_HEIGHT = 540;
const HORIZON_Y = 148;
const SHORE_Y = 472;

const keys = new Set();
let gameRunning = false;
let lastTime = 0;
let elapsed = 0;

// Storm clouds
const clouds = [
  { x: 90, y: 38, scale: 1.3, speed: 16 },
  { x: 340, y: 26, scale: 1.6, speed: 12 },
  { x: 610, y: 44, scale: 1.4, speed: 18 },
  { x: 840, y: 30, scale: 1.25, speed: 14 },
];

// Rain particles for stormy weather
const raindrops = Array.from({ length: 200 }, () => ({
  x: Math.random() * LOGICAL_WIDTH,
  y: Math.random() * LOGICAL_HEIGHT,
  len: 12 + Math.random() * 14,
  speed: 480 + Math.random() * 200,
}));

// Wind streaks for strong gusts
const windStreaks = Array.from({ length: 14 }, () => ({
  x: Math.random() * LOGICAL_WIDTH,
  y: 40 + Math.random() * (LOGICAL_HEIGHT - 80),
  len: 45 + Math.random() * 65,
  speed: 260 + Math.random() * 160,
  alpha: 0.08 + Math.random() * 0.14,
}));

let windGust = 1.0;

// Lightning state
let lightningAlpha = 0;
let nextLightningTimer = 3.5;

// Coastal islands (navigable around, with collision)
const islands = [
  { x: 230, y: 270, rx: 56, ry: 34, hasLighthouse: true },
  { x: 710, y: 350, rx: 68, ry: 40, hasLighthouse: false },
];

// Storm current zones in the ocean (direction & strength vary over time)
const currents = [
  {
    x: 160,
    y: 190,
    width: 320,
    height: 64,
    baseAngle: 0.15,
    turnSpeed: 0.22,
    baseStrength: 95,
    freq: 0.7,
    phase: 0,
    vx: 0,
    vy: 0,
    strength: 0,
    label: "North Rip",
  },
  {
    x: 460,
    y: 385,
    width: 380,
    height: 68,
    baseAngle: Math.PI - 0.15,
    turnSpeed: -0.18,
    baseStrength: 105,
    freq: 0.55,
    phase: 2.1,
    vx: 0,
    vy: 0,
    strength: 0,
    label: "South Eddy",
  },
];

// Coastal rocks / shoals
const rocks = [
  { x: 120, y: 380, r: 22 },
  { x: 430, y: 240, r: 26 },
  { x: 560, y: 300, r: 20 },
  { x: 840, y: 235, r: 24 },
  { x: 360, y: 430, r: 18 },
];

// Dangerous objects (spiked sea mines / wreckage hazards)
const hazards = [
  { x: 320, y: 215, r: 14, bobPhase: 0.4, vx: 42, vy: 18 },
  { x: 510, y: 410, r: 15, bobPhase: 1.8, vx: -50, vy: -22 },
  { x: 640, y: 220, r: 14, bobPhase: 3.1, vx: 36, vy: 28 },
];

// Floating survival resources (food, energy, rescue supplies)
const RESOURCE_TYPES = [
  { type: "food", label: "Food Ration", color: "#f4a261", heal: 15, points: 50 },
  { type: "energy", label: "Energy Pack", color: "#ffd166", heal: 10, points: 50 },
  { type: "rescue", label: "Rescue Supply", color: "#4cc9a0", heal: 25, points: 100 },
];

const resources = [
  { x: 290, y: 360, r: 12, kind: RESOURCE_TYPES[0], bobPhase: 0.2 },
  { x: 520, y: 230, r: 12, kind: RESOURCE_TYPES[1], bobPhase: 1.5 },
  { x: 780, y: 290, r: 13, kind: RESOURCE_TYPES[2], bobPhase: 2.7 },
];

// Safe destination beacon along the shoreline
const safeZone = {
  x: 840,
  y: SHORE_Y + 26,
  r: 26,
};

// Interactive environmental switch & water gate
const envSwitch = {
  x: 340,
  y: 205,
  r: 15,
  activated: false,
};

const waterGate = {
  x: 615,
  y: SHORE_Y - 115,
  width: 16,
  height: 145,
  open: false,
};

let suppliesCollected = 0;
let levelSuppliesCollected = 0;
let score = 0;
let level = 1;
let timeRemaining = 45;
let levelCompletePending = false;
let isPaused = false;

// Player character
const player = {
  x: 150,
  y: 310,
  vx: 0,
  vy: 0,
  radius: 14,
  speed: 195,
  accel: 1100,
  friction: 8,
  dir: "down", // "up" | "down" | "left" | "right"
  animTimer: 0,
  animFrame: 0, // 0..3
  isMoving: false,
  health: 100,
  maxHealth: 100,
  invulnTimer: 0,
  wake: [],
};

function setupCanvas() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = LOGICAL_WIDTH * dpr;
  canvas.height = LOGICAL_HEIGHT * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function handleKeyDown(e) {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) {
    e.preventDefault();
  }
  if (!gameRunning && (e.key === "Enter" || e.key === " ")) {
    gameRunning = true;
    startOverlay.classList.add("hidden");
    return;
  }
  keys.add(e.key.toLowerCase());
}

function handleKeyUp(e) {
  keys.delete(e.key.toLowerCase());
}

function handleWindowBlur() {
  keys.clear();
}

function getActiveCurrent(x, y) {
  const activeList = level === 1 ? currents.slice(0, 1) : currents;
  for (const c of activeList) {
    if (x >= c.x && x <= c.x + c.width && y >= c.y && y <= c.y + c.height) {
      return c;
    }
  }
  return null;
}

function damagePlayer(amount) {
  player.health = Math.max(0, player.health - amount);
  updateHealthHUD();
  if (player.health <= 0) {
    triggerGameOver();
  }
}

function updateHealthHUD() {
  const pct = Math.round((player.health / player.maxHealth) * 100);
  hudHealth.textContent = `${pct}%`;
  healthFill.style.width = `${pct}%`;
}

function triggerGameOver(reason = "The storm overwhelmed you. Watch out for sea mines and hazardous currents.") {
  gameRunning = false;
  const title = startOverlay.querySelector("h2");
  const desc = startOverlay.querySelector("p");
  if (title) title.textContent = reason.includes("Time") ? "TIME'S UP — GAME OVER" : "GAME OVER";
  if (desc) desc.textContent = `${reason} Final Score: ${score} (Level ${level})`;
  startBtn.textContent = "Play Again";
  startOverlay.classList.remove("hidden");
}

function resetPlayer() {
  player.x = 150;
  player.y = 310;
  player.vx = 0;
  player.vy = 0;
  player.health = player.maxHealth;
  player.invulnTimer = 0;
  player.wake = [];
  suppliesCollected = 0;
  levelSuppliesCollected = 0;
  score = 0;
  level = 1;
  timeRemaining = 45;
  envSwitch.activated = false;
  waterGate.open = false;
  hudSupplies.textContent = "Supplies: 0";
  hudScore.textContent = "Score: 0";
  hudLevel.textContent = "Level: 1";
  hudTimer.textContent = "Time: 45s";
  updateHealthHUD();
}

function addScore(points) {
  score += points;
  hudScore.textContent = `Score: ${score}`;
}

function getLevelResourceCap() {
  return level >= 2 ? Math.min(4, level) + 1 : Infinity;
}

function collectResources() {
  const cap = getLevelResourceCap();
  if (levelSuppliesCollected >= cap) return;

  for (let i = resources.length - 1; i >= 0; i--) {
    const res = resources[i];
    const dist = Math.hypot(player.x - res.x, player.y - res.y);
    if (dist < player.radius + res.r) {
      player.health = Math.min(player.maxHealth, player.health + res.kind.heal);
      updateHealthHUD();
      suppliesCollected += 1;
      levelSuppliesCollected += 1;
      hudSupplies.textContent =
        level >= 2
          ? `Supplies: ${levelSuppliesCollected}/${cap}`
          : `Supplies: ${suppliesCollected}`;
      addScore(res.kind.points);
      if (typeof StromAudio !== "undefined") StromAudio.playCollect();

      // Respawn at a new floating position
      res.x = 80 + Math.random() * (LOGICAL_WIDTH - 160);
      res.y = HORIZON_Y + 36 + Math.random() * (SHORE_Y - HORIZON_Y - 60);
      res.kind = RESOURCE_TYPES[Math.floor(Math.random() * RESOURCE_TYPES.length)];
      break;
    }
  }
}

function getRequiredSupplies() {
  return level === 1 ? 0 : Math.min(4, level);
}

function triggerLevel1Victory() {
  gameRunning = false;
  levelCompletePending = true;
  const title = startOverlay.querySelector("h2");
  const desc = startOverlay.querySelector("p");
  if (title) title.textContent = "VICTORY!";
  if (desc) {
    desc.textContent = `You survived the storm and reached the safe rescue destination! Final Score: ${score}`;
  }
  startBtn.textContent = "Continue to Level 2";
  startOverlay.classList.remove("hidden");
}

function checkSafeDestination() {
  const required = getRequiredSupplies();
  if (levelSuppliesCollected < required) return;

  const dist = Math.hypot(player.x - safeZone.x, player.y - safeZone.y);
  if (dist < player.radius + safeZone.r) {
    addScore(200);
    if (typeof StromAudio !== "undefined") StromAudio.playLevelComplete();
    if (level === 1) {
      triggerLevel1Victory();
      return;
    }
    level += 1;
    levelSuppliesCollected = 0;
    timeRemaining = Math.max(25, 45 - (level - 1) * 3);
    hudLevel.textContent = `Level: ${level}`;
    hudTimer.textContent = `Time: ${Math.ceil(timeRemaining)}s`;
    // Relocate safe destination to the opposite side of the shoreline
    safeZone.x = safeZone.x > LOGICAL_WIDTH * 0.5 ? 110 + Math.random() * 180 : 660 + Math.random() * 200;
  }
}

function resolveCircleCollision(cx, cy, cr, bounce = 0.25) {
  const dx = player.x - cx;
  const dy = player.y - cy;
  const dist = Math.hypot(dx, dy);
  const minDist = player.radius + cr;
  if (dist < minDist && dist > 0.0001) {
    const nx = dx / dist;
    const ny = dy / dist;
    player.x = cx + nx * minDist;
    player.y = cy + ny * minDist;

    // Remove inward velocity component so player slides smoothly without passing through
    const vn = player.vx * nx + player.vy * ny;
    if (vn < 0) {
      player.vx -= (1 + bounce) * vn * nx;
      player.vy -= (1 + bounce) * vn * ny;
    }
    return true;
  }
  return false;
}

function resolveCollisions() {
  const activeRocks = level === 1 ? rocks.slice(0, 2) : rocks;
  const activeHazards = level === 1 ? hazards.slice(0, 1) : hazards;

  for (let pass = 0; pass < 2; pass++) {
    // Rocks
    for (const rock of activeRocks) {
      resolveCircleCollision(rock.x, rock.y, rock.r, 0.2);
    }

    // Dangerous objects
    for (const h of activeHazards) {
      if (resolveCircleCollision(h.x, h.y, h.r, 0.65) && player.invulnTimer <= 0) {
        player.invulnTimer = 0.8;
        damagePlayer(20);
      }
    }

    // Islands (elliptical)
    for (const isl of islands) {
      const dx = player.x - isl.x;
      const dy = player.y - isl.y;
      const rx = isl.rx + player.radius;
      const ry = isl.ry + player.radius;
      const normX = dx / rx;
      const normY = dy / ry;
      const distSq = normX * normX + normY * normY;
      if (distSq < 1 && distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        player.x = isl.x + (normX / dist) * rx;
        player.y = isl.y + (normY / dist) * ry;

        const nx = normX / dist;
        const ny = normY / dist;
        const vn = player.vx * nx + player.vy * ny;
        if (vn < 0) {
          player.vx -= 1.15 * vn * nx;
          player.vy -= 1.15 * vn * ny;
        }
      }
    }

    // Closed water gate (AABB vs player circle)
    if (!waterGate.open) {
      const closestX = Math.max(waterGate.x, Math.min(player.x, waterGate.x + waterGate.width));
      const closestY = Math.max(waterGate.y, Math.min(player.y, waterGate.y + waterGate.height));
      resolveCircleCollision(closestX, closestY, 0, 0.2);
    }
  }
}

function checkEnvSwitch() {
  if (envSwitch.activated) return;
  const dist = Math.hypot(player.x - envSwitch.x, player.y - envSwitch.y);
  if (dist < player.radius + envSwitch.r) {
    envSwitch.activated = true;
    waterGate.open = true;
    // Redirect primary current toward the opened safe route
    currents[0].baseAngle += Math.PI;
  }
}

function update(dt) {
  elapsed += dt;

  // Oscillating strong wind gusts (intensified on level 2+)
  const stormBoost = level >= 2 ? 0.35 : 0;
  windGust = 0.8 + stormBoost + 0.55 * (0.5 + 0.5 * Math.sin(elapsed * 0.65));

  // Drift storm clouds (accelerated by wind gusts)
  for (const cloud of clouds) {
    cloud.x += cloud.speed * windGust * dt;
    if (cloud.x > LOGICAL_WIDTH + 140) {
      cloud.x = -140;
    }
  }

  // Update rain (slanted by strong wind)
  for (const drop of raindrops) {
    drop.x -= drop.speed * 0.32 * windGust * dt;
    drop.y += drop.speed * dt;
    if (drop.y > LOGICAL_HEIGHT) {
      drop.y = -20;
      drop.x = Math.random() * (LOGICAL_WIDTH + 180);
    }
  }

  // Update wind streaks
  for (const w of windStreaks) {
    w.x -= w.speed * windGust * dt;
    if (w.x + w.len < 0) {
      w.x = LOGICAL_WIDTH + 40;
      w.y = 40 + Math.random() * (LOGICAL_HEIGHT - 80);
    }
  }

  // Update changing ocean currents (strength scales with level)
  const levelScale = 1 + (level - 1) * 0.18;
  for (const c of currents) {
    const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(elapsed * c.freq + c.phase));
    const angle = c.baseAngle + Math.sin(elapsed * c.turnSpeed + c.phase) * 1.15;
    c.strength = c.baseStrength * pulse * levelScale;
    c.vx = Math.cos(angle) * c.strength;
    c.vy = Math.sin(angle) * c.strength;
  }

  // Move hazards on level 2+
  if (level >= 2) {
    const hazardScale = 1 + (level - 2) * 0.2;
    for (const h of hazards) {
      h.x += h.vx * hazardScale * dt;
      h.y += h.vy * hazardScale * dt;
      if (h.x < 40 || h.x > LOGICAL_WIDTH - 40) h.vx *= -1;
      if (h.y < HORIZON_Y + 30 || h.y > SHORE_Y - 30) h.vy *= -1;
    }
  }

  // Update lightning flash (more frequent on level 2+)
  nextLightningTimer -= dt;
  if (nextLightningTimer <= 0) {
    lightningAlpha = level >= 2 ? 0.85 : 0.65;
    nextLightningTimer = level >= 2 ? 2.2 + Math.random() * 3.5 : 4 + Math.random() * 6;
  }
  if (lightningAlpha > 0) {
    lightningAlpha = Math.max(0, lightningAlpha - dt * 2.4);
  }

  if (!gameRunning) return;

  timeRemaining = Math.max(0, timeRemaining - dt);
  hudTimer.textContent = `Time: ${Math.ceil(timeRemaining)}s`;
  if (timeRemaining <= 0) {
    triggerGameOver("Time ran out before you reached the safe destination.");
    return;
  }

  if (player.invulnTimer > 0) {
    player.invulnTimer = Math.max(0, player.invulnTimer - dt);
  }

  // 4-direction player input
  let ix = 0;
  let iy = 0;
  if (keys.has("w") || keys.has("arrowup")) iy -= 1;
  if (keys.has("s") || keys.has("arrowdown")) iy += 1;
  if (keys.has("a") || keys.has("arrowleft")) ix -= 1;
  if (keys.has("d") || keys.has("arrowright")) ix += 1;

  if (ix !== 0 || iy !== 0) {
    const len = Math.hypot(ix, iy);
    ix /= len;
    iy /= len;

    // Update facing direction
    if (Math.abs(ix) > Math.abs(iy)) {
      player.dir = ix > 0 ? "right" : "left";
    } else {
      player.dir = iy > 0 ? "down" : "up";
    }

    player.vx += ix * player.accel * dt;
    player.vy += iy * player.accel * dt;
    player.isMoving = true;
  } else {
    player.isMoving = false;
  }

  // Apply storm crosswind push on level 2+
  if (level >= 2) {
    player.vx -= 24 * windGust * dt;
  }

  // Apply storm current force & hazardous current health drain
  const activeCurrent = getActiveCurrent(player.x, player.y);
  if (activeCurrent) {
    player.vx += activeCurrent.vx * 1.5 * dt;
    player.vy += activeCurrent.vy * 1.5 * dt;
    const intensity =
      activeCurrent.strength > 75 ? "Strong" : activeCurrent.strength > 45 ? "Moderate" : "Mild";
    hudCurrent.textContent = `Current: ${activeCurrent.label} (${intensity})`;
    damagePlayer((4 + activeCurrent.strength * 0.05) * dt);
  } else {
    hudCurrent.textContent = "Current: Calm";
  }

  // Smooth damping
  const damp = Math.exp(-player.friction * dt);
  if (!player.isMoving) {
    player.vx *= damp;
    player.vy *= damp;
  }

  // Clamp max speed
  const curSpeed = Math.hypot(player.vx, player.vy);
  if (curSpeed > player.speed) {
    player.vx = (player.vx / curSpeed) * player.speed;
    player.vy = (player.vy / curSpeed) * player.speed;
  }

  player.x += player.vx * dt;
  player.y += player.vy * dt;

  // Keep player within navigable coastal bounds
  player.x = Math.max(24, Math.min(LOGICAL_WIDTH - 24, player.x));
  player.y = Math.max(HORIZON_Y + 18, Math.min(LOGICAL_HEIGHT - 18, player.y));

  resolveCollisions();
  checkEnvSwitch();
  collectResources();
  checkSafeDestination();

  // Advance sprite animation frames
  if (curSpeed > 15) {
    player.animTimer += dt * (4 + curSpeed * 0.04);
    player.animFrame = Math.floor(player.animTimer) % 4;
  } else {
    player.animTimer += dt * 2;
    player.animFrame = 0;
  }

  // Wake / water ripple trail
  if (curSpeed > 18 && player.y < SHORE_Y) {
    player.wake.push({
      x: player.x,
      y: player.y + 8,
      alpha: 0.55,
      size: 5,
    });
  }
  for (let i = player.wake.length - 1; i >= 0; i--) {
    const w = player.wake[i];
    w.alpha -= dt * 0.9;
    w.size += dt * 12;
    if (w.alpha <= 0) {
      player.wake.splice(i, 1);
    }
  }

  hudSpeed.textContent = `Speed: ${Math.round(curSpeed * 0.12)} kn`;
}

function drawSkyAndCoast() {
  // Stormy survival sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, HORIZON_Y);
  skyGrad.addColorStop(0, "#09131c");
  skyGrad.addColorStop(0.55, "#152a3a");
  skyGrad.addColorStop(1, "#274759");
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, HORIZON_Y);

  // Distant pale moon behind storm haze
  ctx.fillStyle = "rgba(190, 220, 235, 0.14)";
  ctx.beginPath();
  ctx.arc(770, 74, 42, 0, Math.PI * 2);
  ctx.fill();

  // Dark layered storm clouds
  for (const c of clouds) {
    ctx.fillStyle = lightningAlpha > 0.2 ? "rgba(42, 62, 80, 0.85)" : "rgba(12, 21, 30, 0.86)";
    ctx.beginPath();
    ctx.arc(c.x, c.y, 22 * c.scale, 0, Math.PI * 2);
    ctx.arc(c.x + 24 * c.scale, c.y - 8 * c.scale, 27 * c.scale, 0, Math.PI * 2);
    ctx.arc(c.x + 50 * c.scale, c.y, 21 * c.scale, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant coastal headland silhouette
  ctx.fillStyle = "#0c1b26";
  ctx.beginPath();
  ctx.moveTo(0, HORIZON_Y);
  ctx.lineTo(130, HORIZON_Y - 32);
  ctx.lineTo(250, HORIZON_Y - 14);
  ctx.lineTo(380, HORIZON_Y);
  ctx.closePath();
  ctx.fill();
}

function drawOcean() {
  const oceanGrad = ctx.createLinearGradient(0, HORIZON_Y, 0, SHORE_Y);
  oceanGrad.addColorStop(0, "#092638");
  oceanGrad.addColorStop(0.55, "#071e2e");
  oceanGrad.addColorStop(1, "#0d3547");
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, HORIZON_Y, LOGICAL_WIDTH, SHORE_Y - HORIZON_Y);

  // Choppy animated storm wave lines & whitecaps
  ctx.lineWidth = 2;
  for (let row = 0; row < 7; row++) {
    const baseY = HORIZON_Y + 22 + row * 44;
    ctx.strokeStyle = row % 2 === 0 ? "rgba(165, 225, 245, 0.22)" : "rgba(120, 190, 220, 0.14)";
    ctx.beginPath();
    for (let x = 0; x <= LOGICAL_WIDTH; x += 18) {
      const y =
        baseY +
        Math.sin(x * 0.035 + elapsed * 3.4 + row) * 5.5 +
        Math.cos(x * 0.015 - elapsed * 1.8) * 2.5;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Storm current zones (visualized with live directional arrows & strength)
  const activeCurrents = level === 1 ? currents.slice(0, 1) : currents;
  for (const c of activeCurrents) {
    const alpha = 0.06 + (c.strength / 110) * 0.14;
    ctx.fillStyle = `rgba(72, 202, 228, ${alpha.toFixed(3)})`;
    ctx.fillRect(c.x, c.y, c.width, c.height);

    const angle = Math.atan2(c.vy, c.vx);
    const arrowAlpha = (0.28 + (c.strength / 110) * 0.5).toFixed(3);
    ctx.strokeStyle = `rgba(144, 224, 239, ${arrowAlpha})`;
    ctx.fillStyle = `rgba(144, 224, 239, ${arrowAlpha})`;
    ctx.lineWidth = 2;

    const cols = 4;
    const rows = 2;
    const pulseOffset = ((elapsed * (25 + c.strength * 0.35)) % 24) - 12;

    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const ax = c.x + ((col + 0.5) / cols) * c.width + Math.cos(angle) * pulseOffset;
        const ay = c.y + ((r + 0.5) / rows) * c.height + Math.sin(angle) * pulseOffset;

        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(angle);

        // Arrow shaft
        ctx.beginPath();
        ctx.moveTo(-10, 0);
        ctx.lineTo(8, 0);
        ctx.stroke();

        // Arrowhead
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(4, -4.5);
        ctx.lineTo(4, 4.5);
        ctx.closePath();
        ctx.fill();

        ctx.restore();
      }
    }
  }
}

function drawIslands() {
  for (const isl of islands) {
    // Churning surf ring
    ctx.strokeStyle = "rgba(210, 240, 250, 0.32)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(
      isl.x,
      isl.y,
      isl.rx + 6 + Math.sin(elapsed * 3) * 2,
      isl.ry + 5 + Math.sin(elapsed * 3) * 1.5,
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();

    // Wet sand shore
    ctx.fillStyle = "#9c8559";
    ctx.beginPath();
    ctx.ellipse(isl.x, isl.y, isl.rx, isl.ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rocky / grassy island interior
    ctx.fillStyle = "#2d4a3e";
    ctx.beginPath();
    ctx.ellipse(isl.x, isl.y - 3, isl.rx * 0.72, isl.ry * 0.68, 0, 0, Math.PI * 2);
    ctx.fill();

    // Optional weathered lighthouse beacon
    if (isl.hasLighthouse) {
      ctx.fillStyle = "#cfd8dc";
      ctx.fillRect(isl.x - 5, isl.y - 32, 10, 24);
      ctx.fillStyle = "#b83b2a";
      ctx.fillRect(isl.x - 6, isl.y - 22, 12, 6);
      ctx.fillStyle = "#ffe082";
      ctx.beginPath();
      ctx.arc(isl.x, isl.y - 34, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawShoreline() {
  // Sandy beach
  const sandGrad = ctx.createLinearGradient(0, SHORE_Y, 0, LOGICAL_HEIGHT);
  sandGrad.addColorStop(0, "#d9be8b");
  sandGrad.addColorStop(1, "#b8965d");
  ctx.fillStyle = sandGrad;
  ctx.fillRect(0, SHORE_Y, LOGICAL_WIDTH, LOGICAL_HEIGHT - SHORE_Y);

  // Animated seafoam along shore
  ctx.strokeStyle = "rgba(240, 250, 255, 0.7)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let x = 0; x <= LOGICAL_WIDTH; x += 20) {
    const y = SHORE_Y + Math.sin(x * 0.03 + elapsed * 3) * 3;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function drawRocks() {
  const activeRocks = level === 1 ? rocks.slice(0, 2) : rocks;
  for (const rock of activeRocks) {
    // Foam ring
    ctx.strokeStyle = "rgba(215, 244, 255, 0.35)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(rock.x, rock.y, rock.r + 4 + Math.sin(elapsed * 3) * 1.5, 0, Math.PI * 2);
    ctx.stroke();

    // Rock body
    ctx.fillStyle = "#3b4852";
    ctx.beginPath();
    ctx.arc(rock.x, rock.y, rock.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#556673";
    ctx.beginPath();
    ctx.arc(rock.x - rock.r * 0.25, rock.y - rock.r * 0.25, rock.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSwitchAndGate() {
  // Environmental switch buoy
  ctx.save();
  ctx.strokeStyle = envSwitch.activated ? "#4cc9a0" : "#ffd166";
  ctx.fillStyle = envSwitch.activated ? "rgba(76, 201, 160, 0.25)" : "rgba(255, 209, 102, 0.25)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(envSwitch.x, envSwitch.y, envSwitch.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = envSwitch.activated ? "#4cc9a0" : "#ffd166";
  ctx.font = "bold 9px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(envSwitch.activated ? "OPEN" : "GATE SW", envSwitch.x, envSwitch.y + 3);
  ctx.restore();

  // Water gate barrier
  if (!waterGate.open) {
    ctx.fillStyle = "#5c6b73";
    ctx.fillRect(waterGate.x, waterGate.y, waterGate.width, waterGate.height);
    ctx.strokeStyle = "#e76f51";
    ctx.lineWidth = 2;
    ctx.strokeRect(waterGate.x, waterGate.y, waterGate.width, waterGate.height);
  } else {
    ctx.strokeStyle = "rgba(76, 201, 160, 0.35)";
    ctx.setLineDash([5, 5]);
    ctx.strokeRect(waterGate.x, waterGate.y, waterGate.width, waterGate.height);
    ctx.setLineDash([]);
  }
}

function drawSafeZone() {
  const required = getRequiredSupplies();
  const unlocked = levelSuppliesCollected >= required;
  const pulse = 1 + Math.sin(elapsed * 4) * 0.12;
  ctx.save();
  ctx.strokeStyle = unlocked ? "rgba(76, 201, 160, 0.85)" : "rgba(244, 162, 97, 0.7)";
  ctx.fillStyle = unlocked ? "rgba(76, 201, 160, 0.18)" : "rgba(244, 162, 97, 0.12)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(safeZone.x, safeZone.y, safeZone.r * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = unlocked ? "#d8fff1" : "#ffe0b5";
  ctx.font = "bold 10px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(unlocked ? "SAFE" : `NEED ${required - levelSuppliesCollected}`, safeZone.x, safeZone.y + 3);
  ctx.restore();
}

function drawResources() {
  for (const res of resources) {
    const bob = Math.sin(elapsed * 2.8 + res.bobPhase) * 2.5;
    const ry = res.y + bob;

    // Soft glow ring
    ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(res.x, ry, res.r + 4, 0, Math.PI * 2);
    ctx.stroke();

    // Floating crate / pack
    ctx.fillStyle = res.kind.color;
    ctx.beginPath();
    ctx.roundRect(res.x - 9, ry - 9, 18, 18, 4);
    ctx.fill();

    // Icon mark
    ctx.fillStyle = "#0b1c26";
    ctx.font = "bold 11px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const symbol = res.kind.type === "food" ? "F" : res.kind.type === "energy" ? "E" : "+";
    ctx.fillText(symbol, res.x, ry + 0.5);
  }
}

function drawHazards() {
  const activeHazards = level === 1 ? hazards.slice(0, 1) : hazards;
  for (const h of activeHazards) {
    const bob = Math.sin(elapsed * 3.2 + h.bobPhase) * 2;
    const hy = h.y + bob;

    // Warning spikes
    ctx.strokeStyle = "#8d2b24";
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + elapsed * 0.4;
      ctx.beginPath();
      ctx.moveTo(h.x + Math.cos(a) * (h.r - 2), hy + Math.sin(a) * (h.r - 2));
      ctx.lineTo(h.x + Math.cos(a) * (h.r + 5), hy + Math.sin(a) * (h.r + 5));
      ctx.stroke();
    }

    // Mine body
    ctx.fillStyle = "#2b2d30";
    ctx.beginPath();
    ctx.arc(h.x, hy, h.r, 0, Math.PI * 2);
    ctx.fill();

    // Blinking hazard light
    const blink = Math.sin(elapsed * 6 + h.bobPhase) > 0;
    ctx.fillStyle = blink ? "#ff4d4d" : "#7a1c1c";
    ctx.beginPath();
    ctx.arc(h.x, hy - 2, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPlayer() {
  // Water ripple / wake particles
  for (const w of player.wake) {
    ctx.strokeStyle = `rgba(215, 245, 255, ${w.alpha})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w.x, w.y, w.size, 0, Math.PI * 2);
    ctx.stroke();
  }

  const inWater = player.y < SHORE_Y;
  const stride = [0, 3, 0, -3][player.animFrame];
  const idleBob = Math.sin(elapsed * 4) * 1.4;
  const yOffset = inWater ? idleBob : Math.abs(stride) * -0.4;

  ctx.save();
  ctx.translate(player.x, player.y + yOffset);
  if (player.invulnTimer > 0 && Math.floor(elapsed * 16) % 2 === 0) {
    ctx.globalAlpha = 0.45;
  }

  // Shadow
  ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
  ctx.beginPath();
  ctx.ellipse(0, 12, 10, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Legs / stride (visible on shore or wading)
  if (!inWater) {
    ctx.fillStyle = "#1d2d3a";
    if (player.dir === "left" || player.dir === "right") {
      ctx.fillRect(-3 + stride, 5, 4, 8);
      ctx.fillRect(-1 - stride, 5, 4, 8);
    } else {
      ctx.fillRect(-5, 5 + stride * 0.5, 4, 8);
      ctx.fillRect(1, 5 - stride * 0.5, 4, 8);
    }
  }

  // Torso (survival jacket)
  ctx.fillStyle = "#e76f51";
  ctx.fillRect(-7, -6, 14, 13);

  // Animated arms
  ctx.fillStyle = "#d95d39";
  if (player.dir === "left" || player.dir === "right") {
    ctx.fillRect(-2 - stride * 0.8, -4, 4, 9);
  } else {
    ctx.fillRect(-10, -4 - stride * 0.6, 3, 9);
    ctx.fillRect(7, -4 + stride * 0.6, 3, 9);
  }

  // Head
  ctx.fillStyle = "#f1c27d";
  ctx.beginPath();
  ctx.arc(0, -11, 6.5, 0, Math.PI * 2);
  ctx.fill();

  // Storm hood / hair
  ctx.fillStyle = "#264653";
  ctx.beginPath();
  ctx.arc(0, -13, 6.5, Math.PI, 0);
  ctx.fill();

  // Directional eyes
  ctx.fillStyle = "#111";
  if (player.dir === "down") {
    ctx.fillRect(-3, -11, 2, 2);
    ctx.fillRect(1, -11, 2, 2);
  } else if (player.dir === "left") {
    ctx.fillRect(-5, -11, 2, 2);
  } else if (player.dir === "right") {
    ctx.fillRect(3, -11, 2, 2);
  }

  ctx.restore();
}

function drawWeather() {
  // Sweeping strong wind streaks
  for (const w of windStreaks) {
    ctx.strokeStyle = `rgba(185, 220, 238, ${(w.alpha * windGust).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(w.x, w.y);
    ctx.lineTo(w.x + w.len, w.y + 4);
    ctx.stroke();
  }

  // Slanted storm rain
  ctx.strokeStyle = "rgba(195, 225, 240, 0.32)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (const drop of raindrops) {
    ctx.moveTo(drop.x, drop.y);
    ctx.lineTo(drop.x - drop.len * 0.32 * windGust, drop.y + drop.len);
  }
  ctx.stroke();

  // Lightning flash overlay
  if (lightningAlpha > 0) {
    ctx.fillStyle = `rgba(215, 235, 255, ${lightningAlpha * 0.35})`;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }
}

function drawLevelGuide() {
  if (level !== 1 || !gameRunning) return;
  ctx.save();
  ctx.fillStyle = "rgba(7, 22, 34, 0.72)";
  ctx.beginPath();
  ctx.roundRect(170, 160, 620, 28, 8);
  ctx.fill();

  ctx.fillStyle = "#cdeeff";
  ctx.font = "600 12.5px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(
    "Level 1 Guide: Watch the water arrows — currents shift over time. Steer with WASD / Arrows to reach SAFE!",
    LOGICAL_WIDTH / 2,
    174
  );
  ctx.restore();
}

function render() {
  ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  drawSkyAndCoast();
  drawOcean();
  drawShoreline();
  drawSwitchAndGate();
  drawSafeZone();
  drawIslands();
  drawRocks();
  drawResources();
  drawHazards();
  drawPlayer();
  drawWeather();
  drawLevelGuide();
}

function gameLoop(timestamp) {
  const dt = Math.min(0.05, (timestamp - lastTime) / 1000 || 0);
  lastTime = timestamp;

  update(dt);
  render();
  requestAnimationFrame(gameLoop);
}

function togglePause() {
  if (!gameRunning && !isPaused) return;
  isPaused = !isPaused;
  if (isPaused) {
    gameRunning = false;
    const title = startOverlay.querySelector("h2");
    const desc = startOverlay.querySelector("p");
    if (title) title.textContent = "PAUSED";
    if (desc) desc.textContent = "Take a breather from the storm.";
    startBtn.textContent = "Resume";
    startOverlay.classList.remove("hidden");
    if (pauseBtn) pauseBtn.textContent = "Resume";
  } else {
    gameRunning = true;
    startOverlay.classList.add("hidden");
    if (pauseBtn) pauseBtn.textContent = "Pause";
  }
}

startBtn.addEventListener("click", () => {
  if (typeof StromAudio !== "undefined") StromAudio.init();
  if (isPaused) {
    togglePause();
    return;
  }
  if (levelCompletePending) {
    levelCompletePending = false;
    level += 1;
    levelSuppliesCollected = 0;
    envSwitch.activated = false;
    waterGate.open = false;
    timeRemaining = Math.max(25, 45 - (level - 1) * 3);
    hudLevel.textContent = `Level: ${level}`;
    hudTimer.textContent = `Time: ${Math.ceil(timeRemaining)}s`;
    hudSupplies.textContent = `Supplies: 0/${getLevelResourceCap()}`;
    safeZone.x = safeZone.x > LOGICAL_WIDTH * 0.5 ? 110 + Math.random() * 180 : 660 + Math.random() * 200;
  } else if (player.health <= 0 || timeRemaining <= 0) {
    resetPlayer();
  }
  gameRunning = true;
  startOverlay.classList.add("hidden");
});

if (pauseBtn) {
  pauseBtn.addEventListener("click", togglePause);
}

if (restartBtn) {
  restartBtn.addEventListener("click", () => {
    if (typeof StromAudio !== "undefined") StromAudio.init();
    isPaused = false;
    levelCompletePending = false;
    if (pauseBtn) pauseBtn.textContent = "Pause";
    resetPlayer();
    gameRunning = true;
    startOverlay.classList.add("hidden");
  });
}

if (muteBtn) {
  muteBtn.addEventListener("click", () => {
    if (typeof StromAudio !== "undefined") {
      StromAudio.init();
      const isMuted = StromAudio.toggleMute();
      muteBtn.textContent = isMuted ? "Sound: Off" : "Sound: On";
    }
  });
}

window.addEventListener("keydown", handleKeyDown);
window.addEventListener("keyup", handleKeyUp);
window.addEventListener("blur", handleWindowBlur);
window.addEventListener("resize", setupCanvas);

setupCanvas();
requestAnimationFrame(gameLoop);
