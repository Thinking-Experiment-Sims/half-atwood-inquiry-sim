import {
  calculateHalfAtwoodFromRest,
  clamp,
  resolveDynamicForces,
  VELOCITY_EPSILON
} from "./halfAtwoodPhysics.js";

const GRAVITY_MPS2 = 10;
const TRACK_LENGTH_M = 3.5; // Extended laboratory track length

/**
 * @param {number} value
 * @param {number} digits
 * @returns {string}
 */
function fmt(value, digits = 2) {
  return Number.isFinite(value) ? value.toFixed(digits) : "--";
}

/**
 * @param {number} value
 * @param {number} digits
 * @returns {string}
 */
function signed(value, digits = 2) {
  const prefix = value > 0 ? "+" : "";
  return `${prefix}${fmt(value, digits)}`;
}

const elements = {
  massTable: /** @type {HTMLInputElement} */ (document.querySelector("#massTable")),
  massHanging: /** @type {HTMLInputElement} */ (document.querySelector("#massHanging")),
  initialPosition: /** @type {HTMLInputElement} */ (document.querySelector("#initialPosition")),
  initialPositionValue: document.querySelector("#initialPositionValue"),
  initialVelocity: /** @type {HTMLInputElement} */ (document.querySelector("#initialVelocity")),
  initialVelocityValue: document.querySelector("#initialVelocityValue"),
  frictionEnabled: /** @type {HTMLInputElement} */ (document.querySelector("#frictionEnabled")),
  mu: /** @type {HTMLInputElement} */ (document.querySelector("#mu")),
  muValue: document.querySelector("#muValue"),
  showForces: /** @type {HTMLInputElement} */ (document.querySelector("#showForces")),
  startBtn: /** @type {HTMLButtonElement} */ (document.querySelector("#startBtn")),
  pauseBtn: /** @type {HTMLButtonElement} */ (document.querySelector("#pauseBtn")),
  resetBtn: /** @type {HTMLButtonElement} */ (document.querySelector("#resetBtn")),
  recordBtn: /** @type {HTMLButtonElement} */ (document.querySelector("#recordBtn")),
  clearBtn: /** @type {HTMLButtonElement} */ (document.querySelector("#clearBtn")),
  statusText: document.querySelector("#statusText"),
  simCanvas: /** @type {HTMLCanvasElement} */ (document.querySelector("#simCanvas")),
  accelReadout: document.querySelector("#accelReadout"),
  restAccelReadout: document.querySelector("#restAccelReadout"),
  tensionReadout: document.querySelector("#tensionReadout"),
  frictionReadout: document.querySelector("#frictionReadout"),
  netReadout: document.querySelector("#netReadout"),
  velocityReadout: document.querySelector("#velocityReadout"),
  displacementReadout: document.querySelector("#displacementReadout"),
  timeReadout: document.querySelector("#timeReadout"),
  trialTableBody: document.querySelector("#trialTableBody"),
  discoveryTabBtn: /** @type {HTMLButtonElement} */ (document.querySelector("#discoveryTabBtn")),
  theoryTabBtn: /** @type {HTMLButtonElement} */ (document.querySelector("#theoryTabBtn")),
  discoveryTab: document.querySelector("#discoveryTab"),
  theoryTab: document.querySelector("#theoryTab")
};

const ctx = elements.simCanvas.getContext("2d");

const state = {
  massTableKg: 2.5,
  massHangingKg: 1.2,
  initialPositionM: 0,
  initialVelocityMps: 0,
  frictionEnabled: true,
  mu: 0.2,
  showForces: true,
  running: false,
  timeS: 0,
  displacementM: 0,
  velocityMps: 0,
  lastFrameMs: null,
  nextTrialId: 1,
  isDraggingCart: false,
  dragOffsetPx: 0,
  records: /** @type {Array<{id:number,massTableKg:number,massHangingKg:number,mu:number,accel:number,tension:number,moved:boolean}>} */ ([])
};

let sceneLayout = {
  tableTopY: 108,
  trackStartX: 50,
  edgeX: 810,
  trackH: 14,
  pulleyRadius: 18,
  pulleyX: 832,
  pulleyY: 120,
  blockW: 82,
  blockH: 44,
  blockBaseX: 66,
  maxBlockX: 716,
  hangingW: 46,
  hangingH: 52,
  hangDropX: 850,
  hangingStartY: 142,
  floorY: 485,
  maxHangingY: 420,
  ppm: 185.7,
  travelMinM: 0,
  travelMaxM: TRACK_LENGTH_M
};

/**
 * @param {string} message
 * @param {"default"|"warn"|"ok"} tone
 */
function setStatus(message, tone = "default") {
  elements.statusText.textContent = message;
  elements.statusText.classList.toggle("warn", tone === "warn");
}

function syncInputsFromState() {
  elements.massTable.value = String(state.massTableKg);
  elements.massHanging.value = String(state.massHangingKg);
  if (elements.initialPosition) {
    elements.initialPosition.value = String(state.initialPositionM);
    elements.initialPositionValue.textContent = `${fmt(state.initialPositionM)} m`;
  }
  elements.initialVelocity.value = String(state.initialVelocityMps);
  elements.frictionEnabled.checked = state.frictionEnabled;
  elements.mu.value = String(state.mu);
  elements.showForces.checked = state.showForces;
  elements.initialVelocityValue.textContent = `${fmt(state.initialVelocityMps)} m/s`;
  elements.muValue.textContent = fmt(state.mu, 2);
  elements.mu.disabled = !state.frictionEnabled;
}

function resetMotion() {
  state.running = false;
  state.lastFrameMs = null;
  state.timeS = 0;
  state.displacementM = state.initialPositionM;
  state.velocityMps = state.initialVelocityMps;
}

function readInputsIntoState() {
  state.massTableKg = clamp(Number(elements.massTable.value) || 0, 0.2, 2500);
  state.massHangingKg = clamp(Number(elements.massHanging.value) || 0, 0.1, 500);
  if (elements.initialPosition) {
    state.initialPositionM = clamp(Number(elements.initialPosition.value) || 0, 0, TRACK_LENGTH_M);
    elements.initialPositionValue.textContent = `${fmt(state.initialPositionM)} m`;
  }
  state.initialVelocityMps = clamp(Number(elements.initialVelocity.value) || 0, -4, 4);
  state.frictionEnabled = elements.frictionEnabled.checked;
  state.mu = clamp(Number(elements.mu.value) || 0, 0, 1);
  state.showForces = elements.showForces.checked;

  elements.initialVelocityValue.textContent = `${fmt(state.initialVelocityMps)} m/s`;
  elements.muValue.textContent = fmt(state.mu, 2);
  elements.mu.disabled = !state.frictionEnabled;
}

