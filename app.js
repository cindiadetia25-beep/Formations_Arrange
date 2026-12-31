// ============================================================================
// BAGIAN 1: KONFIGURASI API & STATE GLOBAL
// ============================================================================
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbypOugpXmLsnd_Q4dYber4O6V_xDt4JrDeCaiA-RgrirMCDtHpaJNxewlAfiMA6MhACiA/exec";

if (typeof Konva !== 'undefined') {
  Konva.pixelRatio = 1.5;
}

let competitionMode = 'LKBB';
let fieldMetersL = 22;
let fieldMetersW = 15;
let fieldW = 360;
let fieldH = 210;
const DANTON_AREA_H = 28;
let fieldSurfaceColor = '#9ca3af';

let modeStore = {
  LKBB: { scenes: [], currentSceneIdx: 0 },
  RUKIBRA: { scenes: [], currentSceneIdx: 0 }
};

let scenes = [];
let currentSceneIdx = 0;
let memberNodes = {};
let selectedMemberIds = [];
let savedFormations = [];
let isPlaying = false;
let isSharedViewMode = false;

let pointShape = 'circle';
let is5DMode = false;
let appZoomScale = 1;

let undoStack = [];
let redoStack = [];

// Audio & Perintah Suara
let audioElement = null;
let audioCtx = null;
let audioSourceNode = null;
let audioDestNode = null;
let mediaRecorderVoice = null;
let voiceChunks = [];
let isRecordingVoice = false;
let speechRecognition = null;

// Postur PERPANG 57 & 58
let perpangPosture = 'siap';
let marchModeType = 'biasa';
let isMarchingContinuous = false;
let marchingInterval = null;
let hitungStartTime = 0;

// Simulasi 5D
let threeScene = null;
let threeCamera = null;
let threeRenderer = null;
let threeMembers = {};
let threeFlagMesh = null;
let threeCourtTexture = null;
let threeCourtColorCached = null;
let threeFaceTexture = null;
let threeAnimId = null;

let camAzimuth = 0.28;
let camElevation = 0.92;
let camDistance = 24;

// ============================================================================
// BAGIAN 2: KANVAS 2D KONVA & HELPER KONTRAS WARNA TULISAN
// ============================================================================
const stage = new Konva.Stage({
  container: 'canvas-container',
  width: fieldW,
  height: fieldH + DANTON_AREA_H
});

const bgLayer = new Konva.Layer({ listening: false });
const gridLayer = new Konva.Layer({ listening: false });
const troopLayer = new Konva.Layer();
const uiLayer = new Konva.Layer({ listening: false });

stage.add(bgLayer);
stage.add(gridLayer);
stage.add(troopLayer);
stage.add(uiLayer);

const selectionRect = new Konva.Rect({
  fill: 'rgba(250, 204, 21, 0.22)',
  stroke: '#facc15',
  strokeWidth: 1.5,
  dash: [4, 3],
  visible: false
});
uiLayer.add(selectionRect);

function getContrastTextColors(hexColor) {
  let hex = (hexColor || '#2563eb').replace('#', '');
  if (hex.length === 3) {
    hex = hex.split('').map(c => c + c).join('');
  }
  const r = parseInt(hex.substr(0, 2), 16) || 0;
  const g = parseInt(hex.substr(2, 2), 16) || 0;
  const b = parseInt(hex.substr(4, 2), 16) || 0;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

  return luminance > 0.58
    ? { fill: '#0f172a', stroke: '#ffffff' }
    : { fill: '#ffffff', stroke: '#0f172a' };
}

function ensureMemberDisplayFields(m, fallbackIndex = 1) {
  if (!m.numLabel) {
    if (m.id === 'D') {
      m.numLabel = 'D';
    } else if (m.label && /^[0-9]{1,3}$/.test(m.label.trim())) {
      m.numLabel = m.label.trim();
    } else {
      m.numLabel = String(fallbackIndex);
    }
  }
  if (!m.label || /^[0-9]{1,3}$/.test(m.label.trim())) {
    m.label = m.id === 'D' ? 'Danton' : `Pasukan ${m.numLabel}`;
  }
  return m;
}

// ============================================================================
// BAGIAN 3: ZOOM LAYAR MENYELURUH + CUBIT 2 JARI (PINCH-TO-ZOOM RINGAN)
// ============================================================================
function applyGlobalZoom(newScale) {
  appZoomScale = Math.max(0.75, Math.min(1.8, Math.round(newScale * 100) / 100));
  const viewportEl = document.getElementById('appViewport');
  const badgeEl = document.getElementById('zoomLevelText');

  if (viewportEl) {
    viewportEl.style.transform = `scale(${appZoomScale})`;
    viewportEl.style.width = `${100 / appZoomScale}%`;
    viewportEl.style.minHeight = `${100 / appZoomScale}dvh`;
  }
  if (badgeEl) {
    badgeEl.innerText = `${Math.round(appZoomScale * 100)}%`;
  }
}

document.getElementById('btnZoomIn').addEventListener('click', () => {
  applyGlobalZoom(appZoomScale + 0.1);
});

document.getElementById('btnZoomOut').addEventListener('click', () => {
  applyGlobalZoom(appZoomScale - 0.1);
});

document.getElementById('zoomLevelText').addEventListener('click', () => {
  applyGlobalZoom(1);
});

// Pinch-to-zoom ringan untuk layar sentuh HP
(function setupLightweightPinchZoom() {
  let pinchStartDist = 0;
  let pinchStartScale = 1;
  let pinchRafPending = false;
  let nextPinchScale = 1;

  document.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      if (e.target.closest('#fieldWrapper2D, #wrapper5D')) return;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDist = Math.hypot(dx, dy);
      pinchStartScale = appZoomScale;
    }
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2 && pinchStartDist > 10) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const currentDist = Math.hypot(dx, dy);
      nextPinchScale = pinchStartScale * (currentDist / pinchStartDist);

      if (!pinchRafPending) {
        pinchRafPending = true;
        requestAnimationFrame(() => {
          applyGlobalZoom(nextPinchScale);
          pinchRafPending = false;
        });
      }
    }
  }, { passive: true });

  document.addEventListener('touchend', (e) => {
    if (e.touches.length < 2) {
      pinchStartDist = 0;
    }
  }, { passive: true });
})();

// ============================================================================
// BAGIAN 4: CUSTOM POP-UP MODAL
// ============================================================================
function showPopup(title, message, options = {}) {
  return new Promise((resolve) => {
    const overlay = document.getElementById('customModal');
    const titleEl = document.getElementById('modalTitle');
    const msgEl = document.getElementById('modalMessage');
    const btnOk = document.getElementById('modalConfirm');
    const btnCancel = document.getElementById('modalCancel');
    const inputEl = document.getElementById('modalInput');

    titleEl.innerText = title;
    msgEl.innerText = message;
    overlay.classList.remove('hidden');
    btnCancel.classList.toggle('hidden', !options.isConfirm && !options.isPrompt);

    if (options.isPrompt) {
      inputEl.classList.remove('hidden');
      if (options.noMaxLength) {
        inputEl.removeAttribute('maxlength');
      } else {
        inputEl.setAttribute('maxlength', '18');
      }
      inputEl.value = options.defaultValue || '';
      setTimeout(() => {
        inputEl.focus();
        inputEl.select();
      }, 50);
    } else {
      inputEl.classList.add('hidden');
    }

    const cleanup = (confirmed) => {
      overlay.classList.add('hidden');
      btnOk.onclick = null;
      btnCancel.onclick = null;
      resolve(options.isPrompt ? (confirmed ? inputEl.value.trim() : null) : confirmed);
    };

    btnOk.onclick = () => cleanup(true);
    btnCancel.onclick = () => cleanup(false);
  });
}

// ============================================================================
// BAGIAN 5: UNDO, REDO & PERPINDAHAN MODE LKBB / RUKIBRA
// ============================================================================
function saveHistoryState() {
  undoStack.push(JSON.stringify({ competitionMode, fieldSurfaceColor, scenes, currentSceneIdx }));
  if (undoStack.length > 25) undoStack.shift();
  redoStack = [];
  updateHistoryButtons();
}

function updateHistoryButtons() {
  const btnU = document.getElementById('btnUndo');
  const btnR = document.getElementById('btnRedo');
  if (btnU) btnU.disabled = undoStack.length === 0;
  if (btnR) btnR.disabled = redoStack.length === 0;
}

document.getElementById('btnUndo').addEventListener('click', () => {
  if (undoStack.length === 0) return;
  redoStack.push(JSON.stringify({ competitionMode, fieldSurfaceColor, scenes, currentSceneIdx }));
  const prev = JSON.parse(undoStack.pop());
  scenes = prev.scenes;
  currentSceneIdx = prev.currentSceneIdx;
  if (prev.fieldSurfaceColor) fieldSurfaceColor = prev.fieldSurfaceColor;
  drawFieldGrid();
  rebuildCanvas();
  if (is5DMode) rebuild5DFieldAndTroops();
  updateHistoryButtons();
  triggerAutoSave();
  setStatus("Undo");
});

document.getElementById('btnRedo').addEventListener('click', () => {
  if (redoStack.length === 0) return;
  undoStack.push(JSON.stringify({ competitionMode, fieldSurfaceColor, scenes, currentSceneIdx }));
  const next = JSON.parse(redoStack.pop());
  scenes = next.scenes;
  currentSceneIdx = next.currentSceneIdx;
  if (next.fieldSurfaceColor) fieldSurfaceColor = next.fieldSurfaceColor;
  drawFieldGrid();
  rebuildCanvas();
  if (is5DMode) rebuild5DFieldAndTroops();
  updateHistoryButtons();
  triggerAutoSave();
  setStatus("Redo");
});

// Shortcut Keyboard: Ctrl+Z (Undo) & Ctrl+Y / Ctrl+Shift+Z (Redo)
document.addEventListener('keydown', (e) => {
  const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target.isContentEditable) return;

  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    const key = e.key.toLowerCase();
    if (key === 'z' && !e.shiftKey) {
      e.preventDefault();
      const btnU = document.getElementById('btnUndo');
      if (btnU && !btnU.disabled) btnU.click();
    } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
      e.preventDefault();
      const btnR = document.getElementById('btnRedo');
      if (btnR && !btnR.disabled) btnR.click();
    }
  }
});

function switchCompetitionMode(newMode) {
  if (competitionMode === newMode) return;
  modeStore[competitionMode] = { scenes, currentSceneIdx };

  competitionMode = newMode;
  document.getElementById('btnModeLKBB').classList.toggle('active', newMode === 'LKBB');
  document.getElementById('btnModeRukibra').classList.toggle('active', newMode === 'RUKIBRA');

  if (!modeStore[newMode].scenes || modeStore[newMode].scenes.length === 0) {
    modeStore[newMode] = {
      scenes: [{ name: "Hitungan 1", note: "", members: createDefaultFormation(newMode) }],
      currentSceneIdx: 0
    };
  }

  scenes = modeStore[newMode].scenes;
  currentSceneIdx = modeStore[newMode].currentSceneIdx || 0;
  setSelectedMembers([]);
  updateFieldLabel();
  drawFieldGrid();
  rebuildCanvas();
  if (is5DMode) rebuild5DFieldAndTroops();
  triggerAutoSave();
  setStatus(newMode === 'LKBB' ? "Mode LKBB (Danton)" : "Mode RUKIBRA (Tiang Bendera)");
}

document.getElementById('btnModeLKBB').addEventListener('click', () => switchCompetitionMode('LKBB'));
document.getElementById('btnModeRukibra').addEventListener('click', () => switchCompetitionMode('RUKIBRA'));

// ============================================================================
// BAGIAN 6: UKURAN & GAMBAR LAPANGAN 2D
// ============================================================================
function getMemberRadius() {
  const meterPx = Math.min(fieldW / fieldMetersL, fieldH / fieldMetersW);
  return Math.max(6, Math.min(11, Math.round(meterPx * 0.38)));
}

function getSpecialZoneRect() {
  const boxW = 36;
  const boxH = 26;
  return {
    x: Math.round((fieldW - boxW) / 2),
    y: fieldH,
    width: boxW,
    height: boxH
  };
}

function updateFieldLabel() {
  const prefix = competitionMode === 'LKBB' ? 'MODE LKBB (DANTON)' : 'MODE RUKIBRA (TIANG BENDERA)';
  const sharedTag = isSharedViewMode ? ' [FORMASI DIBAGIKAN]' : '';
  document.getElementById('fieldLabel').innerText = `${prefix} — DP KANAN (${fieldMetersL}m x ${fieldMetersW}m)${sharedTag}`;
}

function calculateCanvasDimensions() {
  const prevW = fieldW;
  const prevH = fieldH;

  const winW = window.innerWidth || 360;
  const winH = window.innerHeight || 640;

  const maxW = Math.max(260, Math.min(winW - 24, 620));
  const maxH = Math.max(145, Math.min(winH - 445, 290));
  const ratio = fieldMetersL / fieldMetersW;

  if (maxW / maxH > ratio) {
    fieldH = maxH;
    fieldW = Math.round(maxH * ratio);
  } else {
    fieldW = maxW;
    fieldH = Math.round(maxW / ratio);
  }

  // Skalakan koordinat semua titik secara proporsional saat ukuran layar HP <-> PC berubah
  if (prevW > 0 && prevH > 0 && (prevW !== fieldW || prevH !== fieldH)) {
    const scaleX = fieldW / prevW;
    const scaleY = fieldH / prevH;

    const scaleSceneList = (list) => {
      if (!Array.isArray(list)) return;
      list.forEach(sc => {
        if (!sc || !Array.isArray(sc.members)) return;
        sc.members.forEach(m => {
          m.x = Math.round(m.x * scaleX);
          m.y = Math.round(m.y * scaleY);
        });
      });
    };

    scaleSceneList(scenes);
    if (modeStore.LKBB && modeStore.LKBB.scenes !== scenes) scaleSceneList(modeStore.LKBB.scenes);
    if (modeStore.RUKIBRA && modeStore.RUKIBRA.scenes !== scenes) scaleSceneList(modeStore.RUKIBRA.scenes);
  }

  stage.width(fieldW);
  stage.height(fieldH + DANTON_AREA_H);
  updateFieldLabel();
  drawFieldGrid();

  if (is5DMode) resize5DView();
}

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    calculateCanvasDimensions();
    rebuildCanvas();
    if (is5DMode) rebuild5DFieldAndTroops();
  }, 150);
});

