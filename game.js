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

// Coastal clouds
const clouds = [
  { x: 110, y: 46, scale: 1.0, speed: 9 },
  { x: 420, y: 34, scale: 1.25, speed: 6 },
  { x: 740, y: 58, scale: 0.85, speed: 11 },
];

// Storm current zones in the ocean
const currents = [
  { x: 160, y: 215, width: 320, height: 64, vx: 65, vy: 8, label: "Eastward Rip" },
  { x: 480, y: 335, width: 360, height: 70, vx: -75, vy: -10, label: "Backwash Eddy" },
];

// Coastal rocks / shoals
const rocks = [
  { x: 250, y: 300, r: 22 },
  { x: 640, y: 245, r: 26 },
  { x: 790, y: 410, r: 20 },
  { x: 390, y: 420, r: 18 },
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

  // Drift clouds
  for (const cloud of clouds) {
    cloud.x += cloud.speed * dt;
    if (cloud.x > LOGICAL_WIDTH + 120) {
      cloud.x = -120;
    }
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
  // Sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, HORIZON_Y);
  skyGrad.addColorStop(0, "#10283c");
  skyGrad.addColorStop(0.6, "#214e6b");
  skyGrad.addColorStop(1, "#49829e");
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, HORIZON_Y);

  // Sun glow
  ctx.fillStyle = "rgba(255, 224, 150, 0.22)";
  ctx.beginPath();
  ctx.arc(770, 82, 46, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ffe5a3";
  ctx.beginPath();
  ctx.arc(770, 82, 22, 0, Math.PI * 2);
  ctx.fill();

  // Clouds
  ctx.fillStyle = "rgba(226, 242, 250, 0.45)";
  for (const c of clouds) {
    ctx.beginPath();
    ctx.arc(c.x, c.y, 18 * c.scale, 0, Math.PI * 2);
    ctx.arc(c.x + 18 * c.scale, c.y - 6 * c.scale, 22 * c.scale, 0, Math.PI * 2);
    ctx.arc(c.x + 38 * c.scale, c.y, 16 * c.scale, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant coastal headland
  ctx.fillStyle = "#163547";
  ctx.beginPath();
  ctx.moveTo(0, HORIZON_Y);
  ctx.lineTo(130, HORIZON_Y - 28);
  ctx.lineTo(250, HORIZON_Y - 12);
  ctx.lineTo(360, HORIZON_Y);
  ctx.closePath();
  ctx.fill();
}

function drawOcean() {
  const oceanGrad = ctx.createLinearGradient(0, HORIZON_Y, 0, SHORE_Y);
  oceanGrad.addColorStop(0, "#124c6b");
  oceanGrad.addColorStop(0.55, "#0d3a54");
  oceanGrad.addColorStop(1, "#18627a");
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, HORIZON_Y, LOGICAL_WIDTH, SHORE_Y - HORIZON_Y);

  // Animated wave lines
  ctx.strokeStyle = "rgba(173, 232, 255, 0.16)";
  ctx.lineWidth = 2;
  for (let row = 0; row < 6; row++) {
    const baseY = HORIZON_Y + 28 + row * 48;
    ctx.beginPath();
    for (let x = 0; x <= LOGICAL_WIDTH; x += 24) {
      const y = baseY + Math.sin(x * 0.025 + elapsed * 2.2 + row) * 4;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Storm current zones
  for (const c of currents) {
    ctx.fillStyle = "rgba(72, 202, 228, 0.12)";
    ctx.fillRect(c.x, c.y, c.width, c.height);

    ctx.strokeStyle = "rgba(144, 224, 239, 0.35)";
    ctx.lineWidth = 1.5;
    const dir = Math.sign(c.vx);
    for (let i = 0; i < 4; i++) {
      const offset = ((elapsed * 45 * dir + i * 75) % c.width + c.width) % c.width;
      const sx = c.x + offset;
      const sy = c.y + 16 + i * 12;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 22 * dir, sy);
      ctx.stroke();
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

function render() {
  ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  drawSkyAndCoast();
  drawOcean();
  drawShoreline();
  drawRocks();
  drawPlayer();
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