/**
 * @returns {ReturnType<typeof calculateHalfAtwoodFromRest>}
 */
function fromRestSolution() {
  return calculateHalfAtwoodFromRest({
    massTableKg: state.massTableKg,
    massHangingKg: state.massHangingKg,
    mu: state.mu,
    frictionEnabled: state.frictionEnabled,
    gravity: GRAVITY_MPS2,
    targetDistanceM: 2.0
  });
}

/**
 * @returns {ReturnType<typeof resolveDynamicForces>}
 */
function dynamicSolution() {
  return resolveDynamicForces({
    massTableKg: state.massTableKg,
    massHangingKg: state.massHangingKg,
    mu: state.mu,
    frictionEnabled: state.frictionEnabled,
    gravity: GRAVITY_MPS2,
    velocityMps: state.velocityMps
  });
}

function updateReadouts() {
  const rest = fromRestSolution();
  const dynamic = dynamicSolution();

  elements.accelReadout.textContent = `${signed(dynamic.accelerationMps2)} m/s²`;
  elements.restAccelReadout.textContent = `${fmt(rest.accelerationMps2)} m/s²`;
  elements.tensionReadout.textContent = `${fmt(dynamic.tensionN)} N`;

  if (!state.frictionEnabled) {
    elements.frictionReadout.textContent = "0.00 N (off)";
  } else {
    const direction = dynamic.frictionSignedN > 0 ? "right (+)" : dynamic.frictionSignedN < 0 ? "left (−)" : "none";
    elements.frictionReadout.textContent = `${fmt(dynamic.frictionMagnitudeN)} N (${direction})`;
  }

  elements.netReadout.textContent = `${signed(dynamic.netForceN)} N`;
  elements.velocityReadout.textContent = `${signed(state.velocityMps)} m/s`;
  elements.displacementReadout.textContent = `${fmt(state.displacementM)} m`;
  elements.timeReadout.textContent = `${fmt(state.timeS)} s`;
}

function renderTrialTable() {
  if (!elements.trialTableBody) {
    return;
  }

  if (!state.records.length) {
    elements.trialTableBody.innerHTML = '<tr><td colspan="7">No trials yet.</td></tr>';
    return;
  }

  elements.trialTableBody.innerHTML = state.records
    .map((record) => {
      return `<tr>
        <td>#${record.id}</td>
        <td>${fmt(record.massTableKg, 2)}</td>
        <td>${fmt(record.massHangingKg, 2)}</td>
        <td>${fmt(record.mu, 2)}</td>
        <td>${fmt(record.accel, 3)}</td>
        <td>${fmt(record.tension, 2)}</td>
        <td><strong>${record.moved ? "Accelerates" : "Holds at rest"}</strong></td>
      </tr>`;
    })
    .join("");
}

/**
 * Computes responsive layout geometry
 * @param {number} width
 * @param {number} height
 */
function getLayout(width, height) {
  const tableTopY = Math.max(90, Math.min(125, height * 0.22));
  const trackStartX = Math.max(45, width * 0.05);
  const edgeX = Math.min(width - 160, width * 0.83);
  const trackH = 14;

  const pulleyRadius = Math.max(16, Math.min(22, width * 0.022));
  const pulleyX = edgeX + pulleyRadius + 2;
  const pulleyY = tableTopY + trackH - 2;

  const blockW = Math.max(76, Math.min(92, width * 0.088));
  const blockH = 44;
  const blockBaseX = trackStartX + 16;
  const maxBlockX = edgeX - blockW - 14;

  const hangingW = 46;
  const hangingH = 52;
  const hangDropX = pulleyX + pulleyRadius;
  const hangingStartY = pulleyY + pulleyRadius + 14;
  const floorY = height - 26;
  const maxHangingY = floorY - 14 - hangingH;

  const availableTrackPx = Math.max(100, maxBlockX - blockBaseX);
  const ppm = availableTrackPx / TRACK_LENGTH_M;

  return {
    tableTopY,
    trackStartX,
    edgeX,
    trackH,
    pulleyRadius,
    pulleyX,
    pulleyY,
    blockW,
    blockH,
    blockBaseX,
    maxBlockX,
    hangingW,
    hangingH,
    hangDropX,
    hangingStartY,
    floorY,
    maxHangingY,
    ppm,
    travelMinM: 0,
    travelMaxM: TRACK_LENGTH_M
  };
}

/**
 * Draws a clean directional vector arrow with arrowhead
 * @param {number} fromX
 * @param {number} fromY
 * @param {number} toX
 * @param {number} toY
 * @param {string} color
 * @param {number} lineWidth
 */