function drawFieldGrid() {
  bgLayer.destroyChildren();
  gridLayer.clearCache();
  gridLayer.destroyChildren();

  const zBox = getSpecialZoneRect();

  bgLayer.add(new Konva.Rect({
    x: 0, y: 0, width: fieldW, height: fieldH, fill: fieldSurfaceColor
  }));

  bgLayer.add(new Konva.Rect({
    x: zBox.x, y: zBox.y, width: zBox.width, height: zBox.height,
    fill: competitionMode === 'LKBB' ? fieldSurfaceColor : '#475569'
  }));
  bgLayer.draw();

  const stepX = fieldW / fieldMetersL;
  const stepY = fieldH / fieldMetersW;

  for (let i = 1; i < fieldMetersL; i++) {
    gridLayer.add(new Konva.Line({
      points: [i * stepX, 0, i * stepX, fieldH],
      stroke: i % 5 === 0 ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.16)',
      strokeWidth: 1,
      perfectDrawEnabled: false
    }));
  }

  for (let j = 1; j < fieldMetersW; j++) {
    gridLayer.add(new Konva.Line({
      points: [0, j * stepY, fieldW, j * stepY],
      stroke: j % 5 === 0 ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.16)',
      strokeWidth: 1,
      perfectDrawEnabled: false
    }));
  }

  gridLayer.add(new Konva.Circle({
    x: fieldW / 2, y: fieldH / 2, radius: 3.5, fill: '#facc15', perfectDrawEnabled: false
  }));

  gridLayer.add(new Konva.Rect({
    x: 1, y: 1, width: fieldW - 2, height: fieldH - 2,
    stroke: '#ffffff', strokeWidth: 2, perfectDrawEnabled: false
  }));

  gridLayer.add(new Konva.Rect({
    x: zBox.x, y: zBox.y, width: zBox.width, height: zBox.height,
    stroke: '#ffffff', strokeWidth: 2, perfectDrawEnabled: false
  }));

  if (competitionMode === 'LKBB') {
    gridLayer.add(new Konva.Text({
      x: zBox.x, y: zBox.y + 7, width: zBox.width,
      align: 'center', text: 'D', fontSize: 11, fontStyle: 'bold',
      fill: 'rgba(220, 38, 38, 0.75)', perfectDrawEnabled: false
    }));
  } else {
    const cx = zBox.x + zBox.width / 2;
    const cy = zBox.y + zBox.height / 2;
    gridLayer.add(new Konva.Circle({ x: cx, y: cy, radius: 4, fill: '#e2e8f0', stroke: '#0f172a', strokeWidth: 1 }));
    gridLayer.add(new Konva.Rect({ x: cx + 2, y: cy - 6, width: 10, height: 3.5, fill: '#ef4444' }));
    gridLayer.add(new Konva.Rect({ x: cx + 2, y: cy - 2.5, width: 10, height: 3.5, fill: '#ffffff' }));
  }

  gridLayer.cache();
  gridLayer.draw();
}

document.getElementById('btnApplyField').addEventListener('click', () => {
  const l = parseInt(document.getElementById('fieldLength').value);
  const w = parseInt(document.getElementById('fieldWidth').value);
  if (!l || !w || l < 5 || w < 5) {
    showPopup("Ukuran Tidak Valid", "Masukkan panjang dan lebar minimal 5 meter.");
    return;
  }
  fieldMetersL = l;
  fieldMetersW = w;
  camDistance = Math.max(fieldMetersL, fieldMetersW) * 1.1;
  calculateCanvasDimensions();
  rebuildCanvas();
  if (is5DMode) rebuild5DFieldAndTroops();
  setStatus(`Lapang: ${l}m x ${w}m`);
});

document.getElementById('btnFieldColor').addEventListener('click', () => {
  document.getElementById('colorFieldInput').value = fieldSurfaceColor;
  document.getElementById('fieldColorModal').classList.remove('hidden');
});

document.querySelectorAll('.preset-btn[data-color]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.getElementById('colorFieldInput').value = btn.getAttribute('data-color');
  });
});

document.getElementById('btnCancelFieldColor').addEventListener('click', () => {
  document.getElementById('fieldColorModal').classList.add('hidden');
});

document.getElementById('btnApplyFieldColor').addEventListener('click', () => {
  saveHistoryState();
  fieldSurfaceColor = document.getElementById('colorFieldInput').value;
  threeCourtTexture = null;
  document.getElementById('fieldColorModal').classList.add('hidden');
  drawFieldGrid();
  if (is5DMode) rebuild5DFieldAndTroops();
  triggerAutoSave();
  setStatus("Warna lapang diperbarui");
});

// ============================================================================
// BAGIAN 7: PASUKAN 2D, BLOK LANGSUNG, SEJAJARKAN & SOROTAN NON-HALANG
// ============================================================================
function getDefaultUniform(isDanton) {
  return isDanton
    ? { cap: '#dc2626', top: '#dc2626', bottom: '#991b1b', boots: '#111827' }
    : { cap: '#dc2626', top: '#f8fafc', bottom: '#1e3a8a', boots: '#111827' };
}

function normalizeMemberUniform(m) {
  if (!m.uniform) m.uniform = getDefaultUniform(m.id === 'D');
  return m.uniform;
}

document.getElementById('btnToggleShape').addEventListener('click', () => {
  pointShape = pointShape === 'circle' ? 'person' : 'circle';
  rebuildCanvas();
  setStatus(pointShape === 'person' ? "Bentuk: Orang" : "Bentuk: Lingkaran");
});

const btnSelectBoxEl = document.getElementById('btnSelectBox');
if (btnSelectBoxEl) {
  btnSelectBoxEl.addEventListener('click', () => {
    if (selectedMemberIds.length > 0) {
      setSelectedMembers([]);
      setStatus("Pilihan blok dilepas");
    } else {
      const allTroopIds = scenes[currentSceneIdx]?.members.filter(m => m.id !== 'D').map(m => m.id) || [];
      setSelectedMembers(allTroopIds);
      setStatus(`${allTroopIds.length} pasukan diblok`);
    }
  });
}

function getTargetPointCoords() {
  const zBox = getSpecialZoneRect();
  if (competitionMode === 'LKBB') {
    const danton = scenes[currentSceneIdx]?.members.find(item => item.id === 'D');
    if (danton) return { x: danton.x, y: danton.y };
  }
  return { x: Math.round(zBox.x + zBox.width / 2), y: Math.round(zBox.y + zBox.height / 2) };
}

function getFacingToTargetAngle(memberX, memberY, targetX, targetY) {
  return Math.atan2(targetX - memberX, targetY - memberY);
}

function facingTo2DDegrees(facingRad) {
  return -(facingRad * 180) / Math.PI;
}

function createDefaultFormation(mode = competitionMode) {
  const members = [];
  const stepX = fieldW / fieldMetersL;
  const stepY = fieldH / fieldMetersW;
  const gapX = Math.max(15, stepX * 1.15);
  const gapY = Math.max(15, stepY * 1.15);

  const centerX = Math.round(fieldW / 2);
  const centerY = Math.round(fieldH / 2);
  const zBox = getSpecialZoneRect();
  const targetX = Math.round(zBox.x + zBox.width / 2);
  const targetY = Math.round(zBox.y + zBox.height / 2);

  if (mode === 'LKBB') {
    members.push({
      id: 'D',
      numLabel: 'D',
      label: 'Danton',
      note: '',
      color: '#ef4444',
      uniform: getDefaultUniform(true),
      x: targetX,
      y: targetY,
      facing: Math.PI
    });
  }

  const totalSaf = 5;
  const totalBan = 3;
  const formationWidth = (totalSaf - 1) * gapX;
  const formationHeight = (totalBan - 1) * gapY;
  const startX = centerX - (formationWidth / 2);
  const startY = centerY - (formationHeight / 2);

  let num = 1;
  for (let ban = 0; ban < totalBan; ban++) {
    for (let saf = 0; saf < totalSaf; saf++) {
      const mx = Math.round(startX + (saf * gapX));
      const my = Math.round(startY + (ban * gapY));
      members.push({
        id: 'P' + num,
        numLabel: String(num),
        label: `Pasukan ${num}`,
        note: '',
        color: '#2563eb',
        uniform: getDefaultUniform(false),
        x: mx,
        y: my,
        facing: getFacingToTargetAngle(mx, my, targetX, targetY)
      });
      num++;
    }
  }
  return members;
}

function updateMemberInspectorUI() {
  const inspector = document.getElementById('memberInspector');
  if (!inspector) return;

  if (selectedMemberIds.length === 1 && scenes[currentSceneIdx]) {
    const idx = scenes[currentSceneIdx].members.findIndex(item => item.id === selectedMemberIds[0]);
    const m = idx >= 0 ? scenes[currentSceneIdx].members[idx] : null;
    if (m) {
      ensureMemberDisplayFields(m, idx + 1);
      inspector.classList.remove('hidden');
      document.getElementById('inspectorNumberInput').value = m.numLabel;
      document.getElementById('inspectorNameInput').value = m.label;
      document.getElementById('inspectorNotePrefix').innerText = `${m.label} :`;
      document.getElementById('inspectorNoteInput').value = m.note || '';

      if (m.note && m.note.trim() !== '') {
        setStatus(`${m.label} : ${m.note}`);
      } else {
        setStatus(`Sorot: ${m.label} (No. ${m.numLabel})`);
      }
      return;
    }
  }
  inspector.classList.add('hidden');
}

function saveInspectorChanges() {
  if (selectedMemberIds.length !== 1 || !scenes[currentSceneIdx]) return;
  const targetId = selectedMemberIds[0];
  const newNum = document.getElementById('inspectorNumberInput').value.trim();
  const newName = document.getElementById('inspectorNameInput').value.trim();
  const newNote = document.getElementById('inspectorNoteInput').value.trim();

  if (!newName && !newNum) return;

  saveHistoryState();
  scenes.forEach(sc => {
    const item = sc.members.find(m => m.id === targetId);
    if (item) {
      if (newNum) item.numLabel = newNum;
      if (newName) item.label = newName;
    }
  });

  const activeMember = scenes[currentSceneIdx].members.find(m => m.id === targetId);
  if (activeMember) {
    activeMember.note = newNote;
    document.getElementById('inspectorNotePrefix').innerText = `${activeMember.label} :`;
  }

  rebuildCanvas();
  if (is5DMode) update5DSelectionHighlight();
  triggerAutoSave();
  setStatus(newNote ? `${newName} : ${newNote}` : `Disimpan: [${newNum}] ${newName}`);
}

document.getElementById('btnSaveInspector').addEventListener('click', saveInspectorChanges);
document.getElementById('inspectorNumberInput').addEventListener('change', saveInspectorChanges);
document.getElementById('inspectorNameInput').addEventListener('change', saveInspectorChanges);
document.getElementById('inspectorNoteInput').addEventListener('change', saveInspectorChanges);

const sceneNoteInputEl = document.getElementById('sceneNoteInput');
sceneNoteInputEl.addEventListener('input', () => {
  if (scenes[currentSceneIdx]) {
    scenes[currentSceneIdx].note = sceneNoteInputEl.value;
    triggerAutoSave();
  }
});

function setSelectedMembers(ids) {
  selectedMemberIds = ids;
  document.getElementById('btnDeleteSelected').disabled = ids.length === 0;
  document.getElementById('btnRenameMember').disabled = ids.length !== 1;
  document.querySelectorAll('.align-btn').forEach(btn => {
    btn.disabled = ids.length < 2;
  });

  if (btnSelectBoxEl) {
    btnSelectBoxEl.classList.toggle('active-mode', ids.length > 0);
  }

  // Balon nama (hoverTag) hanya tampil jika TEPAT 1 titik dipilih agar tidak menghalangi klik banyak titik
  const showSingleBalloon = ids.length === 1;

  Object.keys(memberNodes).forEach(key => {
    const isSel = ids.includes(key);
    const mainShape = memberNodes[key].findOne('.mainBody');
    const tagBg = memberNodes[key].findOne('.hoverTag');
    if (mainShape) {
      mainShape.stroke(isSel ? '#facc15' : '#ffffff');
      mainShape.strokeWidth(isSel ? 2.5 : 1.5);
    }
    if (tagBg) {
      tagBg.visible(isSel && showSingleBalloon);
    }
  });
  troopLayer.batchDraw();

  updateMemberInspectorUI();

  if (is5DMode) {
    update5DSelectionHighlight();
  }
}

function toggleCustomMemberSelection(id) {
  if (selectedMemberIds.includes(id)) {
    setSelectedMembers(selectedMemberIds.filter(item => item !== id));
  } else {
    setSelectedMembers([...selectedMemberIds, id]);
  }
  if (selectedMemberIds.length > 1) {
    setStatus(`${selectedMemberIds.length} titik dipilih (siap disejajarkan)`);
  }
}

// Fitur Sejajarkan Cerdas (Titik klik ke-1 jadi patokan, titik depan/belakang tetap jaga jarak)
function alignSelectedMembers(alignType) {
  const sceneData = scenes[currentSceneIdx];
  if (!sceneData || selectedMemberIds.length < 2) {
    setStatus("Pilih minimal 2 titik untuk disejajarkan");
    return;
  }

  const targets = selectedMemberIds
    .map(id => sceneData.members.find(m => m.id === id))
    .filter(Boolean);

  if (targets.length < 2) return;
  saveHistoryState();

  // Titik pertama yang diklik menjadi jangkar patokan
  const anchor = targets[0];
  const minGap = Math.max(12, Math.round(getMemberRadius() * 1.9));

  if (alignType === 'left' || alignType === 'right') {
    // Sejajarkan vertikal (sumbu X), jaga jarak titik yang berada di sebelah kiri/kanan jangkar
    const isLeft = alignType === 'left';
    targets.forEach(m => {
      if (m.id === anchor.id) return;
      const dx = m.x - anchor.x;
      if (isLeft) {
        // Jika titik berada jauh di kiri jangkar (seperti titik 6), pertahankan jaraknya agar tidak dempet
        if (dx < -minGap * 0.6) {
          m.x = anchor.x + dx;
        } else {
          m.x = anchor.x;
        }
      } else {
        // Jika titik berada jauh di kanan jangkar, pertahankan jaraknya
        if (dx > minGap * 0.6) {
          m.x = anchor.x + dx;
        } else {
          m.x = anchor.x;
        }
      }
    });
  } else if (alignType === 'top' || alignType === 'bottom') {
    // Sejajarkan horizontal (sumbu Y), jaga jarak titik yang berada di depan/belakang jangkar
    const isTop = alignType === 'top';
    targets.forEach(m => {
      if (m.id === anchor.id) return;
      const dy = m.y - anchor.y;
      if (isTop) {
        if (dy < -minGap * 0.6) {
          m.y = anchor.y + dy;
        } else {
          m.y = anchor.y;
        }
      } else {
        if (dy > minGap * 0.6) {
          m.y = anchor.y + dy;
        } else {
          m.y = anchor.y;
        }
      }
    });
  }

  targets.forEach(m => {
    const node = memberNodes[m.id];
    if (node) {
      node.to({ x: m.x, y: m.y, duration: 0.2 });
    }
  });
  troopLayer.batchDraw();

  if (is5DMode) {
    sync5DPositions(true);
    triggerHaptic5D(15);
  }
  triggerAutoSave();

  const labelMap = { left: 'Kiri', right: 'Kanan', top: 'Atas', bottom: 'Bawah' };
  setStatus(`${targets.length} titik disejajarkan ke ${labelMap[alignType]} (patokan: ${anchor.numLabel})`);
}

document.querySelectorAll('.align-btn[data-align]').forEach(btn => {
  btn.addEventListener('click', () => {
    alignSelectedMembers(btn.getAttribute('data-align'));
  });
});

let selStartX = 0;
let selStartY = 0;
let isSelectingRect = false;
let didDragSelectBox = false;
let isPinching2D = false;

