const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const startOverlay = document.getElementById("startOverlay");
const startBtn = document.getElementById("startBtn");
const hudSpeed = document.getElementById("hud-speed");
const hudCurrent = document.getElementById("hud-current");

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
const raindrops = Array.from({ length: 140 }, () => ({
  x: Math.random() * LOGICAL_WIDTH,
  y: Math.random() * LOGICAL_HEIGHT,
  len: 10 + Math.random() * 12,
  speed: 420 + Math.random() * 180,
}));

// Lightning state
let lightningAlpha = 0;
let nextLightningTimer = 3.5;

// Coastal islands (navigable around, with collision)
const islands = [
  { x: 230, y: 270, rx: 56, ry: 34, hasLighthouse: true },
  { x: 710, y: 350, rx: 68, ry: 40, hasLighthouse: false },
];

// Storm current zones in the ocean
const currents = [
  { x: 160, y: 190, width: 320, height: 58, vx: 75, vy: 10, label: "Eastward Rip" },
  { x: 460, y: 395, width: 380, height: 64, vx: -85, vy: -12, label: "Backwash Eddy" },
];

// Coastal rocks / shoals
const rocks = [
  { x: 120, y: 380, r: 22 },
  { x: 430, y: 240, r: 26 },
  { x: 560, y: 300, r: 20 },
  { x: 840, y: 235, r: 24 },
  { x: 360, y: 430, r: 18 },
];

// Player boat
const player = {
  x: 150,
  y: 310,
  vx: 0,
  vy: 0,
  angle: 0,
  radius: 16,
  thrust: 280,
  drag: 0.96,
  maxSpeed: 230,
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
  keys.add(e.key.toLowerCase());
}

function handleKeyUp(e) {
  keys.delete(e.key.toLowerCase());
}

function getActiveCurrent(x, y) {
  for (const c of currents) {
    if (x >= c.x && x <= c.x + c.width && y >= c.y && y <= c.y + c.height) {
      return c;
    }
  }
  return null;
}