function drawArrow(fromX, fromY, toX, toY, color, lineWidth = 3) {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const length = Math.hypot(dx, dy);
  if (length < 2) return;

  const headLength = Math.min(10, length * 0.4);
  const angle = Math.atan2(dy, dx);

  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";

  ctx.beginPath();
  ctx.moveTo(fromX, fromY);
  ctx.lineTo(toX, toY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(toX - headLength * Math.cos(angle - Math.PI / 6), toY - headLength * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(toX - headLength * Math.cos(angle + Math.PI / 6), toY - headLength * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
}

/**
 * Draws professional textbook subscript text (e.g., F_N, F_f)
 * @param {number} x
 * @param {number} y
 * @param {string} prefix
 * @param {string} subscript
 * @param {string} extra
 * @param {string} color
 */
function drawSubscriptText(x, y, prefix, subscript, extra, color) {
  ctx.fillStyle = color;
  ctx.font = "700 14px 'IBM Plex Sans', sans-serif";
  ctx.fillText(prefix, x, y);
  const prefixW = ctx.measureText(prefix).width;

  ctx.font = "700 10px 'IBM Plex Sans', sans-serif";
  ctx.fillText(subscript, x + prefixW + 1, y + 4);
  const subW = ctx.measureText(subscript).width;

  if (extra) {
    ctx.font = "600 12px 'IBM Plex Sans', sans-serif";
    ctx.fillText(` ${extra}`, x + prefixW + subW + 2, y);
  }
}

function resizeCanvas() {
  const ratio = window.devicePixelRatio || 1;
  const width = Math.floor(elements.simCanvas.clientWidth * ratio);
  const height = Math.floor(elements.simCanvas.clientHeight * ratio);

  if (elements.simCanvas.width !== width || elements.simCanvas.height !== height) {
    elements.simCanvas.width = width;
    elements.simCanvas.height = height;
  }

  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function renderScene() {
  resizeCanvas();

  const width = elements.simCanvas.clientWidth;
  const height = elements.simCanvas.clientHeight;
  sceneLayout = getLayout(width, height);

  state.displacementM = clamp(state.displacementM, sceneLayout.travelMinM, sceneLayout.travelMaxM);

  const blockX = sceneLayout.blockBaseX + state.displacementM * sceneLayout.ppm;
  const trackSurfaceY = sceneLayout.tableTopY + sceneLayout.trackH;
  const blockY = trackSurfaceY - sceneLayout.blockH;

  const dropRatio = state.displacementM / sceneLayout.travelMaxM;
  const hangY = sceneLayout.hangingStartY + dropRatio * (sceneLayout.maxHangingY - sceneLayout.hangingStartY);
  const hangX = sceneLayout.hangDropX - sceneLayout.hangingW / 2;

  // 1. Crisp White Background with subtle engineering grid
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "rgba(15, 126, 155, 0.04)";
  ctx.lineWidth = 1;
  for (let gx = 20; gx < width; gx += 25) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
    ctx.stroke();
  }
  for (let gy = 20; gy < height; gy += 25) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
    ctx.stroke();
  }

  // 2. Laboratory Floor Line & Catch Cushion
  ctx.strokeStyle = "#c8dbe3";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, sceneLayout.floorY);
  ctx.lineTo(width, sceneLayout.floorY);
  ctx.stroke();

  // Floor label
  ctx.font = "600 11px 'Inter', sans-serif";
  ctx.fillStyle = "#8aa4b0";
  ctx.fillText("LAB FLOOR", 22, sceneLayout.floorY + 16);

  // Catch Cushion under drop line
  const cushionX = sceneLayout.hangDropX - 36;
  const cushionY = sceneLayout.floorY - 14;
  const cushionW = 72;
  const cushionH = 14;
  ctx.fillStyle = "#edf5f8";
  ctx.strokeStyle = "#a9c5d1";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(cushionX, cushionY, cushionW, cushionH, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#5d7c8a";
  ctx.font = "600 9px 'Inter', sans-serif";
  ctx.fillText("CATCH PAD", cushionX + 11, cushionY + 10);

  // 3. Sturdy Lab Table Structure
  const tableEdgeX = sceneLayout.edgeX + 8;
  const tableStartX = sceneLayout.trackStartX - 28;
  const tableThickness = 20;
  const legLeftX = sceneLayout.trackStartX + 20;
  const legRightX = sceneLayout.edgeX - 50;
  const legW = 16;

  // Support Legs
  ctx.fillStyle = "#e2edf2";
  ctx.strokeStyle = "#b0c9d4";
  ctx.lineWidth = 1.5;
  // Left leg
  ctx.fillRect(legLeftX, trackSurfaceY + tableThickness, legW, sceneLayout.floorY - (trackSurfaceY + tableThickness));
  ctx.strokeRect(legLeftX, trackSurfaceY + tableThickness, legW, sceneLayout.floorY - (trackSurfaceY + tableThickness));
  // Right leg
  ctx.fillRect(legRightX, trackSurfaceY + tableThickness, legW, sceneLayout.floorY - (trackSurfaceY + tableThickness));
  ctx.strokeRect(legRightX, trackSurfaceY + tableThickness, legW, sceneLayout.floorY - (trackSurfaceY + tableThickness));
  // Cross brace
  const braceY = (trackSurfaceY + tableThickness + sceneLayout.floorY) / 2;
  ctx.fillRect(legLeftX, braceY, legRightX - legLeftX + legW, 10);
  ctx.strokeRect(legLeftX, braceY, legRightX - legLeftX + legW, 10);

  // Tabletop surface slab
  const tableGrad = ctx.createLinearGradient(0, trackSurfaceY, 0, trackSurfaceY + tableThickness);
  tableGrad.addColorStop(0, "#f4f9fb");
  tableGrad.addColorStop(1, "#dceaf0");
  ctx.fillStyle = tableGrad;
  ctx.beginPath();
  ctx.roundRect(tableStartX, trackSurfaceY, tableEdgeX - tableStartX, tableThickness, [0, 4, 4, 0]);
  ctx.fill();
  ctx.strokeStyle = "#9bbecb";
  ctx.lineWidth = 2;
  ctx.stroke();

  // 4. Precision Extruded Dynamics Track
  const trackGrad = ctx.createLinearGradient(0, sceneLayout.tableTopY, 0, trackSurfaceY);
  trackGrad.addColorStop(0, "#e9f2f6");
  trackGrad.addColorStop(0.5, "#d5e4ec");
  trackGrad.addColorStop(1, "#b5ccd7");
  ctx.fillStyle = trackGrad;
  ctx.fillRect(sceneLayout.trackStartX, sceneLayout.tableTopY, sceneLayout.edgeX - sceneLayout.trackStartX, sceneLayout.trackH);
  ctx.strokeStyle = "#658595";
  ctx.lineWidth = 1.8;
  ctx.strokeRect(sceneLayout.trackStartX, sceneLayout.tableTopY, sceneLayout.edgeX - sceneLayout.trackStartX, sceneLayout.trackH);

  // Left End-Stop Bumper
  ctx.fillStyle = "#2d434e";
  ctx.fillRect(sceneLayout.trackStartX, sceneLayout.tableTopY - 14, 10, sceneLayout.trackH + 14);
  ctx.fillStyle = "#d67b19"; // Amber reflective accent
  ctx.fillRect(sceneLayout.trackStartX + 2, sceneLayout.tableTopY - 10, 6, 8);

  // Right End-Stop Bumper
  ctx.fillStyle = "#2d434e";
  ctx.fillRect(sceneLayout.edgeX - 10, sceneLayout.tableTopY - 14, 10, sceneLayout.trackH + 14);
  ctx.fillStyle = "#d67b19";
  ctx.fillRect(sceneLayout.edgeX - 8, sceneLayout.tableTopY - 10, 6, 8);

  // Laser-Etched Metric Ruler on Track Face
  ctx.fillStyle = "#2d4e5c";
  ctx.font = "600 10px 'IBM Plex Sans', sans-serif";
  for (let m = 0; m <= TRACK_LENGTH_M; m += 0.5) {
    const markX = sceneLayout.blockBaseX + m * sceneLayout.ppm;
    if (markX > sceneLayout.edgeX - 18) break;

    const isMajor = Math.abs(m - Math.round(m)) < 1e-4;
    const tickLen = isMajor ? 8 : 5;

    ctx.strokeStyle = "#416575";
    ctx.lineWidth = isMajor ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(markX, sceneLayout.tableTopY);
    ctx.lineTo(markX, sceneLayout.tableTopY + tickLen);
    ctx.stroke();

    if (isMajor) {
      ctx.fillText(`${m.toFixed(0)}.0m`, markX - 10, sceneLayout.tableTopY + 22);
    }
  }

  // Intermediate decimeter tick marks
  ctx.strokeStyle = "#82a1b0";
  ctx.lineWidth = 0.8;
  for (let dm = 0; dm <= TRACK_LENGTH_M; dm += 0.1) {
    const markX = sceneLayout.blockBaseX + dm * sceneLayout.ppm;
    if (markX >= sceneLayout.edgeX - 12) break;
    if (Math.abs(dm % 0.5) > 0.03) {
      ctx.beginPath();
      ctx.moveTo(markX, sceneLayout.tableTopY);
      ctx.lineTo(markX, sceneLayout.tableTopY + 3);
      ctx.stroke();
    }
  }

  // 5. Precision Super Pulley with Mounting Bracket
  const bracketW = 10;
  ctx.fillStyle = "#435d6a";
  ctx.fillRect(sceneLayout.edgeX, trackSurfaceY - 4, bracketW, tableThickness + 10);
  ctx.strokeStyle = "#253b45";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(sceneLayout.edgeX, trackSurfaceY - 4, bracketW, tableThickness + 10);

  // Pulley arm
  ctx.strokeStyle = "#5b7785";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(sceneLayout.edgeX + bracketW, trackSurfaceY);
  ctx.lineTo(sceneLayout.pulleyX, sceneLayout.pulleyY);
  ctx.stroke();

  // Spoked Pulley Wheel
  ctx.save();
  ctx.translate(sceneLayout.pulleyX, sceneLayout.pulleyY);
  const pulleyRotation = (state.displacementM * sceneLayout.ppm) / sceneLayout.pulleyRadius;
  ctx.rotate(pulleyRotation);

  // Pulley body
  ctx.fillStyle = "#edf3f6";
  ctx.beginPath();
  ctx.arc(0, 0, sceneLayout.pulleyRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#0f7e9b"; // Teal rim
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Pulley spokes (6 spokes)
  for (let i = 0; i < 6; i += 1) {
    ctx.rotate(Math.PI / 3);
    ctx.strokeStyle = "#658290";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(sceneLayout.pulleyRadius - 2, 0);
    ctx.stroke();
  }

  // Hub center
  ctx.fillStyle = "#123140";
  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 6. Connecting Braided String / Cord
  const tiePointX = blockX + sceneLayout.blockW;
  const tiePointY = trackSurfaceY - 20;
  const pulleyTopTangentY = sceneLayout.pulleyY - sceneLayout.pulleyRadius;

  ctx.strokeStyle = "#1b3846";
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(tiePointX, tiePointY);
  ctx.lineTo(sceneLayout.pulleyX, pulleyTopTangentY);
  ctx.arc(sceneLayout.pulleyX, sceneLayout.pulleyY, sceneLayout.pulleyRadius, -Math.PI / 2, 0, false);
  ctx.lineTo(sceneLayout.hangDropX, hangY);
  ctx.stroke();

  // 7. Hanging Slotted Mass Hanger (m_h)
  // Top hanger hook
  ctx.strokeStyle = "#5a7482";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(sceneLayout.hangDropX, hangY + 5, 5, Math.PI, 0, false);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(sceneLayout.hangDropX, hangY + 10);
  ctx.lineTo(sceneLayout.hangDropX, hangY + sceneLayout.hangingH);
  ctx.stroke();

  // Slotted weights stack
  const massHangingGrad = ctx.createLinearGradient(hangX, hangY + 12, hangX, hangY + sceneLayout.hangingH);
  massHangingGrad.addColorStop(0, "#d67b19"); // Amber top accent
  massHangingGrad.addColorStop(0.3, "#e5933a");
  massHangingGrad.addColorStop(1, "#b5620b");
  ctx.fillStyle = massHangingGrad;
  ctx.strokeStyle = "#7a3f05";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(hangX, hangY + 12, sceneLayout.hangingW, sceneLayout.hangingH - 12, 5);
  ctx.fill();
  ctx.stroke();

  // Weight lines representing stacked slotted weights
  ctx.strokeStyle = "rgba(255, 255, 255, 0.4)";
  ctx.lineWidth = 1.2;
  for (let sy = hangY + 22; sy < hangY + sceneLayout.hangingH - 6; sy += 8) {
    ctx.beginPath();
    ctx.moveTo(hangX + 4, sy);
    ctx.lineTo(hangX + sceneLayout.hangingW - 4, sy);
    ctx.stroke();
  }

  // Hanging Mass Label
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 13px 'IBM Plex Sans', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("mₕ", sceneLayout.hangDropX, hangY + 30);
  ctx.font = "600 10px 'IBM Plex Sans', sans-serif";
  ctx.fillText(`${fmt(state.massHangingKg, 1)} kg`, sceneLayout.hangDropX, hangY + 44);
  ctx.textAlign = "left";

  // 8. Dynamics Cart (m_t)
  const cartRadius = 6;
  const wheelR = 8.5;
  const wheelLeftX = blockX + 16;
  const wheelRightX = blockX + sceneLayout.blockW - 16;
  const wheelY = trackSurfaceY - wheelR;

  // Cart Wheels
  for (const wx of [wheelLeftX, wheelRightX]) {
    // Wheel tire
    ctx.fillStyle = "#253b47";
    ctx.beginPath();
    ctx.arc(wx, wheelY, wheelR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#0f7e9b";
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Wheel bearing hub
    ctx.fillStyle = "#dce7eb";
    ctx.beginPath();
    ctx.arc(wx, wheelY, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cart Chassis Body in Signature Teal
  const cartBodyH = sceneLayout.blockH - wheelR;
  const cartBodyY = blockY;
  const cartGrad = ctx.createLinearGradient(blockX, cartBodyY, blockX, cartBodyY + cartBodyH);
  cartGrad.addColorStop(0, "#1495b5");
  cartGrad.addColorStop(0.4, "#0f7e9b"); // Signature Teal
  cartGrad.addColorStop(1, "#095a6f");
  ctx.fillStyle = cartGrad;
  ctx.strokeStyle = "#084959";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(blockX, cartBodyY, sceneLayout.blockW, cartBodyH, cartRadius);
  ctx.fill();
  ctx.stroke();

  // Top Slotted Mass Tray / Accessory Bed
  const trayH = 14;
  const trayY = cartBodyY + 4;
  const trayW = sceneLayout.blockW - 12;
  const trayX = blockX + 6;
  ctx.fillStyle = "rgba(18, 49, 64, 0.25)";
  ctx.beginPath();
  ctx.roundRect(trayX, trayY, trayW, trayH, 3);
  ctx.fill();

  // Mass Bar in tray
  ctx.fillStyle = "#e2edf2";
  ctx.strokeStyle = "#7da5b5";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(trayX + 2, trayY + 2, trayW - 4, trayH - 4, 2);
  ctx.fill();
  ctx.stroke();

  // Cart Label
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 13px 'IBM Plex Sans', sans-serif";
  ctx.fillText(`mₜ = ${fmt(state.massTableKg, 1)} kg`, blockX + 12, cartBodyY + cartBodyH - 8);

  // Tie-off hook on right of cart
  ctx.fillStyle = "#2d4e5c";
  ctx.beginPath();
  ctx.arc(tiePointX, tiePointY, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Current Position Indicator Bookmark below cart
  ctx.fillStyle = "#0f7e9b";
  ctx.beginPath();
  ctx.moveTo(blockX + sceneLayout.blockW / 2, trackSurfaceY + 1);
  ctx.lineTo(blockX + sceneLayout.blockW / 2 - 5, trackSurfaceY + 7);
  ctx.lineTo(blockX + sceneLayout.blockW / 2 + 5, trackSurfaceY + 7);
  ctx.closePath();
  ctx.fill();

  // 9. Real-Time Kinematic Vectors Atop the Cart
  const dynamic = dynamicSolution();
  const vectorY = blockY - 14;
  const cartCenterX = blockX + sceneLayout.blockW / 2;

  // Velocity Vector (Blue)
  if (Math.abs(state.velocityMps) > 0.05) {
    const vLen = clamp(state.velocityMps * 24, -90, 90);
    drawArrow(cartCenterX, vectorY - 14, cartCenterX + vLen, vectorY - 14, "#0284c7", 3);
    ctx.fillStyle = "#0369a1";
    ctx.font = "700 11px 'IBM Plex Sans', sans-serif";
    const vText = `v = ${signed(state.velocityMps, 2)} m/s`;
    const vOffset = vLen >= 0 ? 6 : -ctx.measureText(vText).width - 6;
    ctx.fillText(vText, cartCenterX + vLen + vOffset, vectorY - 10);
  }

  // Acceleration Vector (Signature Amber)
  if (Math.abs(dynamic.accelerationMps2) > 0.05) {
    const aLen = clamp(dynamic.accelerationMps2 * 22, -90, 90);
    drawArrow(cartCenterX, vectorY, cartCenterX + aLen, vectorY, "#d67b19", 3);
    ctx.fillStyle = "#be6a11";
    ctx.font = "700 11px 'IBM Plex Sans', sans-serif";
    const aText = `a = ${signed(dynamic.accelerationMps2, 2)} m/s²`;
    const aOffset = aLen >= 0 ? 6 : -ctx.measureText(aText).width - 6;
    ctx.fillText(aText, cartCenterX + aLen + aOffset, vectorY + 4);
  }

  // 10. Free-Body Diagrams (FBDs) & Sign Convention Badge
  if (state.showForces) {
    const lowerFbdY = 220;
    const fbdCardH = 210;

    // FBD Card 1: Table Cart (m_t)
    const card1X = 35;
    const card1W = 270;
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#c8dbe3";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(card1X, lowerFbdY, card1W, fbdCardH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#0a5d74";
    ctx.font = "700 13px 'Inter', sans-serif";
    ctx.fillText("FBD: Table Cart (mₜ)", card1X + 14, lowerFbdY + 24);

    const fbd1CenterX = card1X + card1W * 0.5;
    const fbd1CenterY = lowerFbdY + fbdCardH * 0.55;

    // Body block
    ctx.fillStyle = "#eaf4f7";
    ctx.strokeStyle = "#0f7e9b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(fbd1CenterX - 22, fbd1CenterY - 18, 44, 36, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#0f7e9b";
    ctx.font = "700 12px 'IBM Plex Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("mₜ", fbd1CenterX, fbd1CenterY + 4);
    ctx.textAlign = "left";

    // Cart Forces:
    // F_N (Normal force up)
    const normalN = state.massTableKg * GRAVITY_MPS2;
    const normalLen = clamp(20 + normalN * 1.5, 25, 65);
    drawArrow(fbd1CenterX, fbd1CenterY - 18, fbd1CenterX, fbd1CenterY - 18 - normalLen, "#0f7e9b", 2.8);
    drawSubscriptText(fbd1CenterX + 6, fbd1CenterY - 25 - normalLen * 0.5, "F", "N", `${fmt(normalN, 1)}N`, "#0a5d74");

    // F_g (Gravity down)
    const gravN = normalN;
    const gravLen = normalLen;
    drawArrow(fbd1CenterX, fbd1CenterY + 18, fbd1CenterX, fbd1CenterY + 18 + gravLen, "#123140", 2.8);
    drawSubscriptText(fbd1CenterX + 6, fbd1CenterY + 15 + gravLen * 0.7, "F", "g", `${fmt(gravN, 1)}N`, "#123140");

    // F_T (Tension right)
    const tensionLen = clamp(20 + dynamic.tensionN * 2.2, 22, 75);
    drawArrow(fbd1CenterX + 22, fbd1CenterY, fbd1CenterX + 22 + tensionLen, fbd1CenterY, "#0f7e9b", 2.8);
    drawSubscriptText(fbd1CenterX + 26, fbd1CenterY - 6, "F", "T", `${fmt(dynamic.tensionN, 1)}N`, "#0a5d74");

    // F_f (Friction opposite velocity / impending motion)
    if (state.frictionEnabled && dynamic.frictionMagnitudeN > 0.01) {
      const fDir = dynamic.frictionSignedN > 0 ? 1 : -1;
      const fLen = clamp(18 + dynamic.frictionMagnitudeN * 2.4, 20, 68);
      drawArrow(fbd1CenterX - 22 * fDir, fbd1CenterY, fbd1CenterX + fDir * (22 + fLen), fbd1CenterY, "#d67b19", 2.8);
      drawSubscriptText(fbd1CenterX + fDir * (24 + fLen * 0.5) - (fDir < 0 ? 35 : 0), fbd1CenterY + 16, "F", "f", `${fmt(dynamic.frictionMagnitudeN, 1)}N`, "#be6a11");
    }

    // FBD Card 2: Hanging Mass (m_h)
    const card2X = card1X + card1W + 16;
    const card2W = 240;
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#c8dbe3";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(card2X, lowerFbdY, card2W, fbdCardH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#0a5d74";
    ctx.font = "700 13px 'Inter', sans-serif";
    ctx.fillText("FBD: Hanging Mass (mₕ)", card2X + 14, lowerFbdY + 24);

    const fbd2CenterX = card2X + card2W * 0.5;
    const fbd2CenterY = lowerFbdY + fbdCardH * 0.55;

    // Body block
    ctx.fillStyle = "#fef5ea";
    ctx.strokeStyle = "#d67b19";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(fbd2CenterX - 20, fbd2CenterY - 18, 40, 36, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#d67b19";
    ctx.font = "700 12px 'IBM Plex Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("mₕ", fbd2CenterX, fbd2CenterY + 4);
    ctx.textAlign = "left";

    // F_T (Tension up)
    drawArrow(fbd2CenterX, fbd2CenterY - 18, fbd2CenterX, fbd2CenterY - 18 - tensionLen, "#0f7e9b", 2.8);
    drawSubscriptText(fbd2CenterX + 6, fbd2CenterY - 20 - tensionLen * 0.5, "F", "T", `${fmt(dynamic.tensionN, 1)}N`, "#0a5d74");

    // F_g (Hanging weight down)
    const hangGravN = state.massHangingKg * GRAVITY_MPS2;
    const hangGravLen = clamp(20 + hangGravN * 2.2, 22, 75);
    drawArrow(fbd2CenterX, fbd2CenterY + 18, fbd2CenterX, fbd2CenterY + 18 + hangGravLen, "#123140", 2.8);
    drawSubscriptText(fbd2CenterX + 6, fbd2CenterY + 15 + hangGravLen * 0.6, "F", "g", `${fmt(hangGravN, 1)}N`, "#123140");

    // Sign Convention & System Summary Pill Card
    const card3X = card2X + card2W + 16;
    const card3W = Math.max(160, sceneLayout.edgeX - card3X - 8);
    ctx.fillStyle = "#f4f9fb";
    ctx.strokeStyle = "#c8dbe3";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(card3X, lowerFbdY, card3W, fbdCardH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#0f7e9b";
    ctx.font = "700 12px 'Inter', sans-serif";
    ctx.fillText("COORDINATES & MODE", card3X + 14, lowerFbdY + 24);

    ctx.fillStyle = "#123140";
    ctx.font = "600 11px 'Inter', sans-serif";
    ctx.fillText("Sign Convention:", card3X + 14, lowerFbdY + 48);
    ctx.font = "500 11px 'Inter', sans-serif";
    ctx.fillText("• Cart → (+x direction)", card3X + 14, lowerFbdY + 66);
    ctx.fillText("• Mass ↓ (+y direction)", card3X + 14, lowerFbdY + 84);

    ctx.strokeStyle = "#e2edf2";
    ctx.beginPath();
    ctx.moveTo(card3X + 14, lowerFbdY + 98);
    ctx.lineTo(card3X + card3W - 14, lowerFbdY + 98);
    ctx.stroke();

    ctx.fillStyle = "#123140";
    ctx.font = "600 11px 'Inter', sans-serif";
    ctx.fillText("System State:", card3X + 14, lowerFbdY + 118);

    const modeLabel = dynamic.mode === "frictionless"
      ? "Frictionless Motion"
      : dynamic.mode === "static_hold"
      ? "Static Hold (F_f = F_drive)"
      : "Kinetic Motion";
    const modeColor = dynamic.mode === "static_hold" ? "#c25e00" : "#0f7e9b";

    ctx.fillStyle = modeColor;
    ctx.font = "700 12px 'Inter', sans-serif";
    ctx.fillText(modeLabel, card3X + 14, lowerFbdY + 138);

    ctx.fillStyle = "#4b6570";
    ctx.font = "600 11px 'Inter', sans-serif";
    ctx.fillText(`Net Drive: ${signed(dynamic.netForceN)} N`, card3X + 14, lowerFbdY + 162);
    ctx.fillText(`System Mass: ${fmt(state.massTableKg + state.massHangingKg, 1)} kg`, card3X + 14, lowerFbdY + 180);
    ctx.fillText(`Max Track: ${TRACK_LENGTH_M.toFixed(1)} m`, card3X + 14, lowerFbdY + 198);
  }
}

/**
 * @param {number} timestampMs
 */
function animate(timestampMs) {
  if (!state.running) {
    return;
  }

  if (state.lastFrameMs === null) {
    state.lastFrameMs = timestampMs;
  }

  const dt = Math.min(0.035, (timestampMs - state.lastFrameMs) / 1000);
  state.lastFrameMs = timestampMs;

  const dynamic = dynamicSolution();

  if (dynamic.mode === "static_hold" && Math.abs(state.velocityMps) <= VELOCITY_EPSILON) {
    state.velocityMps = 0;
    state.running = false;
    setStatus("Static friction holds the system in equilibrium under current settings.", "warn");
  } else {
    const previousDisplacement = state.displacementM;
    state.velocityMps += dynamic.accelerationMps2 * dt;
    state.displacementM += state.velocityMps * dt;

    // Boundary check: Left bumper
    if (state.displacementM <= sceneLayout.travelMinM) {
      state.displacementM = sceneLayout.travelMinM;
      if (state.velocityMps < 0) {
        state.velocityMps = 0;
      }
    }

    state.timeS += dt;

    // Boundary check: Right bumper (End of track)
    if (state.displacementM >= sceneLayout.travelMaxM) {
      state.displacementM = sceneLayout.travelMaxM;
      state.running = false;
      state.velocityMps = 0;
      if (Math.abs(state.displacementM - previousDisplacement) > 1e-4 || state.timeS > 0.05) {
        setStatus("Cart reached the end bumper at 3.50 m. Press Reset for another run.", "warn");
      } else {
        setStatus("Cart at the right end bumper. Adjust x₀ or press Reset.", "warn");
      }
    }
  }

  updateReadouts();
  renderScene();

  if (state.running) {
    window.requestAnimationFrame(animate);
  }
}

function startRun() {
  if (state.running) {
    return;
  }

  const rest = fromRestSolution();
  const dynamic = dynamicSolution();

  const atMaxAndPushingPositive = state.displacementM >= sceneLayout.travelMaxM - 1e-6 && dynamic.accelerationMps2 >= 0;
  const atMinAndPushingNegative = state.displacementM <= sceneLayout.travelMinM + 1e-6 && dynamic.accelerationMps2 <= 0;
  if (atMaxAndPushingPositive || atMinAndPushingNegative) {
    state.displacementM = state.initialPositionM;
    state.timeS = 0;
    state.velocityMps = state.initialVelocityMps;
  }

  if (Math.abs(state.velocityMps) <= VELOCITY_EPSILON && !rest.moved) {
    setStatus("Static friction holds system at rest: gravitational drive mₕ·g does not exceed maximum friction μ·mₜ·g.", "warn");
    updateReadouts();
    renderScene();
    return;
  }

  state.running = true;
  state.lastFrameMs = null;
  setStatus("Simulation running. Tracking acceleration, tension, and kinetic vectors across the track.");
  window.requestAnimationFrame(animate);
}

function pauseRun() {
  state.running = false;
  state.lastFrameMs = null;
  setStatus("Simulation paused. Adjust parameters or click Start to resume.");
}

function resetRun() {
  resetMotion();
  setStatus("Reset complete. Ready for a new trial.");
  updateReadouts();
  renderScene();
}

function recordTrial() {
  const rest = fromRestSolution();
  state.records.unshift({
    id: state.nextTrialId,
    massTableKg: state.massTableKg,
    massHangingKg: state.massHangingKg,
    mu: state.frictionEnabled ? state.mu : 0,
    accel: rest.accelerationMps2,
    tension: rest.tensionN,
    moved: rest.moved
  });
  state.nextTrialId += 1;

  renderTrialTable();
  setStatus("Trial recorded successfully in data table.");
}

function clearTrials() {
  state.records = [];
  state.nextTrialId = 1;
  renderTrialTable();
  setStatus("Trial table cleared.");
}

/**
 * @param {"baseline"|"packet"|"opposing"|"cliff"} preset
 */
function applyPreset(preset) {
  if (preset === "baseline") {
    state.massTableKg = 2.5;
    state.massHangingKg = 1.2;
    state.frictionEnabled = false;
    state.mu = 0.2;
    state.initialPositionM = 0;
    state.initialVelocityMps = 0;
    setStatus("Loaded frictionless baseline scenario (Unit 6 reference model).");
  } else if (preset === "packet") {
    state.massTableKg = 2.5;
    state.massHangingKg = 1.8;
    state.frictionEnabled = true;
    state.mu = 0.2;
    state.initialPositionM = 0;
    state.initialVelocityMps = 0;
    setStatus("Loaded packet-style friction scenario. Measure time to travel 2.0 m.");
  } else if (preset === "opposing") {
    state.massTableKg = 2.5;
    state.massHangingKg = 1.5;
    state.frictionEnabled = true;
    state.mu = 0.2;
    state.initialPositionM = 2.2;
    state.initialVelocityMps = -2.0;
    setStatus("Loaded opposing velocity scenario: watch cart slide left, decelerate, and reverse rightward.");
  } else {
    state.massTableKg = 10.0;
    state.massHangingKg = 2.0;
    state.frictionEnabled = true;
    state.mu = 0.15;
    state.initialPositionM = 0;
    state.initialVelocityMps = 0;
    setStatus("Loaded heavy vehicle / rock analog inquiry scenario.");
  }

  resetMotion();
  syncInputsFromState();
  updateReadouts();
  renderScene();
}

/**
 * @param {"discovery"|"theory"} tab
 */
function setTab(tab) {
  const discoveryActive = tab === "discovery";

  elements.discoveryTabBtn.classList.toggle("active", discoveryActive);
  elements.theoryTabBtn.classList.toggle("active", !discoveryActive);

  elements.discoveryTabBtn.setAttribute("aria-selected", String(discoveryActive));
  elements.theoryTabBtn.setAttribute("aria-selected", String(!discoveryActive));

  elements.discoveryTab.classList.toggle("active", discoveryActive);
  elements.theoryTab.classList.toggle("active", !discoveryActive);
}

function setupCartDragging() {
  const canvas = elements.simCanvas;

  /**
   * @param {MouseEvent|TouchEvent} evt
   * @returns {{x: number, y: number}}
   */
  const getCanvasCoords = (evt) => {
    const rect = canvas.getBoundingClientRect();
    const clientX = "touches" in evt ? evt.touches[0].clientX : evt.clientX;
    const clientY = "touches" in evt ? evt.touches[0].clientY : evt.clientY;
    return {
      x: (clientX - rect.left) * (canvas.width / (rect.width * (window.devicePixelRatio || 1))),
      y: (clientY - rect.top) * (canvas.height / (rect.height * (window.devicePixelRatio || 1)))
    };
  };

  canvas.addEventListener("mousedown", (evt) => {
    if (state.running) return;
    const coords = getCanvasCoords(evt);
    const blockX = sceneLayout.blockBaseX + state.displacementM * sceneLayout.ppm;
    const blockY = sceneLayout.tableTopY + sceneLayout.trackH - sceneLayout.blockH;

    if (
      coords.x >= blockX - 10 &&
      coords.x <= blockX + sceneLayout.blockW + 10 &&
      coords.y >= blockY - 10 &&
      coords.y <= blockY + sceneLayout.blockH + 15
    ) {
      state.isDraggingCart = true;
      state.dragOffsetPx = coords.x - blockX;
      canvas.style.cursor = "grabbing";
    }
  });

  window.addEventListener("mousemove", (evt) => {
    if (!state.isDraggingCart) {
      const rect = canvas.getBoundingClientRect();
      const inCanvas =
        evt.clientX >= rect.left &&
        evt.clientX <= rect.right &&
        evt.clientY >= rect.top &&
        evt.clientY <= rect.bottom;
      if (inCanvas && !state.running) {
        const coords = getCanvasCoords(evt);
        const blockX = sceneLayout.blockBaseX + state.displacementM * sceneLayout.ppm;
        const blockY = sceneLayout.tableTopY + sceneLayout.trackH - sceneLayout.blockH;
        if (
          coords.x >= blockX - 10 &&
          coords.x <= blockX + sceneLayout.blockW + 10 &&
          coords.y >= blockY - 10 &&
          coords.y <= blockY + sceneLayout.blockH + 15
        ) {
          canvas.style.cursor = "grab";
          return;
        }
      }
      canvas.style.cursor = "default";
      return;
    }

    const coords = getCanvasCoords(evt);
    const targetBlockX = coords.x - state.dragOffsetPx;
    const newDisplacement = clamp((targetBlockX - sceneLayout.blockBaseX) / sceneLayout.ppm, 0, TRACK_LENGTH_M);
    state.displacementM = newDisplacement;
    state.initialPositionM = newDisplacement;
    if (elements.initialPosition) {
      elements.initialPosition.value = String(newDisplacement);
      elements.initialPositionValue.textContent = `${fmt(newDisplacement)} m`;
    }
    updateReadouts();
    renderScene();
  });

  window.addEventListener("mouseup", () => {
    if (state.isDraggingCart) {
      state.isDraggingCart = false;
      canvas.style.cursor = "default";
    }
  });

  // Touch support for mobile / tablets
  canvas.addEventListener("touchstart", (evt) => {
    if (state.running) return;
    const coords = getCanvasCoords(evt);
    const blockX = sceneLayout.blockBaseX + state.displacementM * sceneLayout.ppm;
    const blockY = sceneLayout.tableTopY + sceneLayout.trackH - sceneLayout.blockH;

    if (
      coords.x >= blockX - 15 &&
      coords.x <= blockX + sceneLayout.blockW + 15 &&
      coords.y >= blockY - 15 &&
      coords.y <= blockY + sceneLayout.blockH + 20
    ) {
      state.isDraggingCart = true;
      state.dragOffsetPx = coords.x - blockX;
      evt.preventDefault();
    }
  }, { passive: false });

  window.addEventListener("touchmove", (evt) => {
    if (!state.isDraggingCart) return;
    const coords = getCanvasCoords(evt);
    const targetBlockX = coords.x - state.dragOffsetPx;
    const newDisplacement = clamp((targetBlockX - sceneLayout.blockBaseX) / sceneLayout.ppm, 0, TRACK_LENGTH_M);
    state.displacementM = newDisplacement;
    state.initialPositionM = newDisplacement;
    if (elements.initialPosition) {
      elements.initialPosition.value = String(newDisplacement);
      elements.initialPositionValue.textContent = `${fmt(newDisplacement)} m`;
    }
    updateReadouts();
    renderScene();
    evt.preventDefault();
  }, { passive: false });

  window.addEventListener("touchend", () => {
    state.isDraggingCart = false;
  });
}

function bindEvents() {
  const refreshFromInputs = () => {
    const wasRunning = state.running;
    state.running = false;
    readInputsIntoState();
    if (!wasRunning) {
      state.velocityMps = state.initialVelocityMps;
      state.timeS = 0;
      state.displacementM = state.initialPositionM;
    }
    updateReadouts();
    renderScene();
  };

  const inputIds = [
    "massTable",
    "massHanging",
    "initialPosition",
    "initialVelocity",
    "frictionEnabled",
    "mu",
    "showForces"
  ];

  for (const id of inputIds) {
    const element = /** @type {HTMLInputElement} */ (document.querySelector(`#${id}`));
    if (element) {
      element.addEventListener("input", refreshFromInputs);
      element.addEventListener("change", refreshFromInputs);
    }
  }

  elements.startBtn.addEventListener("click", () => {
    readInputsIntoState();
    startRun();
  });

  elements.pauseBtn.addEventListener("click", pauseRun);
  elements.resetBtn.addEventListener("click", () => {
    readInputsIntoState();
    resetRun();
  });

  elements.recordBtn.addEventListener("click", () => {
    readInputsIntoState();
    recordTrial();
  });

  elements.clearBtn.addEventListener("click", clearTrials);

  document.querySelectorAll("[data-preset]").forEach((button) => {
    button.addEventListener("click", () => {
      const preset = button.getAttribute("data-preset");
      if (preset === "baseline" || preset === "packet" || preset === "opposing" || preset === "cliff") {
        applyPreset(preset);
      }
    });
  });

  elements.discoveryTabBtn.addEventListener("click", () => setTab("discovery"));
  elements.theoryTabBtn.addEventListener("click", () => setTab("theory"));

  window.addEventListener("resize", () => {
    renderScene();
  });

  setupCartDragging();
}

function init() {
  syncInputsFromState();
  resetMotion();
  bindEvents();
  renderTrialTable();
  updateReadouts();
  renderScene();
  setStatus("Ready. Set parameters or choose a quick scenario, then click Start.");
}

init();