// Deteksi 2 jari langsung di wrapper lapangan 2D
const wrap2D = document.getElementById('fieldWrapper2D');
if (wrap2D) {
  wrap2D.addEventListener('touchstart', (e) => {
    if (e.touches.length >= 2) {
      isPinching2D = true;
      isSelectingRect = false;
      didDragSelectBox = false;
      selectionRect.visible(false);
      uiLayer.batchDraw();
    }
  }, { passive: true });

  wrap2D.addEventListener('touchend', (e) => {
    if (e.touches.length < 2) {
      isPinching2D = false;
    }
  }, { passive: true });
}

stage.on('pointerdown', (e) => {
  // Jika jari kedua atau sedang cubit 2 jari, batalkan blok
  if (isPinching2D || (e.evt && e.evt.pointerType === 'touch' && !e.evt.isPrimary)) {
    isSelectingRect = false;
    selectionRect.visible(false);
    uiLayer.batchDraw();
    return;
  }

  if (e.target === stage) {
    const pos = stage.getPointerPosition();
    if (!pos) return;

    isSelectingRect = true;
    didDragSelectBox = false;
    selStartX = pos.x;
    selStartY = pos.y;
    selectionRect.setAttrs({
      x: selStartX, y: selStartY, width: 0, height: 0, visible: true
    });
    uiLayer.batchDraw();
  }
});

stage.on('pointermove', (e) => {
  if (isPinching2D || (e.evt && e.evt.pointerType === 'touch' && !e.evt.isPrimary)) {
    isSelectingRect = false;
    selectionRect.visible(false);
    uiLayer.batchDraw();
    return;
  }
  if (!isSelectingRect) return;
  const pos = stage.getPointerPosition();
  if (!pos) return;

  const w = Math.abs(pos.x - selStartX);
  const h = Math.abs(pos.y - selStartY);
  if (w > 5 || h > 5) didDragSelectBox = true;

  selectionRect.setAttrs({
    x: Math.min(selStartX, pos.x),
    y: Math.min(selStartY, pos.y),
    width: w,
    height: h
  });
  uiLayer.batchDraw();
});

stage.on('pointerup', () => {
  if (!isSelectingRect) return;
  isSelectingRect = false;
  const box = selectionRect.getClientRect();
  selectionRect.visible(false);
  uiLayer.batchDraw();

  if (!didDragSelectBox) {
    setSelectedMembers([]);
    return;
  }

  const matched = [];
  scenes[currentSceneIdx].members.forEach(m => {
    if (m.x >= box.x && m.x <= box.x + box.width && m.y >= box.y && m.y <= box.y + box.height) {
      matched.push(m.id);
    }
  });

  setSelectedMembers(matched);
  if (matched.length > 0) setStatus(`${matched.length} titik terblok`);
});

function rebuildCanvas() {
  troopLayer.destroyChildren();
  memberNodes = {};
  const prevSelected = [...selectedMemberIds];
  renderScene(currentSceneIdx, false);
  const validSel = prevSelected.filter(id => memberNodes[id]);
  setSelectedMembers(validSel);
}

function buildMemberNode(m, r, memberIdx = 0) {
  ensureMemberDisplayFields(m, memberIdx + 1);
  const uni = normalizeMemberUniform(m);
  const fillCol = m.id === 'D' ? uni.top : (uni.top !== '#f8fafc' ? uni.top : m.color);
  const textColors = getContrastTextColors(fillCol);
  const rotDeg = facingTo2DDegrees(m.facing !== undefined ? m.facing : 0);

  const group = new Konva.Group({
    x: m.x,
    y: m.y,
    draggable: true
  });

  const dirPointer = new Konva.Group({
    name: 'dirPointer',
    rotation: rotDeg,
    listening: false
  });
  dirPointer.add(new Konva.Line({
    points: [0, r * 0.4, 0, r + 5],
    stroke: '#facc15',
    strokeWidth: 2,
    lineCap: 'round',
    perfectDrawEnabled: false
  }));
  dirPointer.add(new Konva.Circle({
    x: 0, y: r + 5, radius: 2, fill: '#facc15', perfectDrawEnabled: false
  }));
  group.add(dirPointer);

  if (pointShape === 'person') {
    const shoulders = new Konva.Ellipse({
      name: 'mainBody',
      radiusX: r * 1.25,
      radiusY: r * 0.65,
      fill: uni.top,
      stroke: '#ffffff',
      strokeWidth: 1.5,
      perfectDrawEnabled: false
    });

    const head = new Konva.Circle({
      y: -r * 0.15,
      radius: r * 0.52,
      fill: uni.cap,
      stroke: '#1e293b',
      strokeWidth: 1,
      listening: false,
      perfectDrawEnabled: false
    });

    const text = new Konva.Text({
      name: 'labelText',
      text: m.numLabel,
      y: r * 0.85,
      fontSize: Math.max(7, Math.round(r * 0.78)),
      fontStyle: 'bold',
      fill: '#ffffff',
      stroke: '#0f172a',
      strokeWidth: 0.45,
      width: 48,
      align: 'center',
      offsetX: 24,
      listening: false,
      perfectDrawEnabled: false
    });

    group.add(shoulders);
    group.add(head);
    group.add(text);
  } else {
    const circle = new Konva.Circle({
      name: 'mainBody',
      radius: r,
      fill: fillCol,
      stroke: '#ffffff',
      strokeWidth: 1.5,
      perfectDrawEnabled: false
    });

    const fontSize = m.numLabel.length > 2
      ? Math.max(6, Math.round(r * 0.65))
      : Math.max(7, Math.round(r * 0.82));

    const text = new Konva.Text({
      name: 'labelText',
      text: m.numLabel,
      fontSize: fontSize,
      fontStyle: 'bold',
      fill: textColors.fill,
      stroke: textColors.stroke,
      strokeWidth: 0.4,
      width: r * 2.4,
      align: 'center',
      offsetX: r * 1.2,
      offsetY: fontSize * 0.5,
      listening: false,
      perfectDrawEnabled: false
    });

    group.add(circle);
    group.add(text);
  }

  const hoverLabel = new Konva.Label({
    name: 'hoverTag',
    y: -r - 4,
    visible: selectedMemberIds.length === 1 && selectedMemberIds[0] === m.id,
    listening: false
  });
  hoverLabel.add(new Konva.Tag({
    fill: '#0f172a',
    stroke: '#facc15',
    strokeWidth: 1,
    cornerRadius: 4,
    pointerDirection: 'down',
    pointerWidth: 6,
    pointerHeight: 4
  }));
  hoverLabel.add(new Konva.Text({
    name: 'hoverTagText',
    text: m.note ? `${m.label} : ${m.note}` : m.label,
    fontSize: 9,
    fontStyle: 'bold',
    padding: 3,
    fill: '#facc15'
  }));
  group.add(hoverLabel);

  let wasDragged = false;
  group.on('pointerdown', (e) => {
    e.cancelBubble = true;
    wasDragged = false;
  });

  group.on('pointerup', (e) => {
    e.cancelBubble = true;
    if (!wasDragged) {
      toggleCustomMemberSelection(m.id);
    }
  });

  let dragStartPositions = {};
  group.on('dragstart', () => {
    saveHistoryState();
    const activeDragIds = selectedMemberIds.includes(m.id) ? selectedMemberIds : [m.id];
    group.setAttr('activeDragIds', activeDragIds);

    dragStartPositions = {};
    activeDragIds.forEach(id => {
      if (memberNodes[id]) {
        dragStartPositions[id] = { x: memberNodes[id].x(), y: memberNodes[id].y() };
      }
    });
  });

  group.on('dragmove', () => {
    wasDragged = true;
    const origin = dragStartPositions[m.id];
    const activeDragIds = group.getAttr('activeDragIds') || [m.id];
    if (!origin) return;
    const dx = group.x() - origin.x;
    const dy = group.y() - origin.y;

    activeDragIds.forEach(id => {
      if (id !== m.id && memberNodes[id] && dragStartPositions[id]) {
        memberNodes[id].position({
          x: dragStartPositions[id].x + dx,
          y: dragStartPositions[id].y + dy
        });
      }
    });
  });

  group.on('dragend', () => {
    const targetPt = getTargetPointCoords();
    const activeDragIds = group.getAttr('activeDragIds') || [m.id];
    activeDragIds.forEach(id => {
      const target = scenes[currentSceneIdx].members.find(item => item.id === id);
      const node = memberNodes[id];
      if (target && node) {
        target.x = Math.round(node.x());
        target.y = Math.round(node.y());
        if (target.id !== 'D' && target.customFacing !== true) {
          target.facing = getFacingToTargetAngle(target.x, target.y, targetPt.x, targetPt.y);
          const ptr = node.findOne('.dirPointer');
          if (ptr) ptr.rotation(facingTo2DDegrees(target.facing));
        }
      }
    });
    troopLayer.batchDraw();
    triggerAutoSave();
  });

  return group;
}

function renderScene(sceneIndex, animate = true) {
  currentSceneIdx = sceneIndex;
  const sceneData = scenes[sceneIndex];
  if (!sceneData) return;

  if (sceneNoteInputEl) {
    sceneNoteInputEl.value = sceneData.note || '';
  }

  const r = getMemberRadius();
  const currentIds = sceneData.members.map(m => m.id);
  Object.keys(memberNodes).forEach(id => {
    if (!currentIds.includes(id)) {
      memberNodes[id].destroy();
      delete memberNodes[id];
    }
  });

  sceneData.members.forEach((m, idx) => {
    ensureMemberDisplayFields(m, idx + 1);
    if (!memberNodes[m.id]) {
      const node = buildMemberNode(m, r, idx);
      troopLayer.add(node);
      memberNodes[m.id] = node;
    } else {
      const lbl = memberNodes[m.id].findOne('.labelText');
      if (lbl) lbl.text(m.numLabel);

      const hoverText = memberNodes[m.id].findOne('.hoverTagText');
      if (hoverText) hoverText.text(m.note ? `${m.label} : ${m.note}` : m.label);

      const ptr = memberNodes[m.id].findOne('.dirPointer');
      if (ptr) ptr.rotation(facingTo2DDegrees(m.facing !== undefined ? m.facing : 0));

      if (animate) {
        memberNodes[m.id].to({ x: m.x, y: m.y, duration: 0.25 });
      } else {
        memberNodes[m.id].position({ x: m.x, y: m.y });
      }
    }
  });

  troopLayer.draw();
  renderTimelineUI();
  updateMemberInspectorUI();

  if (is5DMode) {
    sync5DPositions(animate);
  }
}

// ============================================================================
// KONTROL ARAH, PERPINDAHAN LANGKAH & HALUAN
// ============================================================================
function applyDirectionAndHaluan(dirMode, stepMultiplier = 1, customTargets = null) {
  const sceneData = scenes[currentSceneIdx];
  if (!sceneData || sceneData.members.length === 0) return;

  const targets = customTargets || (selectedMemberIds.length > 0
    ? sceneData.members.filter(m => selectedMemberIds.includes(m.id))
    : sceneData.members.filter(m => m.id !== 'D'));

  if (targets.length === 0) return;
  saveHistoryState();

  const stepPx = Math.max(12, Math.round(Math.min(fieldW / fieldMetersL, fieldH / fieldMetersW))) * stepMultiplier;

  if (dirMode === 'atas') {
    targets.forEach(m => { m.facing = Math.PI; m.customFacing = true; });
  } else if (dirMode === 'bawah') {
    targets.forEach(m => { m.facing = 0; m.customFacing = true; });
  } else if (dirMode === 'kiri') {
    targets.forEach(m => { m.facing = -Math.PI / 2; m.customFacing = true; });
  } else if (dirMode === 'kanan') {
    targets.forEach(m => { m.facing = Math.PI / 2; m.customFacing = true; });
  } else if (dirMode === 'balik_kanan') {
    targets.forEach(m => { m.facing = (m.facing || 0) + Math.PI; m.customFacing = true; });
  } else if (dirMode === 'hadapkiri_relatif') {
    targets.forEach(m => { m.facing = (m.facing || 0) + (Math.PI / 2); m.customFacing = true; });
  } else if (dirMode === 'hadapkanan_relatif') {
    targets.forEach(m => { m.facing = (m.facing || 0) - (Math.PI / 2); m.customFacing = true; });
  } else if (dirMode === 'serong_kiri') {
    targets.forEach(m => { m.facing = (m.facing || 0) + (Math.PI / 4); m.customFacing = true; });
  } else if (dirMode === 'serong_kanan') {
    targets.forEach(m => { m.facing = (m.facing || 0) - (Math.PI / 4); m.customFacing = true; });
  } else if (dirMode === 'maju') {
    targets.forEach(m => {
      const ang = m.facing !== undefined ? m.facing : 0;
      m.x = Math.max(4, Math.min(fieldW - 4, Math.round(m.x + Math.sin(ang) * stepPx)));
      m.y = Math.max(4, Math.min(fieldH + DANTON_AREA_H - 4, Math.round(m.y + Math.cos(ang) * stepPx)));
    });
  } else if (dirMode === 'mundur') {
    targets.forEach(m => {
      const ang = m.facing !== undefined ? m.facing : 0;
      m.x = Math.max(4, Math.min(fieldW - 4, Math.round(m.x - Math.sin(ang) * stepPx)));
      m.y = Math.max(4, Math.min(fieldH + DANTON_AREA_H - 4, Math.round(m.y - Math.cos(ang) * stepPx)));
    });
  } else if (dirMode === 'geser_kanan') {
    targets.forEach(m => {
      const ang = m.facing !== undefined ? m.facing : 0;
      m.x = Math.max(4, Math.min(fieldW - 4, Math.round(m.x - Math.cos(ang) * stepPx)));
      m.y = Math.max(4, Math.min(fieldH + DANTON_AREA_H - 4, Math.round(m.y + Math.sin(ang) * stepPx)));
    });
  } else if (dirMode === 'geser_kiri') {
    targets.forEach(m => {
      const ang = m.facing !== undefined ? m.facing : 0;
      m.x = Math.max(4, Math.min(fieldW - 4, Math.round(m.x + Math.cos(ang) * stepPx)));
      m.y = Math.max(4, Math.min(fieldH + DANTON_AREA_H - 4, Math.round(m.y - Math.sin(ang) * stepPx)));
    });
  } else if (dirMode === 'haluan_kiri' || dirMode === 'haluan_kanan') {
    const isLeft = dirMode === 'haluan_kiri';
    const rot2D = isLeft ? -(Math.PI / 4) : (Math.PI / 4);

    if (targets.length > 1) {
      const avgFacing = targets[0].facing !== undefined ? targets[0].facing : 0;
      const rightVecX = -Math.cos(avgFacing);
      const rightVecY = Math.sin(avgFacing);

      let pivot = targets[0];
      let bestScore = (pivot.x * rightVecX) + (pivot.y * rightVecY);

      targets.forEach(m => {
        const score = (m.x * rightVecX) + (m.y * rightVecY);
        if ((isLeft && score < bestScore) || (!isLeft && score > bestScore)) {
          bestScore = score;
          pivot = m;
        }
      });

      const cosA = Math.cos(rot2D);
      const sinA = Math.sin(rot2D);

      targets.forEach(m => {
        const dx = m.x - pivot.x;
        const dy = m.y - pivot.y;
        m.x = Math.max(4, Math.min(fieldW - 4, Math.round(pivot.x + (dx * cosA - dy * sinA))));
        m.y = Math.max(4, Math.min(fieldH + DANTON_AREA_H - 4, Math.round(pivot.y + (dx * sinA + dy * cosA))));
        m.facing = (m.facing || 0) - rot2D;
        m.customFacing = true;
      });
    } else {
      targets[0].facing = (targets[0].facing || 0) - rot2D;
      targets[0].customFacing = true;
    }
  }

  targets.forEach(m => {
    const node = memberNodes[m.id];
    if (node) {
      node.to({ x: m.x, y: m.y, duration: 0.25 });
      const ptr = node.findOne('.dirPointer');
      if (ptr) ptr.rotation(facingTo2DDegrees(m.facing));
    }
  });
  troopLayer.batchDraw();

  if (is5DMode) {
    sync5DPositions(true);
    triggerHaptic5D(18);
  }
  triggerAutoSave();
}