function update(dt) {
  elapsed += dt;

  // Drift storm clouds
  for (const cloud of clouds) {
    cloud.x += cloud.speed * dt;
    if (cloud.x > LOGICAL_WIDTH + 140) {
      cloud.x = -140;
    }
  }

  // Update rain
  for (const drop of raindrops) {
    drop.x -= drop.speed * 0.25 * dt;
    drop.y += drop.speed * dt;
    if (drop.y > LOGICAL_HEIGHT) {
      drop.y = -20;
      drop.x = Math.random() * (LOGICAL_WIDTH + 120);
    }
  }

  // Update lightning flash
  nextLightningTimer -= dt;
  if (nextLightningTimer <= 0) {
    lightningAlpha = 0.65;
    nextLightningTimer = 4 + Math.random() * 6;
  }
  if (lightningAlpha > 0) {
    lightningAlpha = Math.max(0, lightningAlpha - dt * 2.4);
  }

  if (!gameRunning) return;

  // Player input
  let ax = 0;
  let ay = 0;
  if (keys.has("w") || keys.has("arrowup")) ay -= 1;
  if (keys.has("s") || keys.has("arrowdown")) ay += 1;
  if (keys.has("a") || keys.has("arrowleft")) ax -= 1;
  if (keys.has("d") || keys.has("arrowright")) ax += 1;

  if (ax !== 0 || ay !== 0) {
    const len = Math.hypot(ax, ay);
    ax /= len;
    ay /= len;
    player.vx += ax * player.thrust * dt;
    player.vy += ay * player.thrust * dt;
  }

  // Apply storm current force
  const activeCurrent = getActiveCurrent(player.x, player.y);
  if (activeCurrent) {
    player.vx += activeCurrent.vx * 1.4 * dt;
    player.vy += activeCurrent.vy * 1.4 * dt;
    hudCurrent.textContent = `Current: ${activeCurrent.label}`;
  } else {
    hudCurrent.textContent = "Current: Calm";
  }

  // Water drag
  const dragFactor = Math.pow(player.drag, dt * 60);
  player.vx *= dragFactor;
  player.vy *= dragFactor;

  // Clamp max speed
  const speed = Math.hypot(player.vx, player.vy);
  if (speed > player.maxSpeed) {
    player.vx = (player.vx / speed) * player.maxSpeed;
    player.vy = (player.vy / speed) * player.maxSpeed;
  }

  player.x += player.vx * dt;
  player.y += player.vy * dt;

  // Keep player within navigable ocean bounds
  player.x = Math.max(24, Math.min(LOGICAL_WIDTH - 24, player.x));
  player.y = Math.max(HORIZON_Y + 18, Math.min(SHORE_Y - 18, player.y));

  // Smoothly orient boat toward velocity
  if (speed > 8) {
    const targetAngle = Math.atan2(player.vy, player.vx);
    let diff = targetAngle - player.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    player.angle += diff * Math.min(1, dt * 8);
  }

  // Simple rock collision pushback
  for (const rock of rocks) {
    const dx = player.x - rock.x;
    const dy = player.y - rock.y;
    const dist = Math.hypot(dx, dy);
    const minDist = player.radius + rock.r;
    if (dist < minDist && dist > 0.001) {
      const nx = dx / dist;
      const ny = dy / dist;
      player.x = rock.x + nx * minDist;
      player.y = rock.y + ny * minDist;
      player.vx *= -0.35;
      player.vy *= -0.35;
    }
  }

  // Island collision pushback (elliptical)
  for (const isl of islands) {
    const dx = player.x - isl.x;
    const dy = player.y - isl.y;
    const normX = dx / (isl.rx + player.radius);
    const normY = dy / (isl.ry + player.radius);
    const distSq = normX * normX + normY * normY;
    if (distSq < 1 && distSq > 0.0001) {
      const dist = Math.sqrt(distSq);
      player.x = isl.x + (normX / dist) * (isl.rx + player.radius);
      player.y = isl.y + (normY / dist) * (isl.ry + player.radius);
      player.vx *= -0.3;
      player.vy *= -0.3;
    }
  }

  // Wake trail
  if (speed > 18) {
    player.wake.push({
      x: player.x - Math.cos(player.angle) * 14,
      y: player.y - Math.sin(player.angle) * 14,
      alpha: 0.65,
      size: 4,
    });
  }
  for (let i = player.wake.length - 1; i >= 0; i--) {
    const w = player.wake[i];
    w.alpha -= dt * 0.9;
    w.size += dt * 10;
    if (w.alpha <= 0) {
      player.wake.splice(i, 1);
    }
  }

  hudSpeed.textContent = `Speed: ${Math.round(speed * 0.12)} kn`;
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

  // Dark storm clouds
  ctx.fillStyle = "rgba(16, 28, 38, 0.78)";
  for (const c of clouds) {
    ctx.beginPath();
    ctx.arc(c.x, c.y, 20 * c.scale, 0, Math.PI * 2);
    ctx.arc(c.x + 22 * c.scale, c.y - 7 * c.scale, 25 * c.scale, 0, Math.PI * 2);
    ctx.arc(c.x + 46 * c.scale, c.y, 19 * c.scale, 0, Math.PI * 2);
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

  // Choppy animated storm wave lines
  ctx.strokeStyle = "rgba(155, 215, 235, 0.18)";
  ctx.lineWidth = 2;
  for (let row = 0; row < 7; row++) {
    const baseY = HORIZON_Y + 22 + row * 44;
    ctx.beginPath();
    for (let x = 0; x <= LOGICAL_WIDTH; x += 20) {
      const y = baseY + Math.sin(x * 0.035 + elapsed * 3.1 + row) * 5;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Storm current zones
  for (const c of currents) {
    ctx.fillStyle = "rgba(72, 202, 228, 0.1)";
    ctx.fillRect(c.x, c.y, c.width, c.height);

    ctx.strokeStyle = "rgba(144, 224, 239, 0.32)";
    ctx.lineWidth = 1.5;
    const dir = Math.sign(c.vx);
    for (let i = 0; i < 4; i++) {
      const offset = ((elapsed * 55 * dir + i * 75) % c.width + c.width) % c.width;
      const sx = c.x + offset;
      const sy = c.y + 14 + i * 12;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 24 * dir, sy);
      ctx.stroke();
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
  for (const rock of rocks) {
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

function drawPlayer() {
  // Wake particles
  for (const w of player.wake) {
    ctx.strokeStyle = `rgba(215, 245, 255, ${w.alpha})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w.x, w.y, w.size, 0, Math.PI * 2);
    ctx.stroke();
  }

  const bob = Math.sin(elapsed * 4) * 1.8;

  ctx.save();
  ctx.translate(player.x, player.y + bob);
  ctx.rotate(player.angle);

  // Boat hull
  ctx.fillStyle = "#f4f7f9";
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.quadraticCurveTo(6, -11, -14, -9);
  ctx.lineTo(-16, 9);
  ctx.quadraticCurveTo(6, 11, 18, 0);
  ctx.closePath();
  ctx.fill();

  // Accent stripe
  ctx.fillStyle = "#e76f51";
  ctx.fillRect(-10, -5, 16, 10);

  // Cabin / cockpit
  ctx.fillStyle = "#264653";
  ctx.beginPath();
  ctx.arc(-2, 0, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawWeather() {
  // Slanted storm rain
  ctx.strokeStyle = "rgba(195, 225, 240, 0.28)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (const drop of raindrops) {
    ctx.moveTo(drop.x, drop.y);
    ctx.lineTo(drop.x - drop.len * 0.25, drop.y + drop.len);
  }
  ctx.stroke();

  // Lightning flash overlay
  if (lightningAlpha > 0) {
    ctx.fillStyle = `rgba(215, 235, 255, ${lightningAlpha * 0.35})`;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }
}

function render() {
  ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  drawSkyAndCoast();
  drawOcean();
  drawShoreline();
  drawIslands();
  drawRocks();
  drawPlayer();
  drawWeather();
}

function gameLoop(timestamp) {
  const dt = Math.min(0.05, (timestamp - lastTime) / 1000 || 0);
  lastTime = timestamp;

  update(dt);
  render();
  requestAnimationFrame(gameLoop);
}

startBtn.addEventListener("click", () => {
  gameRunning = true;
  startOverlay.classList.add("hidden");
});

window.addEventListener("keydown", handleKeyDown);
window.addEventListener("keyup", handleKeyUp);
window.addEventListener("resize", setupCanvas);

setupCanvas();
requestAnimationFrame(gameLoop);