function setActiveMarchButton(activeId) {
  ['btnLangkahBiasa', 'btnLangkahTegap', 'btnLariMaju'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('active-mode', id === activeId);
  });
}

document.querySelectorAll('.dir-btn[data-dir]').forEach(btn => {
  btn.addEventListener('click', () => {
    const dir = btn.getAttribute('data-dir');
    const stepSel = document.getElementById('stepCountSelect');
    const steps = stepSel ? (parseInt(stepSel.value, 10) || 1) : 1;

    // Jika klik langkah kiri/kanan/depan/belakang: tangan diam, tempo 70 BPM
    if (['geser_kiri', 'geser_kanan', 'maju', 'mundur'].includes(dir)) {
      marchModeType = 'langkah_terbatas';
      setActiveMarchButton('');
      setStatus(`Langkah ${dir.replace('geser_', '')} ${steps}x (70 BPM, tangan diam)`);
      setTimeout(() => {
        if (marchModeType === 'langkah_terbatas') marchModeType = 'biasa';
      }, 1500 + (steps * 400));
    }

    applyDirectionAndHaluan(dir, steps);
  });
});

// 1. Tombol Langkah Biasa (96 BPM, Tangan 45°/30°, tidak dihentak)
const btnBiasaEl = document.getElementById('btnLangkahBiasa');
if (btnBiasaEl) {
  btnBiasaEl.addEventListener('click', () => {
    marchModeType = 'biasa';
    setActiveMarchButton('btnLangkahBiasa');
    const stepSel = document.getElementById('stepCountSelect');
    const steps = stepSel ? (parseInt(stepSel.value, 10) || 1) : 1;
    setStatus("Langkah Biasa (96 BPM, Tangan 45°/30°)");
    applyDirectionAndHaluan('maju', steps);
  });
}

// 2. Tombol Langkah Tegap (96 BPM, Tangan 90°/30°, kaki dihentak)
const btnTegapEl = document.getElementById('btnLangkahTegap');
if (btnTegapEl) {
  btnTegapEl.addEventListener('click', () => {
    marchModeType = 'tegap';
    setActiveMarchButton('btnLangkahTegap');
    const stepSel = document.getElementById('stepCountSelect');
    const steps = stepSel ? (parseInt(stepSel.value, 10) || 1) : 1;
    setStatus("Langkah Tegap (96 BPM, Tangan 90°/30°, hentak)");
    applyDirectionAndHaluan('maju', steps);
  });
}

// 3. Tombol Lari Maju (160 BPM, langkah 70cm, tangan depan perut)
const btnLariEl = document.getElementById('btnLariMaju');
if (btnLariEl) {
  btnLariEl.addEventListener('click', () => {
    marchModeType = 'lari';
    setActiveMarchButton('btnLariMaju');
    const stepSel = document.getElementById('stepCountSelect');
    const steps = stepSel ? (parseInt(stepSel.value, 10) || 1) : 1;
    setStatus("Lari Maju (160 BPM, langkah 70cm, tangan depan perut)");
    applyDirectionAndHaluan('maju', steps * 0.7);
  });
}

// 4. Opsi Kombinasi PERPANG No. 58 Tahun 2018
const btnKombEl = document.getElementById('btnJalankanKombinasi');
if (btnKombEl) {
  btnKombEl.addEventListener('click', () => {
    const sel = document.getElementById('kombinasiSelect');
    const mode = sel ? sel.value : '';
    if (!mode) {
      setStatus("Pilih opsi kombinasi terlebih dahulu");
      return;
    }

    if (mode === 'tegap_ke_biasa') {
      marchModeType = 'tegap';
      setActiveMarchButton('btnLangkahTegap');
      setStatus("Kombinasi: Langkah Tegap → Langkah Biasa");
      applyDirectionAndHaluan('maju', 2);
      setTimeout(() => {
        marchModeType = 'biasa';
        setActiveMarchButton('btnLangkahBiasa');
        applyDirectionAndHaluan('maju', 2);
      }, 1400);
    } else if (mode === 'biasa_ke_tegap') {
      marchModeType = 'biasa';
      setActiveMarchButton('btnLangkahBiasa');
      setStatus("Kombinasi: Langkah Biasa → Langkah Tegap");
      applyDirectionAndHaluan('maju', 2);
      setTimeout(() => {
        marchModeType = 'tegap';
        setActiveMarchButton('btnLangkahTegap');
        applyDirectionAndHaluan('maju', 2);
      }, 1400);
    } else if (mode === 'biasa_ke_lari') {
      marchModeType = 'biasa';
      setActiveMarchButton('btnLangkahBiasa');
      setStatus("Kombinasi: Langkah Biasa → Lari");
      applyDirectionAndHaluan('maju', 2);
      setTimeout(() => {
        marchModeType = 'lari';
        setActiveMarchButton('btnLariMaju');
        applyDirectionAndHaluan('maju', 3 * 0.7);
      }, 1400);
    }
  });
}

// Modal Seragam
document.getElementById('btnUniformColor').addEventListener('click', () => {
  const sceneData = scenes[currentSceneIdx];
  const sampleMember = selectedMemberIds.length > 0
    ? sceneData.members.find(m => m.id === selectedMemberIds[0])
    : sceneData.members.find(m => m.id !== 'D') || sceneData.members[0];

  if (sampleMember) {
    const uni = normalizeMemberUniform(sampleMember);
    document.getElementById('colorCap').value = uni.cap;
    document.getElementById('colorTop').value = uni.top;
    document.getElementById('colorBottom').value = uni.bottom;
    document.getElementById('colorBoots').value = uni.boots;
  }

  document.getElementById('uniformTargetText').innerText = selectedMemberIds.length > 0
    ? `Terapkan ke ${selectedMemberIds.length} titik terpilih`
    : "Terapkan ke seluruh pasukan";
  document.getElementById('uniformModal').classList.remove('hidden');
});

document.getElementById('btnCancelUniform').addEventListener('click', () => {
  document.getElementById('uniformModal').classList.add('hidden');
});

document.getElementById('btnApplyUniform').addEventListener('click', () => {
  saveHistoryState();
  const newUniform = {
    cap: document.getElementById('colorCap').value,
    top: document.getElementById('colorTop').value,
    bottom: document.getElementById('colorBottom').value,
    boots: document.getElementById('colorBoots').value
  };

  scenes.forEach(sc => {
    const targets = selectedMemberIds.length > 0
      ? sc.members.filter(m => selectedMemberIds.includes(m.id))
      : sc.members.filter(m => m.id !== 'D');

    targets.forEach(m => {
      m.uniform = { ...newUniform };
      m.color = newUniform.top;
    });
  });

  document.getElementById('uniformModal').classList.add('hidden');
  rebuildCanvas();
  if (is5DMode) rebuild5DFieldAndTroops();
  triggerAutoSave();
  setStatus("Warna seragam diperbarui");
});

document.getElementById('btnAddMember').addEventListener('click', () => {
  saveHistoryState();
  const nextNum = scenes[currentSceneIdx].members.filter(m => m.id !== 'D').length + 1;
  const targetPt = getTargetPointCoords();
  const mx = Math.round(fieldW / 2);
  const my = Math.round(fieldH / 2);

  const newMember = {
    id: 'P' + Date.now(),
    numLabel: String(nextNum),
    label: `Pasukan ${nextNum}`,
    note: '',
    color: '#2563eb',
    uniform: getDefaultUniform(false),
    x: mx,
    y: my,
    facing: getFacingToTargetAngle(mx, my, targetPt.x, targetPt.y)
  };
  scenes.forEach(sc => sc.members.push(JSON.parse(JSON.stringify(newMember))));
  renderScene(currentSceneIdx, false);
  if (is5DMode) rebuild5DFieldAndTroops();
  triggerAutoSave();
  setStatus(`+ Titik ${nextNum}`);
});

document.getElementById('btnRenameMember').addEventListener('click', () => {
  if (selectedMemberIds.length !== 1) return;
  const nameInput = document.getElementById('inspectorNameInput');
  if (nameInput) {
    nameInput.focus();
    nameInput.select();
  }
});

document.getElementById('btnDeleteSelected').addEventListener('click', async () => {
  if (selectedMemberIds.length === 0) return;
  const count = selectedMemberIds.length;
  const ok = await showPopup("Hapus Titik", `Hapus ${count} titik terpilih dari semua hitungan?`, { isConfirm: true });
  if (!ok) return;

  saveHistoryState();
  scenes.forEach(sc => {
    sc.members = sc.members.filter(m => !selectedMemberIds.includes(m.id));
  });
  setSelectedMembers([]);
  renderScene(currentSceneIdx, false);
  if (is5DMode) rebuild5DFieldAndTroops();
  triggerAutoSave();
  setStatus(`${count} titik dihapus`);
});

document.getElementById('btnClearAll').addEventListener('click', async () => {
  const ok = await showPopup("Hapus Semua", "Kosongkan seluruh titik pasukan di lapangan?", { isConfirm: true });
  if (!ok) return;

  saveHistoryState();
  scenes = [{ name: "Hitungan 1", note: "", members: [] }];
  modeStore[competitionMode].scenes = scenes;
  currentSceneIdx = 0;
  setSelectedMembers([]);
  rebuildCanvas();
  if (is5DMode) rebuild5DFieldAndTroops();
  triggerAutoSave();
  setStatus("Lapang kosong");
});

document.getElementById('btnResetPos').addEventListener('click', async () => {
  const activeScene = scenes[currentSceneIdx];
  if (!activeScene) return;

  const defaultMembers = createDefaultFormation(competitionMode);
  const hasSelected = selectedMemberIds.length > 0;

  // Kasus 1: Ada titik tertentu yang sedang dipilih/diblok
  if (hasSelected) {
    const count = selectedMemberIds.length;
    const ok = await showPopup(
      "Reset Titik Terpilih",
      `Kembalikan posisi ${count} titik yang dipilih pada "${activeScene.name}" ke posisi awal?`,
      { isConfirm: true }
    );
    if (!ok) return;

    saveHistoryState();
    selectedMemberIds.forEach(id => {
      const target = activeScene.members.find(m => m.id === id);
      const defItem = defaultMembers.find(m => m.id === id);
      if (target && defItem) {
        target.x = defItem.x;
        target.y = defItem.y;
        target.facing = defItem.facing;
        target.customFacing = false;
      }
    });

    renderScene(currentSceneIdx, true);
    if (is5DMode) sync5DPositions(true);
    triggerAutoSave();
    setStatus(`${count} titik direset di ${activeScene.name}`);
    return;
  }

  // Kasus 2: Tidak ada titik terpilih -> Reset HANYA hitungan yang sedang dibuka
  if (scenes.length > 1) {
    const okScene = await showPopup(
      `Reset ${activeScene.name}`,
      `Kembalikan seluruh pasukan pada "${activeScene.name}" saja ke posisi awal (hitungan lain tidak berubah)?`,
      { isConfirm: true }
    );
    if (okScene) {
      saveHistoryState();
      // Pertahankan nama, nomor, seragam, dan catatan anggota yang sudah ada
      activeScene.members.forEach(m => {
        const defItem = defaultMembers.find(d => d.id === m.id);
        if (defItem) {
          m.x = defItem.x;
          m.y = defItem.y;
          m.facing = defItem.facing;
          m.customFacing = false;
        }
      });

      renderScene(currentSceneIdx, true);
      if (is5DMode) sync5DPositions(true);
      triggerAutoSave();
      setStatus(`${activeScene.name} direset ke posisi awal`);
      return;
    }
  }

  // Kasus 3: Reset seluruh project/timeline ke 1 hitungan awal
  const okAll = await showPopup(
    "Reset Seluruh Formasi",
    `Hapus semua hitungan dan kembalikan ke formasi awal mode ${competitionMode}?`,
    { isConfirm: true }
  );
  if (!okAll) return;

  saveHistoryState();
  scenes = [{ name: "Hitungan 1", note: "", members: defaultMembers }];
  modeStore[competitionMode].scenes = scenes;
  currentSceneIdx = 0;
  setSelectedMembers([]);
  rebuildCanvas();
  if (is5DMode) rebuild5DFieldAndTroops();
  triggerAutoSave();
  setStatus("Seluruh formasi direset");
});

function centerFormationOnField() {
  const sceneData = scenes[currentSceneIdx];
  if (!sceneData || sceneData.members.length === 0) return;

  saveHistoryState();

  if (selectedMemberIds.length > 0) {
    if (selectedMemberIds.length === 1 && selectedMemberIds[0] === 'D') {
      const danton = sceneData.members.find(m => m.id === 'D');
      const zBox = getSpecialZoneRect();
      if (danton) {
        danton.x = Math.round(zBox.x + zBox.width / 2);
        danton.y = Math.round(zBox.y + zBox.height / 2);
      }
    } else {
      const targets = sceneData.members.filter(m => selectedMemberIds.includes(m.id));
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      targets.forEach(m => {
        if (m.x < minX) minX = m.x;
        if (m.x > maxX) maxX = m.x;
        if (m.y < minY) minY = m.y;
        if (m.y > maxY) maxY = m.y;
      });
      const deltaX = (fieldW / 2) - ((minX + maxX) / 2);
      const deltaY = (fieldH / 2) - ((minY + maxY) / 2);
      targets.forEach(m => {
        m.x = Math.round(m.x + deltaX);
        m.y = Math.round(m.y + deltaY);
      });
    }
  } else {
    const troops = sceneData.members.filter(m => m.id !== 'D');
    if (troops.length > 0) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      troops.forEach(m => {
        if (m.x < minX) minX = m.x;
        if (m.x > maxX) maxX = m.x;
        if (m.y < minY) minY = m.y;
        if (m.y > maxY) maxY = m.y;
      });
      const deltaX = (fieldW / 2) - ((minX + maxX) / 2);
      const deltaY = (fieldH / 2) - ((minY + maxY) / 2);
      troops.forEach(m => {
        m.x = Math.round(m.x + deltaX);
        m.y = Math.round(m.y + deltaY);
      });
    }

    const danton = sceneData.members.find(m => m.id === 'D');
    const zBox = getSpecialZoneRect();
    if (danton) {
      danton.x = Math.round(zBox.x + zBox.width / 2);
      danton.y = Math.round(zBox.y + zBox.height / 2);
    }
  }

  renderScene(currentSceneIdx, true);
  if (is5DMode) sync5DPositions(true);
  triggerAutoSave();
  setStatus("Pasukan & Danton diketengahkan");
}

const btnCenterEl = document.getElementById('btnCenterFormation');
if (btnCenterEl) {
  btnCenterEl.addEventListener('click', centerFormationOnField);
}

// ============================================================================
// BAGIAN 8: MODE SIMULASI 5D + BLOK LANGSUNG & SOROTAN NON-HALANG
// ============================================================================
function triggerHaptic5D(ms = 16) {
  if (navigator.vibrate) {
    try { navigator.vibrate(ms); } catch (e) {}
  }
}

function create5DNameplateSprite(textStr) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.beginPath();
  ctx.roundRect(16, 20, 480, 88, 22);
  ctx.fill();

  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 34px Segoe UI, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const displayStr = textStr.length > 26 ? textStr.slice(0, 25) + '…' : textStr;
  ctx.fillText(displayStr, 256, 65);

  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.4, 0.6, 1);
  sprite.position.set(0, 2.08, 0);
  return sprite;
}

function createCourtSurfaceTexture() {
  if (threeCourtTexture && threeCourtColorCached === fieldSurfaceColor) return threeCourtTexture;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  ctx.fillStyle = fieldSurfaceColor;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 1000; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.06)';
    ctx.fillRect(x, y, 2, 2);
  }

  threeCourtTexture = new THREE.CanvasTexture(c);
  threeCourtTexture.wrapS = THREE.RepeatWrapping;
  threeCourtTexture.wrapT = THREE.RepeatWrapping;
  threeCourtTexture.repeat.set(5, 4);
  threeCourtColorCached = fieldSurfaceColor;
  return threeCourtTexture;
}

function createAIHumanFaceTexture() {
  if (threeFaceTexture) return threeFaceTexture;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#e2a77b';
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = '#1e1b18';
  ctx.fillRect(38, 46, 18, 4);
  ctx.fillRect(72, 46, 18, 4);

  [47, 81].forEach(cx => {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(cx, 55, 6, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e1b18';
    ctx.beginPath();
    ctx.arc(cx, 55, 2.5, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = '#b56554';
  ctx.fillRect(54, 78, 20, 4);

  threeFaceTexture = new THREE.CanvasTexture(c);
  return threeFaceTexture;
}

document.getElementById('btnToggle5D').addEventListener('click', () => {
  if (typeof THREE === 'undefined') {
    showPopup("Info 5D", "Library visual 5D belum siap. Pastikan internet aktif saat pertama membuka aplikasi.");
    return;
  }

  is5DMode = !is5DMode;
  const wrapper2D = document.getElementById('fieldWrapper2D');
  const wrapper5D = document.getElementById('wrapper5D');
  const camConsole = document.getElementById('cameraConsole5D');
  const controls5D = document.getElementById('controls5DOnly'); // <-- TAMBAHAN
  const btn = document.getElementById('btnToggle5D');

  if (is5DMode) {
    wrapper2D.classList.add('hidden');
    wrapper5D.classList.remove('hidden');
    camConsole.classList.remove('hidden');
    if (controls5D) controls5D.classList.remove('hidden'); // <-- TAMBAHAN
    btn.innerText = '2D';
    init5DScene();
    triggerHaptic5D(20);
    setStatus("Mode 5D Aktif");
  } else {
    wrapper5D.classList.add('hidden');
    camConsole.classList.add('hidden');
    if (controls5D) controls5D.classList.add('hidden');    // <-- TAMBAHAN
    wrapper2D.classList.remove('hidden');
    btn.innerText = '5D';
    stop5DLoop();
    rebuildCanvas();
    setStatus("Mode 2D Aktif");
  }
});

function updateCamera5DPosition() {
  if (!threeCamera) return;
  const x = camDistance * Math.sin(camElevation) * Math.sin(camAzimuth);
  const y = camDistance * Math.cos(camElevation);
  const z = camDistance * Math.sin(camElevation) * Math.cos(camAzimuth);
  threeCamera.position.set(x, Math.max(1.5, y), z);
  threeCamera.lookAt(0, 0.85, 0);
}

document.querySelectorAll('.cam-btn[data-view]').forEach(btn => {
  btn.addEventListener('click', () => {
    const view = btn.getAttribute('data-view');
    document.querySelectorAll('.cam-btn[data-view]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    if (view === 'lomba') { camAzimuth = 0.28; camElevation = 0.92; }
    else if (view === 'juri') { camAzimuth = Math.PI / 2; camElevation = 0.85; }
    else if (view === 'belakang') { camAzimuth = -Math.PI / 2; camElevation = 0.85; }
    else if (view === 'danton') { camAzimuth = 0; camElevation = 0.85; }
    else if (view === 'atas') { camAzimuth = 0; camElevation = 0.05; }
    updateCamera5DPosition();
  });
});

function init5DScene() {
  const container = document.getElementById('canvas-5d-container');
  const totalH = fieldH + DANTON_AREA_H;
  container.style.width = fieldW + 'px';
  container.style.height = totalH + 'px';

  if (!threeRenderer) {
    threeScene = new THREE.Scene();
    threeScene.background = new THREE.Color(0xe0f2fe);
    threeScene.fog = new THREE.FogExp2(0xe0f2fe, 0.005);

    threeCamera = new THREE.PerspectiveCamera(38, fieldW / totalH, 0.1, 220);
    camDistance = Math.max(fieldMetersL, fieldMetersW) * 1.1;
    updateCamera5DPosition();

    threeRenderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'default', preserveDrawingBuffer: true });
    threeRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    threeRenderer.setSize(fieldW, totalH);
    container.innerHTML = '';
    container.appendChild(threeRenderer.domElement);

    threeScene.add(new THREE.HemisphereLight(0xffffff, 0x64748b, 0.95));
    const sunLight = new THREE.DirectionalLight(0xfffbeb, 0.85);
    sunLight.position.set(16, 32, 18);
    threeScene.add(sunLight);

    let isDraggingCam = false;
    let isBlocking5D = false;
    let didDragBlock5D = false;
    let blockStart5D = { x: 0, y: 0 };
    let draggedMemberId = null;
    let didMove5D = false;
    let dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    let dragStart3DPositions = {};
    let dragOriginPoint = new THREE.Vector3();
    let prevPointerX = 0;
    let prevPointerY = 0;

    const selBoxEl = document.getElementById('selectionBox5D');
    const domEl = threeRenderer.domElement;

    domEl.addEventListener('contextmenu', (e) => e.preventDefault());

    domEl.addEventListener('wheel', (e) => {
      e.preventDefault();
      camDistance = Math.max(5.5, Math.min(65, camDistance + (e.deltaY * 0.015)));
      updateCamera5DPosition();
    }, { passive: false });
// Cubit 2 jari khusus di layar 5D untuk Zoom (camDistance) & Putar Kamera (camAzimuth / camElevation)
    let pinch5DStartDist = 0;
    let pinch5DStartMidX = 0;
    let pinch5DStartMidY = 0;

    domEl.addEventListener('touchstart', (e) => {
   if (e.touches.length === 2) {
     isBlocking5D = false;
     didDragBlock5D = false;
     draggedMemberId = null;
     selBoxEl.classList.add('hidden');

     const dx = e.touches[0].clientX - e.touches[1].clientX;
     const dy = e.touches[0].clientY - e.touches[1].clientY;
     pinch5DStartDist = Math.hypot(dx, dy);
     pinch5DStartMidX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
     pinch5DStartMidY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
   }
 }, { passive: false });

    domEl.addEventListener('touchmove', (e) => {
      if (e.touches.length === 2 && pinch5DStartDist > 10) {
        e.preventDefault();
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const curDist = Math.hypot(dx, dy);
        const curMidX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const curMidY = (e.touches[0].clientY + e.touches[1].clientY) / 2;

        // Zoom in / out
        const deltaDist = curDist - pinch5DStartDist;
        camDistance = Math.max(5.5, Math.min(65, camDistance - deltaDist * 0.05));
        pinch5DStartDist = curDist;

        // Putar sudut pandang kamera 5D
        const moveX = curMidX - pinch5DStartMidX;
        const moveY = curMidY - pinch5DStartMidY;
        camAzimuth -= moveX * 0.008;
        camElevation = Math.max(0.05, Math.min(1.42, camElevation - moveY * 0.008));
        pinch5DStartMidX = curMidX;
        pinch5DStartMidY = curMidY;

        updateCamera5DPosition();
      }
    }, { passive: false });

    domEl.addEventListener('touchend', (e) => {
      if (e.touches.length < 2) {
        pinch5DStartDist = 0;
      }
    }, { passive: true });
    
    const getRaycasterFromEvent = (e) => {
      const rect = domEl.getBoundingClientRect();
      const mouse = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      const rc = new THREE.Raycaster();
      rc.setFromCamera(mouse, threeCamera);
      return rc;
    };

    domEl.addEventListener('pointerdown', (e) => {
   if (e.pointerType === 'touch' && !e.isPrimary) return;
   const rect = domEl.getBoundingClientRect();
      if (e.button === 2 || e.button === 1) {
        isDraggingCam = true;
        didMove5D = false;
        prevPointerX = e.clientX;
        prevPointerY = e.clientY;
        return;
      }

      const rc = getRaycasterFromEvent(e);
      const allMeshes = [];
      Object.entries(threeMembers).forEach(([id, group]) => {
        group.traverse(child => {
          if (child.isMesh) {
            child.userData.memberId = id;
            allMeshes.push(child);
          }
        });
      });

      const hits = rc.intersectObjects(allMeshes);
      if (hits.length > 0 && hits[0].object.userData.memberId) {
        draggedMemberId = hits[0].object.userData.memberId;
        didMove5D = false;

        saveHistoryState();
        triggerHaptic5D(15);

        const activeDragIds5D = selectedMemberIds.includes(draggedMemberId)
          ? selectedMemberIds
          : [draggedMemberId];

        rc.ray.intersectPlane(dragPlane, dragOriginPoint);
        dragStart3DPositions = {};
        activeDragIds5D.forEach(id => {
          if (threeMembers[id]) dragStart3DPositions[id] = threeMembers[id].position.clone();
        });
      } else {
        isBlocking5D = true;
        didDragBlock5D = false;
        blockStart5D = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        selBoxEl.style.left = blockStart5D.x + 'px';
        selBoxEl.style.top = blockStart5D.y + 'px';
        selBoxEl.style.width = '0px';
        selBoxEl.style.height = '0px';
        selBoxEl.classList.remove('hidden');
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (!is5DMode) return;
      const rect = domEl.getBoundingClientRect();

      if (isBlocking5D) {
        const curX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
        const curY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
        const w = Math.abs(curX - blockStart5D.x);
        const h = Math.abs(curY - blockStart5D.y);
        if (w > 5 || h > 5) didDragBlock5D = true;

        selBoxEl.style.left = Math.min(blockStart5D.x, curX) + 'px';
        selBoxEl.style.top = Math.min(blockStart5D.y, curY) + 'px';
        selBoxEl.style.width = w + 'px';
        selBoxEl.style.height = h + 'px';
        return;
      }

      if (draggedMemberId) {
        didMove5D = true;
        const rc = getRaycasterFromEvent(e);
        const currentHit = new THREE.Vector3();
        if (rc.ray.intersectPlane(dragPlane, currentHit)) {
          const dx = currentHit.x - dragOriginPoint.x;
          const dz = currentHit.z - dragOriginPoint.z;

          Object.entries(dragStart3DPositions).forEach(([id, startP]) => {
            const fig = threeMembers[id];
            if (fig && startP) {
              const nx = startP.x + dx;
              const nz = startP.z + dz;
              fig.position.set(nx, 0, nz);
              fig.userData.targetPos.set(nx, 0, nz);

              const pos2D = map3DTo2D(nx, nz);
              const targetData = scenes[currentSceneIdx].members.find(m => m.id === id);
              if (targetData) {
                targetData.x = pos2D.x;
                targetData.y = pos2D.y;
              }
            }
          });
        }
      } else if (isDraggingCam) {
        const dx = e.clientX - prevPointerX;
        const dy = e.clientY - prevPointerY;
        if (Math.hypot(dx, dy) > 4) didMove5D = true;
        prevPointerX = e.clientX;
        prevPointerY = e.clientY;

        camAzimuth -= dx * 0.012;
        camElevation = Math.max(0.05, Math.min(1.42, camElevation - dy * 0.01));
        updateCamera5DPosition();
      }
    });

    window.addEventListener('pointerup', () => {
      if (isBlocking5D) {
        isBlocking5D = false;
        const boxLeft = parseFloat(selBoxEl.style.left);
        const boxTop = parseFloat(selBoxEl.style.top);
        const boxRight = boxLeft + parseFloat(selBoxEl.style.width);
        const boxBottom = boxTop + parseFloat(selBoxEl.style.height);
        selBoxEl.classList.add('hidden');

        if (!didDragBlock5D) {
          setSelectedMembers([]);
          return;
        }

        const matched = [];
        const rect = domEl.getBoundingClientRect();
        Object.entries(threeMembers).forEach(([id, fig]) => {
          const worldPos = new THREE.Vector3(fig.position.x, 0.85, fig.position.z);
          worldPos.project(threeCamera);
          const screenX = (worldPos.x * 0.5 + 0.5) * rect.width;
          const screenY = (-worldPos.y * 0.5 + 0.5) * rect.height;
          if (screenX >= boxLeft && screenX <= boxRight && screenY >= boxTop && screenY <= boxBottom) {
            matched.push(id);
          }
        });

        setSelectedMembers(matched);
        if (matched.length > 0) setStatus(`${matched.length} titik terblok`);
      }

      if (draggedMemberId) {
        if (!didMove5D) {
          toggleCustomMemberSelection(draggedMemberId);
        } else {
          triggerAutoSave();
        }
        draggedMemberId = null;
      }

      if (isDraggingCam) {
        isDraggingCam = false;
      }
    });
  } else {
    resize5DView();
  }

  rebuild5DFieldAndTroops();
  start5DLoop();
}

function resize5DView() {
  if (!threeRenderer) return;
  const container = document.getElementById('canvas-5d-container');
  const totalH = fieldH + DANTON_AREA_H;
  container.style.width = fieldW + 'px';
  container.style.height = totalH + 'px';
  threeCamera.aspect = fieldW / totalH;
  updateCamera5DPosition();
  threeCamera.updateProjectionMatrix();
  threeRenderer.setSize(fieldW, totalH);
}

function create5DHumanFigure(member) {
  const group = new THREE.Group();
  const uni = normalizeMemberUniform(member);
  const faceTex = createAIHumanFaceTexture();

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe2a77b, roughness: 0.65 });
  const topMat = new THREE.MeshStandardMaterial({ color: uni.top, roughness: 0.55 });
  const bottomMat = new THREE.MeshStandardMaterial({ color: uni.bottom, roughness: 0.6 });
  const bootMat = new THREE.MeshStandardMaterial({ color: uni.boots, roughness: 0.25 });
  const whiteAttrMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25 });

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.32, 16),
    new THREE.MeshBasicMaterial({ color: 0x1e293b, transparent: true, opacity: 0.34 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  group.add(shadow);

  const selRing = new THREE.Mesh(
    new THREE.RingGeometry(0.28, 0.37, 20),
    new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
  );
  selRing.rotation.x = -Math.PI / 2;
  selRing.position.y = 0.022;
  selRing.visible = selectedMemberIds.includes(member.id);
  group.add(selRing);

  const nameText = member.note ? `${member.label} : ${member.note}` : member.label;
  const nameSprite = create5DNameplateSprite(nameText);
  nameSprite.visible = selectedMemberIds.length === 1 && selectedMemberIds[0] === member.id;
  group.add(nameSprite);

  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.165, 0.14, 12), bottomMat);
  pelvis.scale.set(1.12, 1, 0.72);
  pelvis.position.y = 0.87;
  group.add(pelvis);

  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = 0.93;
  group.add(torsoGroup);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.155, 0.38, 14), topMat);
  chest.scale.set(1.15, 1, 0.68);
  chest.position.y = 0.26;
  torsoGroup.add(chest);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.168, 0.056, 12), whiteAttrMat);
  belt.scale.set(1.12, 1, 0.72);
  belt.position.y = 0.03;
  torsoGroup.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.054, 0.02), goldMat);
  buckle.position.set(0, 0.03, 0.125);
  torsoGroup.add(buckle);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.068, 0.09, 10), skinMat);
  neck.position.y = 0.52;
  torsoGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.y = 0.67;
  torsoGroup.add(headGroup);

  const headMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.124, 16, 14),
    new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.6 })
  );
  headMesh.scale.set(0.91, 1.08, 0.98);
  headMesh.rotation.y = -Math.PI / 2;
  headGroup.add(headMesh);

  const capCrown = new THREE.Mesh(
    new THREE.CylinderGeometry(0.158, 0.124, 0.082, 14),
    new THREE.MeshStandardMaterial({ color: uni.cap, roughness: 0.45 })
  );
  capCrown.position.y = 0.108;
  headGroup.add(capCrown);

  const visor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.135, 0.146, 0.014, 12, 1, false, -Math.PI * 0.35, Math.PI * 0.7),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 })
  );
  visor.position.set(0, 0.055, 0.03);
  visor.rotation.x = 0.22;
  headGroup.add(visor);

  function buildArm(side) {
    const sh = new THREE.Group();
    sh.position.set(side * 0.225, 0.41, 0);
    const up = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.042, 0.24, 8), topMat);
    up.position.y = -0.12;
    sh.add(up);

    const el = new THREE.Group();
    el.position.set(0, -0.24, 0);
    sh.add(el);
    const fo = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.23, 8), topMat);
    fo.position.y = -0.115;
    el.add(fo);
    const hd = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.085, 0.066), whiteAttrMat);
    hd.position.y = -0.25;
    el.add(hd);
    return { shoulder: sh, elbow: el };
  }

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);
  torsoGroup.add(leftArm.shoulder, rightArm.shoulder);

  function buildLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.095, 0.85, 0);
    const th = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.064, 0.40, 10), bottomMat);
    th.position.y = -0.20;
    hip.add(th);

    const knee = new THREE.Group();
    knee.position.set(0, -0.40, 0);
    hip.add(knee);
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.05, 0.36, 10), bottomMat);
    sh.position.y = -0.18;
    knee.add(sh);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.095, 0.23), bootMat);
    shoe.position.set(0, -0.395, 0.045);
    knee.add(shoe);
    return { hip, knee };
  }

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  group.add(leftLeg.hip, rightLeg.hip);

  group.userData = {
    selRing,
    nameSprite,
    torso: torsoGroup,
    head: headGroup,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    targetPos: new THREE.Vector3(),
    memberId: member.id
  };
  return group;
}

function update5DSelectionHighlight() {
  const sceneData = scenes[currentSceneIdx];
  const showSingleSprite = selectedMemberIds.length === 1;

  Object.entries(threeMembers).forEach(([id, fig]) => {
    const isSel = selectedMemberIds.includes(id);
    if (fig.userData.selRing) fig.userData.selRing.visible = isSel;

    if (fig.userData.nameSprite) {
      fig.remove(fig.userData.nameSprite);
      if (isSel && showSingleSprite && sceneData) {
        const m = sceneData.members.find(item => item.id === id);
        if (m) {
          const textStr = m.note ? `${m.label} : ${m.note}` : m.label;
          const newSprite = create5DNameplateSprite(textStr);
          fig.add(newSprite);
          fig.userData.nameSprite = newSprite;
        }
      }
    }
  });
}

function createRealisticFlagpole5D() {
  const flagGroup = new THREE.Group();
  const zPos = (fieldMetersW / 2) + 0.85;

  const step1 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 1.8), new THREE.MeshLambertMaterial({ color: 0xe2e8f0 }));
  step1.position.set(0, 0.08, zPos);
  flagGroup.add(step1);

  const poleHeight = 7.5;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.075, poleHeight, 10), new THREE.MeshPhongMaterial({ color: 0xf1f5f9 }));
  pole.position.set(0, 0.16 + poleHeight / 2, zPos);
  flagGroup.add(pole);

  const flagW = 2.1;
  const flagH = 1.4;
  const flagCanvas = document.createElement('canvas');
  flagCanvas.width = 64;
  flagCanvas.height = 32;
  const fCtx = flagCanvas.getContext('2d');
  fCtx.fillStyle = '#dc2626';
  fCtx.fillRect(0, 0, 64, 16);
  fCtx.fillStyle = '#ffffff';
  fCtx.fillRect(0, 16, 64, 16);

  const flagMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(flagW, flagH, 8, 4),
    new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(flagCanvas), side: THREE.DoubleSide })
  );
  flagMesh.position.set(flagW / 2 + 0.06, 0.16 + poleHeight - flagH / 2 - 0.15, zPos);
  flagGroup.add(flagMesh);

  threeFlagMesh = flagMesh;
  return flagGroup;
}

function map2DTo3D(x2d, y2d) {
  return {
    x: ((x2d / fieldW) - 0.5) * fieldMetersL,
    z: ((y2d / fieldH) - 0.5) * fieldMetersW
  };
}

function map3DTo2D(x3d, z3d) {
  return {
    x: Math.round(((x3d / fieldMetersL) + 0.5) * fieldW),
    y: Math.round(((z3d / fieldMetersW) + 0.5) * fieldH)
  };
}

function rebuild5DFieldAndTroops() {
  if (!threeScene) return;
  for (let i = threeScene.children.length - 1; i >= 0; i--) {
    if (!(threeScene.children[i] instanceof THREE.Light)) threeScene.remove(threeScene.children[i]);
  }
  threeMembers = {};
  threeFlagMesh = null;

  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(fieldMetersL + 18, fieldMetersW + 18),
    new THREE.MeshLambertMaterial({ color: 0x475569 })
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.02;
  threeScene.add(outerGround);

  const courtTex = createCourtSurfaceTexture();
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(fieldMetersL, fieldMetersW),
    new THREE.MeshLambertMaterial({ map: courtTex })
  );
  plane.rotation.x = -Math.PI / 2;
  threeScene.add(plane);

  const mainFieldBorder = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.PlaneGeometry(fieldMetersL, fieldMetersW)),
    new THREE.LineBasicMaterial({ color: 0xffffff })
  );
  mainFieldBorder.rotation.x = -Math.PI / 2;
  mainFieldBorder.position.y = 0.015;
  threeScene.add(mainFieldBorder);

  if (competitionMode === 'LKBB') {
    const dantonBorder = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.PlaneGeometry(1.8, 1.5)),
      new THREE.LineBasicMaterial({ color: 0xffffff })
    );
    dantonBorder.rotation.x = -Math.PI / 2;
    dantonBorder.position.set(0, 0.018, (fieldMetersW / 2) + 0.75);
    threeScene.add(dantonBorder);
  } else {
    threeScene.add(createRealisticFlagpole5D());
  }

  const sceneData = scenes[currentSceneIdx];
  if (!sceneData) return;

  sceneData.members.forEach((m, idx) => {
    ensureMemberDisplayFields(m, idx + 1);
    const fig = create5DHumanFigure(m);
    const pos = map2DTo3D(m.x, m.y);
    fig.position.set(pos.x, 0, pos.z);
    fig.rotation.y = m.facing !== undefined ? m.facing : 0;
    fig.userData.targetPos.set(pos.x, 0, pos.z);
    threeScene.add(fig);
    threeMembers[m.id] = fig;
  });
}

function sync5DPositions(animate = true) {
  const sceneData = scenes[currentSceneIdx];
  if (!sceneData) return;

  sceneData.members.forEach(m => {
    const fig = threeMembers[m.id];
    if (fig) {
      const pos = map2DTo3D(m.x, m.y);
      fig.userData.targetPos.set(pos.x, 0, pos.z);
      if (!animate) {
        fig.position.set(pos.x, 0, pos.z);
        fig.rotation.y = m.facing !== undefined ? m.facing : 0;
      }
    }
  });
}

function start5DLoop() {
  if (threeAnimId) return;
  const clock = new THREE.Clock();

  const animate = () => {
    threeAnimId = requestAnimationFrame(animate);
    const elapsed = clock.getElapsedTime();
    const bpm = (marchModeType === 'lari') ? 160 : (marchModeType === 'langkah_terbatas' ? 70 : 96);
    const speedFactor = (bpm / 60) * Math.PI;
    const t = elapsed * speedFactor;
    const sceneData = scenes[currentSceneIdx];

    if (threeFlagMesh) {
      const posAttr = threeFlagMesh.geometry.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        posAttr.setZ(i, Math.sin(vx * 3.5 - elapsed * 5.5) * 0.08 * ((vx + 1.05) / 2.1));
      }
      posAttr.needsUpdate = true;
    }

    Object.entries(threeMembers).forEach(([id, fig], idx) => {
      const target = fig.userData.targetPos;
      const dx = target.x - fig.position.x;
      const dz = target.z - fig.position.z;
      const dist = Math.hypot(dx, dz);

      fig.userData.head.rotation.set(0, 0, 0);
      fig.userData.torso.rotation.set(0, 0, 0);

      if (dist > 0.03) {
        const moveLerp = marchModeType === 'lari' ? 0.14 : (marchModeType === 'perlahan' ? 0.045 : 0.085);
        fig.position.x += dx * moveLerp;
        fig.position.z += dz * moveLerp;
        fig.position.y = Math.abs(Math.sin(t)) * (marchModeType === 'lari' ? 0.09 : (marchModeType === 'tegap' ? 0.07 : 0.03));
        fig.rotation.y = Math.atan2(dx, dz);

        const swingAmp = marchModeType === 'tegap' ? 0.85 : (marchModeType === 'lari' ? 0.95 : 0.68);
        const swing = Math.sin(t) * swingAmp;
        fig.userData.leftHip.rotation.set(swing, 0, 0);
        fig.userData.rightHip.rotation.set(-swing, 0, 0);
        fig.userData.leftKnee.rotation.set(Math.max(0, -swing * 0.6), 0, 0);
        fig.userData.rightKnee.rotation.set(Math.max(0, swing * 0.6), 0, 0);
        const s = Math.sin(t);

     if (marchModeType === 'langkah_terbatas') {
       // Langkah kiri/kanan/depan/belakang: kedua tangan diam di samping
       fig.userData.leftShoulder.rotation.set(0, 0, 0);
       fig.userData.rightShoulder.rotation.set(0, 0, 0);
       fig.userData.leftElbow.rotation.set(0, 0, 0);
       fig.userData.rightElbow.rotation.set(0, 0, 0);
     } else if (marchModeType === 'lari') {
       // Lari Maju (160 BPM): siku ditekuk, tangan mengayun bergantian depan perut
       fig.userData.leftShoulder.rotation.set(-s * 0.45, 0, -0.15);
       fig.userData.rightShoulder.rotation.set(s * 0.45, 0, 0.15);
       fig.userData.leftElbow.rotation.set(-1.55, 0, -0.35);
       fig.userData.rightElbow.rotation.set(-1.55, 0, 0.35);
     } else {
       // Langkah Tegap (90°/30°) & Langkah Biasa (45°/30°)
       const isTegap = marchModeType === 'tegap';
       const maxFront = isTegap ? (Math.PI / 2) : (Math.PI / 4);
       const maxBack  = Math.PI / 6;

       const leftArmAngle  = s >= 0 ? -s * maxFront : -s * maxBack;
       const rightArmAngle = s >= 0 ?  s * maxBack  :  s * maxFront;

       fig.userData.leftShoulder.rotation.set(leftArmAngle, 0, 0);
       fig.userData.rightShoulder.rotation.set(rightArmAngle, 0, 0);
       fig.userData.leftElbow.rotation.set(0, 0, 0);
       fig.userData.rightElbow.rotation.set(0, 0, 0);
     }
      } else {
        fig.position.x = target.x;
        fig.position.z = target.z;
        fig.position.y = Math.sin(elapsed * 2.2 + idx) * 0.005;

        const mData = sceneData ? sceneData.members.find(item => item.id === id) : null;
        fig.rotation.y = (mData && mData.facing !== undefined) ? mData.facing : 0;

        fig.userData.leftHip.rotation.set(0, 0, 0);
        fig.userData.rightHip.rotation.set(0, 0, 0);
        fig.userData.leftKnee.rotation.set(0, 0, 0);
        fig.userData.rightKnee.rotation.set(0, 0, 0);
        fig.userData.leftShoulder.rotation.set(0, 0, 0);
        fig.userData.rightShoulder.rotation.set(0, 0, 0);
        fig.userData.leftElbow.rotation.set(0, 0, 0);
        fig.userData.rightElbow.rotation.set(0, 0, 0);

        if (perpangPosture === 'hormat' || perpangPosture === 'hormat_kanan') {
          fig.userData.rightShoulder.rotation.set(-1.35, 0, -0.45);
          fig.userData.rightElbow.rotation.set(-1.95, 0, 0.35);
          if (perpangPosture === 'hormat_kanan') fig.userData.head.rotation.y = -0.65;
        } else if (perpangPosture === 'istirahat') {
          fig.userData.leftHip.rotation.set(0, 0, 0.16);
          fig.userData.rightHip.rotation.set(0, 0, -0.16);
          fig.userData.leftShoulder.rotation.set(0.35, 0, 0.15);
          fig.userData.rightShoulder.rotation.set(0.35, 0, -0.15);
          fig.userData.leftElbow.rotation.set(-0.75, 0, -0.45);
          fig.userData.rightElbow.rotation.set(-0.75, 0, 0.45);
        } else if (perpangPosture === 'lencang_kanan') {
          fig.userData.rightShoulder.rotation.set(0, 0, -1.52);
          fig.userData.head.rotation.y = -1.25;
        } else if (perpangPosture === 'lencang_kiri') {
          fig.userData.leftShoulder.rotation.set(0, 0, 1.52);
          fig.userData.head.rotation.y = 1.25;
        }
      }
    });

    threeRenderer.render(threeScene, threeCamera);
  };
  animate();
}

function stop5DLoop() {
  if (threeAnimId) {
    cancelAnimationFrame(threeAnimId);
    threeAnimId = null;
  }
}

// ============================================================================
// BAGIAN 9: AUDIO & PERINTAH SUARA
// ============================================================================
const audioInput = document.getElementById('audioInput');
const btnRecordVoice = document.getElementById('btnRecordVoice');

function attachAudioBlobOrFile(srcUrl, labelText) {
  if (audioElement) {
    audioElement.pause();
    URL.revokeObjectURL(audioElement.src);
  }
  audioElement = new Audio(srcUrl);
  audioElement.crossOrigin = "anonymous";
  document.getElementById('audioFileName').innerText = labelText;
  document.getElementById('audioBadge').classList.remove('hidden');
}

document.getElementById('btnAudio').addEventListener('click', () => audioInput.click());

audioInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  attachAudioBlobOrFile(URL.createObjectURL(file), "Audio: " + file.name);
  setStatus("File audio siap");
});

function stopContinuousMarching() {
  isMarchingContinuous = false;
  if (marchingInterval) {
    clearInterval(marchingInterval);
    marchingInterval = null;
  }
}

btnRecordVoice.addEventListener('click', async () => {
  if (!isRecordingVoice) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showPopup("Mikrofon Tidak Didukung", "Browser Anda tidak mendukung akses mikrofon langsung.");
      return;
    }
    try {
      const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceChunks = [];
      mediaRecorderVoice = new MediaRecorder(micStream);
      mediaRecorderVoice.ondataavailable = (e) => { if (e.data.size > 0) voiceChunks.push(e.data); };
      mediaRecorderVoice.onstop = () => {
        micStream.getTracks().forEach(track => track.stop());
        const voiceUrl = URL.createObjectURL(new Blob(voiceChunks, { type: 'audio/webm' }));
        attachAudioBlobOrFile(voiceUrl, "Rekaman Aba-aba Danton");
        setStatus("Aba-aba suara tersimpan");
      };
      mediaRecorderVoice.start();
      isRecordingVoice = true;
      btnRecordVoice.classList.add('recording');
      setStatus("Merekam suara...");
    } catch (err) {
      showPopup("Izin Mikrofon Ditolak", "Izinkan akses mikrofon di browser.");
    }
  } else {
    isRecordingVoice = false;
    if (mediaRecorderVoice && mediaRecorderVoice.state !== 'inactive') mediaRecorderVoice.stop();
    btnRecordVoice.classList.remove('recording');
  }
});

document.getElementById('btnRemoveAudio').addEventListener('click', () => {
  if (audioElement) { audioElement.pause(); audioElement = null; }
  audioInput.value = "";
  document.getElementById('audioBadge').classList.add('hidden');
  setStatus("Audio dihapus");
});

// ============================================================================
// BAGIAN 10: TIMELINE HITUNGAN (SWIPE & DRAG URUTAN), PLAY & EXPORT VIDEO
// ============================================================================
let draggedSceneIdx = null;

function renderTimelineUI() {
  const listEl = document.getElementById('sceneList');
  listEl.innerHTML = '';

  scenes.forEach((sc, idx) => {
    const card = document.createElement('div');
    card.className = `scene-card ${idx === currentSceneIdx ? 'active' : ''}`;
    card.innerText = sc.name;
    card.draggable = true;

    card.onclick = () => {
      if (!isPlaying) renderScene(idx);
    };
    card.ondblclick = () => {
      if (!isPlaying) renameActiveScene();
    };

    card.addEventListener('dragstart', () => {
      draggedSceneIdx = idx;
      card.classList.add('dragging');
    });
    card.addEventListener('dragend', () => {
      card.classList.remove('dragging');
      draggedSceneIdx = null;
    });
    card.addEventListener('dragover', (e) => {
      e.preventDefault();
    });
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      if (draggedSceneIdx === null || draggedSceneIdx === idx) return;
      saveHistoryState();
      const movedItem = scenes.splice(draggedSceneIdx, 1)[0];
      scenes.splice(idx, 0, movedItem);
      currentSceneIdx = idx;
      renderScene(currentSceneIdx, false);
      triggerAutoSave();
      setStatus(`Urutan dipindah: ${movedItem.name}`);
    });

    listEl.appendChild(card);

    if (idx === currentSceneIdx) {
      setTimeout(() => {
        card.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }, 20);
    }
  });
}

document.getElementById('btnPrevScene').addEventListener('click', () => {
  if (!isPlaying && currentSceneIdx > 0) {
    renderScene(currentSceneIdx - 1);
  }
});

document.getElementById('btnNextScene').addEventListener('click', () => {
  if (!isPlaying && currentSceneIdx < scenes.length - 1) {
    renderScene(currentSceneIdx + 1);
  }
});

let touchSwipeStartX = 0;
let touchSwipeStartY = 0;
const timelinePanelEl = document.querySelector('.timeline-panel');

timelinePanelEl.addEventListener('touchstart', (e) => {
  if (e.touches.length === 1) {
    touchSwipeStartX = e.touches[0].clientX;
    touchSwipeStartY = e.touches[0].clientY;
  }
}, { passive: true });

timelinePanelEl.addEventListener('touchend', (e) => {
  if (e.changedTouches.length === 1 && !isPlaying) {
    const dx = e.changedTouches[0].clientX - touchSwipeStartX;
    const dy = e.changedTouches[0].clientY - touchSwipeStartY;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0 && currentSceneIdx < scenes.length - 1) {
        renderScene(currentSceneIdx + 1);
      } else if (dx > 0 && currentSceneIdx > 0) {
        renderScene(currentSceneIdx - 1);
      }
    }
  }
}, { passive: true });

document.getElementById('btnAddScene').addEventListener('click', () => {
  saveHistoryState();
  const lastScene = scenes[scenes.length - 1];
  scenes.push({
    name: `Hitungan ${scenes.length + 1}`,
    note: "",
    members: JSON.parse(JSON.stringify(lastScene.members))
  });
  renderScene(scenes.length - 1);
  triggerAutoSave();
  setStatus(`+ Hitungan ${scenes.length}`);
});

async function renameActiveScene() {
  const activeScene = scenes[currentSceneIdx];
  if (!activeScene) return;

  const newName = await showPopup(
    "Ubah Nama Hitungan",
    "Masukkan nama hitungan atau gerakan (maks. 18 huruf):",
    { isPrompt: true, defaultValue: activeScene.name }
  );

  if (!newName) return;

  saveHistoryState();
  activeScene.name = newName;
  renderTimelineUI();
  triggerAutoSave();
  setStatus(`Hitungan: ${newName}`);
}

document.getElementById('btnRenameScene').addEventListener('click', () => {
  if (!isPlaying) renameActiveScene();
});

document.getElementById('btnDeleteScene').addEventListener('click', async () => {
  if (isPlaying) return;
  if (scenes.length <= 1) {
    showPopup("Tidak Dapat Dihapus", "Minimal harus tersisa 1 Hitungan di dalam timeline.");
    return;
  }

  const targetName = scenes[currentSceneIdx].name;
  const ok = await showPopup("Hapus Hitungan", `Hapus "${targetName}" dari timeline?`, { isConfirm: true });
  if (!ok) return;

  saveHistoryState();
  scenes.splice(currentSceneIdx, 1);
  modeStore[competitionMode].scenes = scenes;
  currentSceneIdx = Math.max(0, currentSceneIdx - 1);
  rebuildCanvas();
  if (is5DMode) rebuild5DFieldAndTroops();
  triggerAutoSave();
  setStatus(`${targetName} dihapus`);
});

document.getElementById('btnResetCurrentScene').addEventListener('click', async () => {
  if (isPlaying) return;
  const activeScene = scenes[currentSceneIdx];
  if (!activeScene) return;

  const ok = await showPopup(
    `Reset ${activeScene.name}`,
    `Kembalikan posisi pasukan pada "${activeScene.name}" saja ke formasi awal? Hitungan lain tidak akan berubah.`,
    { isConfirm: true }
  );
  if (!ok) return;

  saveHistoryState();
  const defaultMembers = createDefaultFormation(competitionMode);

  if (selectedMemberIds.length > 0) {
    // Jika ada titik yang sedang dipilih/diblok, reset titik tersebut saja di hitungan ini
    selectedMemberIds.forEach(id => {
      const target = activeScene.members.find(m => m.id === id);
      const defItem = defaultMembers.find(d => d.id === id);
      if (target && defItem) {
        target.x = defItem.x;
        target.y = defItem.y;
        target.facing = defItem.facing;
        target.customFacing = false;
      }
    });
    setStatus(`${selectedMemberIds.length} titik di ${activeScene.name} direset`);
  } else {
    // Reset seluruh posisi pasukan khusus pada hitungan yang sedang dibuka saja
    activeScene.members.forEach(m => {
      const defItem = defaultMembers.find(d => d.id === m.id);
      if (defItem) {
        m.x = defItem.x;
        m.y = defItem.y;
        m.facing = defItem.facing;
        m.customFacing = false;
      }
    });
    setStatus(`${activeScene.name} direset ke posisi awal`);
  }

  renderScene(currentSceneIdx, true);
  if (is5DMode) sync5DPositions(true);
  triggerAutoSave();
});

async function runFormationPlayback() {
  isPlaying = true;
  stopContinuousMarching();
  perpangPosture = 'siap';
  marchModeType = 'biasa';

  if (audioElement) {
    audioElement.currentTime = 0;
    audioElement.play().catch(() => {});
  }

  renderScene(0, false);
  await new Promise(r => setTimeout(r, 400));

  for (let i = 1; i < scenes.length; i++) {
    currentSceneIdx = i;
    renderTimelineUI();
    if (sceneNoteInputEl) sceneNoteInputEl.value = scenes[i].note || '';

    scenes[i].members.forEach(m => {
      if (memberNodes[m.id]) {
        memberNodes[m.id].to({ x: m.x, y: m.y, duration: 1.0, easing: Konva.Easings.EaseInOut });
      }
    });

    if (is5DMode) sync5DPositions(true);
    await new Promise(resolve => setTimeout(resolve, 1150));
  }

  if (audioElement) audioElement.pause();
  isPlaying = false;
}

document.getElementById('btnPlay').addEventListener('click', async () => {
  if (isPlaying) return;
  if (scenes.length < 2) {
    showPopup("Info Animasi", "Tambahkan minimal 2 Hitungan terlebih dahulu untuk memutar formasi.");
    return;
  }
  setStatus("Memutar...");
  await runFormationPlayback();
  setStatus("Selesai");
});

document.getElementById('btnExportVideo').addEventListener('click', async () => {
  if (isPlaying) return;
  if (!scenes || scenes.length < 2) {
    showPopup("Info Video", "Tambahkan minimal 2 Hitungan terlebih dahulu sebelum mengunduh video.");
    return;
  }

  // Simpan kecepatan playback awal lalu percepat sementara agar proses rekam & download cepat
  const speedSlider = document.getElementById('playbackSpeed') || document.getElementById('speedRange');
  const originalSpeed = speedSlider ? speedSlider.value : null;
  if (speedSlider) {
    speedSlider.value = Math.min(Number(speedSlider.max) || 3, (Number(originalSpeed) || 1) * 1.8);
    speedSlider.dispatchEvent(new Event('input'));
  }

  try {
    const videoW = 1280;
    const videoH = 720;
    const recordCanvas = document.createElement('canvas');
    recordCanvas.width = videoW;
    recordCanvas.height = videoH;
    const rCtx = recordCanvas.getContext('2d');
    rCtx.imageSmoothingEnabled = true;
    rCtx.imageSmoothingQuality = 'high';

    const srcW = stage.width();
    const srcH = stage.height();
    const scale = Math.min((videoW - 60) / srcW, (videoH - 60) / srcH);
    const drawW = Math.round(srcW * scale);
    const drawH = Math.round(srcH * scale);
    const offsetX = Math.round((videoW - drawW) / 2);
    const offsetY = Math.round((videoH - drawH) / 2);

    // Otomatis rekam tampilan 5D jika mode 5D aktif, atau tampilan 2D jika mode 2D aktif
    const paintFrame = () => {
      rCtx.fillStyle = '#0f172a';
      rCtx.fillRect(0, 0, videoW, videoH);

      if (typeof is5DMode !== 'undefined' && is5DMode && typeof threeRenderer !== 'undefined' && threeRenderer && threeRenderer.domElement) {
        if (typeof threeScene !== 'undefined' && typeof threeCamera !== 'undefined') {
          threeRenderer.render(threeScene, threeCamera);
        }
        const glCanvas = threeRenderer.domElement;
        if (glCanvas.width > 0 && glCanvas.height > 0) {
          const s5 = Math.min((videoW - 40) / glCanvas.width, (videoH - 40) / glCanvas.height);
          const w5 = Math.round(glCanvas.width * s5);
          const h5 = Math.round(glCanvas.height * s5);
          const x5 = Math.round((videoW - w5) / 2);
          const y5 = Math.round((videoH - h5) / 2);
          rCtx.drawImage(glCanvas, x5, y5, w5, h5);
        }
      } else {
        stage.getLayers().forEach(layer => {
          const nativeCanvas = layer.getCanvas()._canvas;
          if (nativeCanvas && nativeCanvas.width > 0 && nativeCanvas.height > 0) {
            rCtx.drawImage(nativeCanvas, offsetX, offsetY, drawW, drawH);
          }
        });
      }
    };

    // Siapkan Hitungan 1 dan lukis frame awal sebelum encoder mulai
    currentSceneIdx = 0;
    renderScene(0, true);
    paintFrame();

    let keepDrawing = true;
    function compositeLoop() {
      if (!keepDrawing) return;
      paintFrame();
      requestAnimationFrame(compositeLoop);
    }
    compositeLoop();

    const mimeCandidates = [
      'video/mp4;codecs=avc1.42E01E',
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm'
    ];
    const selectedMime = mimeCandidates.find(type => {
      try { return typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type); }
      catch (e) { return false; }
    }) || '';

    const stream = recordCanvas.captureStream(30);
    const videoTrack = stream.getVideoTracks()[0];

    let mediaRecorder;
    try {
      const opts = { videoBitsPerSecond: 6000000 };
      if (selectedMime) opts.mimeType = selectedMime;
      mediaRecorder = new MediaRecorder(stream, opts);
    } catch (e) {
      mediaRecorder = new MediaRecorder(stream);
    }

    const actualMime = mediaRecorder.mimeType || selectedMime || 'video/mp4';
    const chunks = [];

    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const stopAndDownload = () => new Promise((resolve) => {
      mediaRecorder.onstop = () => {
        keepDrawing = false;
        if (chunks.length === 0) {
          showPopup("Video Kosong", "Browser gagal menangkap frame kanvas. Coba gunakan Chrome versi terbaru.");
          setStatus("Video kosong, coba ulangi.");
          resolve();
          return;
        }
        const blob = new Blob(chunks, { type: actualMime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const rawName = (document.getElementById('formationName')?.value || 'Formasi_Paskibra').trim();
        const safeName = rawName.replace(/[^a-zA-Z0-9_-]/g, '_');
        const modeTag = (typeof is5DMode !== 'undefined' && is5DMode) ? '5D' : '2D';

        a.href = url;
        a.download = `${safeName}_${modeTag}_HD.mp4`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 5000);

        setStatus(`Video ${modeTag} HD (.mp4) selesai diunduh!`);
        resolve();
      };

      try {
        if (mediaRecorder.state === 'recording') mediaRecorder.requestData();
      } catch (e) {}

      setTimeout(() => {
        if (mediaRecorder.state !== 'inactive') {
          mediaRecorder.stop();
        } else {
          resolve();
        }
      }, 120);
    });

    const modeLabel = (typeof is5DMode !== 'undefined' && is5DMode) ? '5D' : '2D';
    setStatus(`Memproses & mengunduh video ${modeLabel} HD...`);
    mediaRecorder.start(100);
    if (videoTrack && typeof videoTrack.requestFrame === 'function') {
      videoTrack.requestFrame();
    }

    await new Promise(r => setTimeout(r, 150));
    await runFormationPlayback();
    await new Promise(r => setTimeout(r, 200));

    await stopAndDownload();
  } catch (err) {
    console.error('Export video gagal:', err);
    showPopup("Gagal Mengunduh Video", `Terjadi kendala: ${err.message || err}`);
    setStatus("Download video gagal");
  } finally {
    // Kembalikan kecepatan playback ke pengaturan semula
    if (speedSlider && originalSpeed !== null) {
      speedSlider.value = originalSpeed;
      speedSlider.dispatchEvent(new Event('input'));
    }
  }
});
// ============================================================================
// BAGIAN 11: SHARE LINK FORMASI TUNGGAL (RINGKAS & ANTI GAGAL DI ANDROID)
// ============================================================================
function setStatus(msg) {
  const el = document.getElementById('statusText');
  if (el) el.innerText = msg;
}

function encodeSharePayload(obj) {
  const jsonStr = JSON.stringify(obj);
  const bytes = new TextEncoder().encode(jsonStr);
  let binStr = '';
  for (let i = 0; i < bytes.length; i++) {
    binStr += String.fromCharCode(bytes[i]);
  }
  return btoa(binStr).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeSharePayload(encoded) {
  let b64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const binStr = atob(b64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

function buildSingleFormationShareData() {
  const nama = document.getElementById('formationName').value.trim() || `Formasi ${competitionMode}`;
  const defDantonUni = getDefaultUniform(true);
  const defTroopUni = getDefaultUniform(false);

  const compactScenes = scenes.map(sc => {
    const membersArr = sc.members.map(m => {
      const defUni = m.id === 'D' ? defDantonUni : defTroopUni;
      const isCustomUni = m.uniform && (
        m.uniform.cap !== defUni.cap ||
        m.uniform.top !== defUni.top ||
        m.uniform.bottom !== defUni.bottom ||
        m.uniform.boots !== defUni.boots
      );
      const isDefaultLabel = (m.id === 'D' && m.label === 'Danton') || (m.label === `Pasukan ${m.numLabel}`);

      const row = [
        m.id,
        m.numLabel || '',
        Math.round(m.x),
        Math.round(m.y),
        Number((m.facing || 0).toFixed(2)),
        isDefaultLabel ? '' : m.label,
        m.note || ''
      ];
      if (isCustomUni) row.push(m.uniform);
      return row;
    });

    return [sc.name, sc.note || '', membersArr];
  });

 return {
    v: 2,
    n: nama,
    m: competitionMode,
    l: fieldMetersL,
    w: fieldMetersW,
    fw: fieldW,
    fh: fieldH,
    c: fieldSurfaceColor,
    s: compactScenes
  };
}

function expandSharedScenes(rawScenes) {
  if (!Array.isArray(rawScenes)) return [];
  return rawScenes.map(sc => {
    if (!Array.isArray(sc)) return sc;
    const [scName, scNote, membersArr] = sc;
    const members = (membersArr || []).map((row, idx) => {
      const [id, numLabel, x, y, facing, customLabel, note, customUni] = row;
      const isDanton = id === 'D';
      const numStr = numLabel || (isDanton ? 'D' : String(idx + 1));
      const uni = customUni || getDefaultUniform(isDanton);
      return {
        id,
        numLabel: numStr,
        label: customLabel || (isDanton ? 'Danton' : `Pasukan ${numStr}`),
        note: note || '',
        color: isDanton ? '#ef4444' : uni.top,
        uniform: uni,
        x: Number(x) || 0,
        y: Number(y) || 0,
        facing: Number(facing) || 0,
        customFacing: true
      };
    });
    return { name: scName || 'Hitungan', note: scNote || '', members };
  });
}

function fallbackCopyTextToClipboard(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch (e) {}
  document.body.removeChild(ta);
  return copied;
}

document.getElementById('btnShareLink').addEventListener('click', async () => {
  const shareObj = buildSingleFormationShareData();
  const token = encodeSharePayload(shareObj);
  const baseUrl = window.location.origin + window.location.pathname;
  const shareUrl = `${baseUrl}?share=${token}`;

  if (navigator.share) {
    try {
      await navigator.share({
        title: `Formasi: ${shareObj.n}`,
        text: `Formasi "${shareObj.n}" (${shareObj.m}):`,
        url: shareUrl
      });
      setStatus("Link formasi dibagikan");
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  let copied = false;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(shareUrl);
      copied = true;
    } catch (e) {}
  }
  if (!copied) {
    copied = fallbackCopyTextToClipboard(shareUrl);
  }

  if (copied) {
    setStatus("Link tersalin");
    showPopup(
      "Link Formasi Tersalin",
      `Tautan khusus formasi "${shareObj.n}" sudah disalin ke clipboard. Tempel (Paste) dan kirim ke grup anggota.`
    );
    return;
  }

  await showPopup(
    "Salin Link Formasi",
    "Tekan & salin tautan di bawah ini untuk dikirim ke anggota:",
    { isPrompt: true, noMaxLength: true, defaultValue: shareUrl }
  );
});

let autoSaveTimer = null;

function buildCurrentProjectPayload() {
  modeStore[competitionMode] = { scenes, currentSceneIdx };
  return {
    version: 2,
    activeMode: competitionMode,
    fieldMetersL,
    fieldMetersW,
    baseFieldW: fieldW,
    baseFieldH: fieldH,
    fieldSurfaceColor,
    LKBB: modeStore.LKBB.scenes,
    RUKIBRA: modeStore.RUKIBRA.scenes
  };
}

function triggerAutoSave() {
  if (isSharedViewMode) return;

  const nama = document.getElementById('formationName').value.trim();
  const payloadData = buildCurrentProjectPayload();

  try {
    localStorage.setItem('paskibra_autosave_project', JSON.stringify({
      nama,
      dataJson: payloadData,
      updatedAt: Date.now()
    }));
  } catch (e) {}

  if (!nama || !APPS_SCRIPT_URL || APPS_SCRIPT_URL.includes("TEMPEL_URL")) return;

  clearTimeout(autoSaveTimer);
  setStatus("Menyimpan otomatis...");
  autoSaveTimer = setTimeout(async () => {
    try {
      const response = await fetch(APPS_SCRIPT_URL, {
        method: "POST",
        body: JSON.stringify({ action: "save", nama, dataJson: payloadData })
      });
      const result = await response.json();
      if (result.status === "success") {
        setStatus("Tersimpan otomatis");
        loadSavedFormations(true);
      }
    } catch (err) {
      setStatus("Tersimpan lokal");
    }
  }, 1200);
}

document.getElementById('btnSave').addEventListener('click', async () => {
  const nama = document.getElementById('formationName').value.trim();
  if (!nama) {
    showPopup("Nama Kosong", "Isi nama formasi terlebih dahulu sebelum menyimpan.");
    return;
  }

  const payloadData = buildCurrentProjectPayload();
  setStatus("Menyimpan...");
  try {
    const response = await fetch(APPS_SCRIPT_URL, {
      method: "POST",
      body: JSON.stringify({ action: "save", nama, dataJson: payloadData })
    });
    const result = await response.json();
    if (result.status === "success") {
      isSharedViewMode = false;
      localStorage.setItem('paskibra_autosave_project', JSON.stringify({ nama, dataJson: payloadData, updatedAt: Date.now() }));
      setStatus("Tersimpan");
      showPopup("Berhasil", result.message);
      loadSavedFormations(true);
    } else {
      showPopup("Gagal", result.message);
    }
  } catch (err) {
    setStatus("Gagal");
    showPopup("Koneksi Gagal", "Tidak dapat terhubung ke Google Sheets.");
  }
});

async function loadSavedFormations(keepSelection = false) {
  if (isSharedViewMode) return;
  if (!APPS_SCRIPT_URL || APPS_SCRIPT_URL.includes("TEMPEL_URL")) return;
  const currentName = document.getElementById('formationName').value.trim();
  try {
    const res = await fetch(APPS_SCRIPT_URL);
    const json = await res.json();
    if (json.status === "success") {
      savedFormations = json.data;
      const select = document.getElementById('savedList');
      select.innerHTML = '<option value="">-- Muat --</option>';
      savedFormations.forEach((item, index) => {
        const opt = document.createElement('option');
        opt.value = index;
        opt.innerText = `${item.nama} (${item.tanggal})`;
        if (keepSelection && item.nama === currentName) opt.selected = true;
        select.appendChild(opt);
      });
    }
  } catch (e) {}
}

function applyLoadedProjectData(nama, dataJson) {
  if (nama) document.getElementById('formationName').value = nama;

  if (dataJson && dataJson.fieldMetersL && dataJson.fieldMetersW) {
    fieldMetersL = dataJson.fieldMetersL;
    fieldMetersW = dataJson.fieldMetersW;
    document.getElementById('fieldLength').value = fieldMetersL;
    document.getElementById('fieldWidth').value = fieldMetersW;
    calculateCanvasDimensions();
  }

  const srcW = (dataJson && dataJson.baseFieldW) ? dataJson.baseFieldW : fieldW;
  const srcH = (dataJson && dataJson.baseFieldH) ? dataJson.baseFieldH : fieldH;
  const scaleX = fieldW / srcW;
  const scaleY = fieldH / srcH;

  const normalizeLoadedScenes = (list) => {
    if (!Array.isArray(list)) return [];
    if (Math.abs(scaleX - 1) < 0.005 && Math.abs(scaleY - 1) < 0.005) return list;
    return list.map(sc => ({
      ...sc,
      members: (sc.members || []).map(m => ({
        ...m,
        x: Math.round(m.x * scaleX),
        y: Math.round(m.y * scaleY)
      }))
    }));
  };

  if (Array.isArray(dataJson)) {
    modeStore.LKBB = { scenes: normalizeLoadedScenes(dataJson), currentSceneIdx: 0 };
    modeStore.RUKIBRA = { scenes: [], currentSceneIdx: 0 };
    competitionMode = 'LKBB';
  } else if (dataJson && dataJson.version === 2) {
    modeStore.LKBB = { scenes: normalizeLoadedScenes(dataJson.LKBB || []), currentSceneIdx: 0 };
    modeStore.RUKIBRA = { scenes: normalizeLoadedScenes(dataJson.RUKIBRA || []), currentSceneIdx: 0 };
    competitionMode = dataJson.activeMode || 'LKBB';
    if (dataJson.fieldSurfaceColor) {
      fieldSurfaceColor = dataJson.fieldSurfaceColor;
      threeCourtTexture = null;
    }
  }

  document.getElementById('btnModeLKBB').classList.toggle('active', competitionMode === 'LKBB');
  document.getElementById('btnModeRukibra').classList.toggle('active', competitionMode === 'RUKIBRA');
  scenes = modeStore[competitionMode].scenes;
  currentSceneIdx = 0;

  setSelectedMembers([]);
  updateFieldLabel();
  drawFieldGrid();
  rebuildCanvas();
  if (is5DMode) rebuild5DFieldAndTroops();
}

document.getElementById('savedList').addEventListener('change', (e) => {
  const idx = e.target.value;
  if (idx === "") return;
  saveHistoryState();
  const selected = savedFormations[idx];
  applyLoadedProjectData(selected.nama, selected.dataJson);
  triggerAutoSave();
  setStatus(`Dimuat: ${selected.nama}`);
});

document.getElementById('btnDeleteProject').addEventListener('click', async () => {
  const select = document.getElementById('savedList');
  const idx = select.value;
  if (idx === "") {
    showPopup("Pilih Project", "Pilih formasi yang ingin dihapus dari daftar Muat terlebih dahulu.");
    return;
  }

  const targetProject = savedFormations[idx];
  const ok = await showPopup("Hapus Project", `Hapus permanen formasi "${targetProject.nama}" dari cloud?`, { isConfirm: true });
  if (!ok) return;

  setStatus("Menghapus...");
  try {
    const response = await fetch(APPS_SCRIPT_URL, {
      method: "POST",
      body: JSON.stringify({ action: "delete", nama: targetProject.nama })
    });
    const result = await response.json();
    if (result.status === "success") {
      document.getElementById('formationName').value = "";
      localStorage.removeItem('paskibra_autosave_project');
      setStatus("Project dihapus");
      showPopup("Terhapus", result.message);
      loadSavedFormations();
    } else {
      showPopup("Gagal", result.message);
    }
  } catch (err) {
    setStatus("Gagal");
    showPopup("Koneksi Gagal", "Tidak dapat terhubung ke Google Sheets.");
  }
});

window.addEventListener('DOMContentLoaded', () => {
  calculateCanvasDimensions();

  const urlParams = new URLSearchParams(window.location.search);
  const shareToken = urlParams.get('share');
  if (shareToken) {
    try {
      const shared = decodeSharePayload(shareToken);
      const parsedScenes = expandSharedScenes(shared && shared.s);
      if (shared && parsedScenes.length > 0) {
        isSharedViewMode = true;
        competitionMode = shared.m || 'LKBB';
        if (shared.l) {
          fieldMetersL = shared.l;
          document.getElementById('fieldLength').value = shared.l;
        }
        if (shared.w) {
          fieldMetersW = shared.w;
          document.getElementById('fieldWidth').value = shared.w;
        }
        if (shared.c) {
          fieldSurfaceColor = shared.c;
          threeCourtTexture = null;
        }

        document.getElementById('savedList').classList.add('hidden');
        document.getElementById('btnDeleteProject').classList.add('hidden');

        calculateCanvasDimensions();
        if (shared.fw && shared.fh && (shared.fw !== fieldW || shared.fh !== fieldH)) {
          const sx = fieldW / shared.fw;
          const sy = fieldH / shared.fh;
          parsedScenes.forEach(sc => {
            sc.members.forEach(m => {
              m.x = Math.round(m.x * sx);
              m.y = Math.round(m.y * sy);
            });
          });
        }
        document.getElementById('formationName').value = shared.n || 'Formasi Dibagikan';
        document.getElementById('btnModeLKBB').classList.toggle('active', competitionMode === 'LKBB');
        document.getElementById('btnModeRukibra').classList.toggle('active', competitionMode === 'RUKIBRA');

        modeStore[competitionMode] = { scenes: parsedScenes, currentSceneIdx: 0 };
        scenes = parsedScenes;
        currentSceneIdx = 0;

        setSelectedMembers([]);
        updateFieldLabel();
        drawFieldGrid();
        rebuildCanvas();
        setStatus(`Formasi kiriman: ${shared.n || 'Aktif'}`);
        return;
      }
    } catch (e) {}
  }

  let restored = false;
  try {
    const raw = localStorage.getItem('paskibra_autosave_project');
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && saved.dataJson) {
        applyLoadedProjectData(saved.nama || '', saved.dataJson);
        restored = true;
        setStatus(saved.nama ? `Melanjutkan: ${saved.nama}` : "Sesi terakhir dipulihkan");
      }
    }
  } catch (e) {}

  if (!restored) {
    modeStore.LKBB = {
      scenes: [{ name: "Hitungan 1", note: "", members: createDefaultFormation('LKBB') }],
      currentSceneIdx: 0
    };
    scenes = modeStore.LKBB.scenes;
    renderScene(0, false);
  }

  loadSavedFormations(true);
});
