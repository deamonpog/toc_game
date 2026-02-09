// ── Socket Connection ────────────────────────────────────────
const socket = io();

// ── DOM Elements ─────────────────────────────────────────────
const screens = {
  join: document.getElementById('screen-join'),
  lobby: document.getElementById('screen-lobby'),
  game: document.getElementById('screen-game'),
  end: document.getElementById('screen-end'),
};

let currentState = null;
let previousRound = 0;
let chartResource = null;
let chartExtraction = null;
let chartPlayers = null;

// ── Screen Navigation ────────────────────────────────────────
function showScreen(name) {
  Object.values(screens).forEach(s => s.classList.remove('active'));
  screens[name].classList.add('active');
}

// ── Tab Switching ────────────────────────────────────────────
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.tab;
    document.getElementById(`tab-${tab}`).classList.add('active');
  });
});

// ── Regen Mode Toggle (Create Form) ─────────────────────────
document.getElementById('cfg-regen-mode').addEventListener('change', (e) => {
  document.getElementById('regen-threshold-opts').style.display =
    e.target.value === 'threshold' ? 'block' : 'none';
  document.getElementById('regen-proportional-opts').style.display =
    e.target.value === 'proportional' ? 'block' : 'none';
});

// ── Join Room ────────────────────────────────────────────────
document.getElementById('btn-join').addEventListener('click', () => {
  const roomId = document.getElementById('join-room').value.trim();
  const name = document.getElementById('join-name').value.trim();
  if (!roomId) return showError('Enter a room code.');
  if (!name) return showError('Enter your name.');
  clearError();
  socket.emit('join_room', { roomId, name });
});

// Enter key support for join inputs
['join-room', 'join-name'].forEach(id => {
  document.getElementById(id).addEventListener('keydown', (e) => {
    if (e.key === 'Enter') document.getElementById('btn-join').click();
  });
});

// ── Create Room ──────────────────────────────────────────────
document.getElementById('btn-create').addEventListener('click', () => {
  const roomId = document.getElementById('create-room').value.trim();
  const name = document.getElementById('create-name').value.trim();
  if (!roomId) return showError('Enter a room code.');
  if (!name) return showError('Enter your name.');
  clearError();

  const config = {
    startingResource: parseInt(document.getElementById('cfg-resource').value) || 50,
    maxRounds: parseInt(document.getElementById('cfg-rounds').value) || 10,
    regenMode: document.getElementById('cfg-regen-mode').value,
    regenThresholdPercent: parseInt(document.getElementById('cfg-threshold').value) || 40,
    regenHigh: parseInt(document.getElementById('cfg-regen-high').value) || 10,
    regenLow: parseInt(document.getElementById('cfg-regen-low').value) || 2,
    regenPercent: parseInt(document.getElementById('cfg-regen-pct').value) || 10,
    hostIsPlayer: document.getElementById('cfg-host-plays').checked,
    hideResource: document.getElementById('cfg-hide-resource').checked,
  };

  socket.emit('create_room', { roomId, name, config });
});

// ── Start Game ───────────────────────────────────────────────
document.getElementById('btn-start').addEventListener('click', () => {
  socket.emit('start_game');
});

// ── Submit Choice ────────────────────────────────────────────
const choiceInput = document.getElementById('choice-input');
const choiceSlider = document.getElementById('choice-slider');

choiceInput.addEventListener('input', () => {
  let val = parseInt(choiceInput.value);
  if (!isNaN(val)) {
    val = Math.max(1, Math.min(10, val));
    choiceSlider.value = val;
  }
});

choiceSlider.addEventListener('input', () => {
  choiceInput.value = choiceSlider.value;
});

document.getElementById('btn-minus').addEventListener('click', () => {
  let val = parseInt(choiceInput.value) || 1;
  val = Math.max(1, val - 1);
  choiceInput.value = val;
  choiceSlider.value = val;
});

document.getElementById('btn-plus').addEventListener('click', () => {
  let val = parseInt(choiceInput.value) || 1;
  val = Math.min(10, val + 1);
  choiceInput.value = val;
  choiceSlider.value = val;
});

document.getElementById('btn-submit-choice').addEventListener('click', () => {
  const amount = parseInt(choiceInput.value);
  if (isNaN(amount) || amount < 1 || amount > 10) return;
  socket.emit('submit_choice', { amount });
});

// ── Host Controls ────────────────────────────────────────────
document.getElementById('btn-advance').addEventListener('click', () => {
  socket.emit('host_advance');
});

document.getElementById('toggle-auto-advance').addEventListener('change', () => {
  socket.emit('toggle_auto_advance');
});

document.getElementById('toggle-hide-resource').addEventListener('change', () => {
  socket.emit('toggle_hide_resource');
});

document.getElementById('btn-reset').addEventListener('click', () => {
  if (confirm('Reset the game? All progress will be lost.')) {
    socket.emit('reset_game');
  }
});

// ── Lobby Regen Config ───────────────────────────────────────
document.getElementById('lobby-regen-mode').addEventListener('change', (e) => {
  document.getElementById('lobby-regen-threshold-opts').style.display =
    e.target.value === 'threshold' ? 'block' : 'none';
  document.getElementById('lobby-regen-proportional-opts').style.display =
    e.target.value === 'proportional' ? 'block' : 'none';
});

document.getElementById('lobby-host-plays').addEventListener('change', () => {
  socket.emit('toggle_host_is_player');
});
document.getElementById('lobby-hide-resource').addEventListener('change', () => {
  socket.emit('toggle_hide_resource');
});

document.getElementById('btn-update-regen').addEventListener('click', () => {
  const config = {
    regenMode: document.getElementById('lobby-regen-mode').value,
    regenThresholdPercent: parseInt(document.getElementById('lobby-threshold').value) || 40,
    regenHigh: parseInt(document.getElementById('lobby-regen-high').value) || 10,
    regenLow: parseInt(document.getElementById('lobby-regen-low').value) || 2,
    regenPercent: parseInt(document.getElementById('lobby-regen-pct').value) || 10,
  };
  socket.emit('update_regen', config);
});

// ── End Screen ───────────────────────────────────────────────
document.getElementById('btn-download-json').addEventListener('click', () => {
  if (!currentState) return;
  const exportData = {
    roomId: currentState.roomId,
    exportedAt: new Date().toISOString(),
    settings: {
      startingResource: currentState.startingResource,
      maxRounds: currentState.maxRounds,
      regenMode: currentState.regenMode,
      regenThresholdPercent: currentState.regenThresholdPercent,
      regenHigh: currentState.regenHigh,
      regenLow: currentState.regenLow,
      regenPercent: currentState.regenPercent,
    },
    finalResource: currentState.resource,
    outcome: currentState.resource <= 0 ? 'collapsed' : 'survived',
    playerCount: currentState.playerCount,
    leaderboard: currentState.leaderboard,
    rounds: currentState.history,
  };
  const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `commons-game-${currentState.roomId}-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
});

document.getElementById('btn-play-again').addEventListener('click', () => {
  socket.emit('reset_game');
});
document.getElementById('btn-back-home').addEventListener('click', () => {
  socket.emit('leave_room');
  window.location.reload();
});

// ── State Handler ────────────────────────────────────────────
socket.on('state', (state) => {
  currentState = state;

  if (state.status === 'lobby') {
    previousRound = 0;
    renderLobby(state);
    showScreen('lobby');
  } else if (state.status === 'active') {
    // Detect round transition (round advanced or first round started)
    if (state.round > previousRound && state.history.length > 0) {
      const last = state.history[state.history.length - 1];
      showRoundOverlay(last, state);
    }
    previousRound = state.round;
    renderGame(state);
    showScreen('game');
  } else if (state.status === 'ended') {
    // Show final round overlay then end screen
    if (state.history.length > 0 && previousRound > 0) {
      const last = state.history[state.history.length - 1];
      showRoundOverlay(last, state, true);
    }
    previousRound = 0;
    renderEnd(state);
    showScreen('end');
  }
});

socket.on('error_msg', (data) => {
  showError(data.message);
});

// ── Render: Lobby ────────────────────────────────────────────
function renderLobby(state) {
  document.getElementById('lobby-room-id').textContent = state.roomId;
  document.getElementById('lobby-player-count').textContent = state.playerCount;
  document.getElementById('lobby-resource').textContent = state.startingResource;
  document.getElementById('lobby-rounds').textContent = state.maxRounds;

  // Regen info
  if (state.regenMode === 'threshold') {
    document.getElementById('lobby-regen-info').textContent =
      `≥${state.regenThresholdPercent}%: +${state.regenHigh} | <${state.regenThresholdPercent}%: +${state.regenLow}`;
  } else {
    document.getElementById('lobby-regen-info').textContent = `${state.regenPercent}% of current`;
  }

  // Player list
  const ul = document.getElementById('lobby-players');
  ul.innerHTML = '';
  state.players.forEach(p => {
    const li = document.createElement('li');
    const tags = [];
    if (p.isHost) tags.push('<span class="player-host-tag">Host</span>');
    if (p.isSpectator) tags.push('<span class="player-spectator-tag">Spectator</span>');
    li.innerHTML = `
      <span class="player-dot ${p.connected ? '' : 'disconnected'}"></span>
      <span>${escapeHtml(p.name)}</span>
      ${tags.join(' ')}
    `;
    ul.appendChild(li);
  });

  // Host controls visibility
  if (state.isHost) {
    document.getElementById('btn-start').style.display = 'block';
    document.getElementById('lobby-regen-config').style.display = 'block';
    document.getElementById('lobby-host-options').style.display = 'block';

    // Sync host options
    document.getElementById('lobby-host-plays').checked = state.hostIsPlayer;
    document.getElementById('lobby-hide-resource').checked = state.hideResource;

    // Sync regen form values
    document.getElementById('lobby-regen-mode').value = state.regenMode;
    document.getElementById('lobby-threshold').value = state.regenThresholdPercent;
    document.getElementById('lobby-regen-high').value = state.regenHigh;
    document.getElementById('lobby-regen-low').value = state.regenLow;
    document.getElementById('lobby-regen-pct').value = state.regenPercent;

    document.getElementById('lobby-regen-threshold-opts').style.display =
      state.regenMode === 'threshold' ? 'block' : 'none';
    document.getElementById('lobby-regen-proportional-opts').style.display =
      state.regenMode === 'proportional' ? 'block' : 'none';
  } else {
    document.getElementById('btn-start').style.display = 'none';
    document.getElementById('lobby-regen-config').style.display = 'none';
    document.getElementById('lobby-host-options').style.display = 'none';
  }
}

// ── Render: Game ─────────────────────────────────────────────
function renderGame(state) {
  document.getElementById('game-room-id').textContent = state.roomId;
  document.getElementById('game-round').textContent = state.round;
  document.getElementById('game-max-rounds').textContent = state.maxRounds;

  // Resource display — handle hidden resource
  const resourceSection = document.querySelector('.resource-section');
  const resourceHidden = state.resource === null;

  if (resourceHidden) {
    resourceSection.classList.add('resource-hidden');
    document.getElementById('resource-number').textContent = '???';
    document.getElementById('resource-bar').style.width = '50%';
    document.getElementById('resource-bar').className = 'resource-bar';
    document.getElementById('regen-info').textContent = 'Resource amount is hidden';
  } else {
    resourceSection.classList.remove('resource-hidden');
    document.getElementById('resource-number').textContent = state.resource;

    // Resource bar
    const pct = (state.resource / state.startingResource) * 100;
    const bar = document.getElementById('resource-bar');
    bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
    bar.className = 'resource-bar';
    if (pct < 25) bar.classList.add('danger');
    else if (pct < 50) bar.classList.add('warning');

    // Threshold marker
    const marker = document.getElementById('resource-threshold-marker');
    if (state.regenMode === 'threshold') {
      marker.style.display = 'block';
      marker.style.left = state.regenThresholdPercent + '%';
    } else {
      marker.style.display = 'none';
    }

    // Regen info text
    const regenInfo = document.getElementById('regen-info');
    if (state.regenMode === 'threshold') {
      const threshVal = Math.round(state.startingResource * state.regenThresholdPercent / 100);
      if (state.resource >= threshVal) {
        regenInfo.textContent = `Regeneration: +${state.regenHigh} (resource ≥ ${threshVal})`;
      } else {
        regenInfo.textContent = `Regeneration: +${state.regenLow} (resource < ${threshVal})`;
      }
    } else {
      const regenAmount = Math.round(state.resource * state.regenPercent / 100 * 100) / 100;
      regenInfo.textContent = `Regeneration: +${regenAmount} (${state.regenPercent}% of current)`;
    }
  }

  // Submission status
  document.getElementById('submitted-count').textContent = state.submittedCount;
  document.getElementById('total-players').textContent = state.playerCount;

  // Check if current player is spectator host
  const me = state.players.find(p => p.id === socket.id);
  const isSpectator = me && me.isSpectator;
  const hasSubmitted = me && me.hasSubmitted;

  // Show spectator view, choice section, or waiting section
  const choiceSection = document.getElementById('choice-section');
  const waitingSection = document.getElementById('waiting-section');
  let spectatorSection = document.getElementById('spectator-section');

  if (isSpectator) {
    choiceSection.style.display = 'none';
    waitingSection.style.display = 'none';
    if (!spectatorSection) {
      spectatorSection = document.createElement('div');
      spectatorSection.id = 'spectator-section';
      spectatorSection.className = 'spectator-section';
      spectatorSection.innerHTML = `
        <div class="spectator-icon">👁</div>
        <p>You are observing as a spectator.</p>
        <p style="color:var(--text-muted);font-size:12px;margin-top:4px;">Players are making their choices...</p>
      `;
      choiceSection.parentNode.insertBefore(spectatorSection, choiceSection);
    }
    spectatorSection.style.display = 'block';
  } else {
    if (spectatorSection) spectatorSection.style.display = 'none';
    choiceSection.style.display = hasSubmitted ? 'none' : 'block';
    waitingSection.style.display = hasSubmitted ? 'block' : 'none';
  }

  // Round summary (show last round's results)
  const summaryEl = document.getElementById('round-summary');
  if (state.history.length > 0) {
    const last = state.history[state.history.length - 1];
    summaryEl.style.display = 'block';
    document.getElementById('summary-extracted').textContent = last.totalExtracted;
    document.getElementById('summary-regen').textContent = '+' + last.regen;
    const netChange = -last.totalExtracted + last.regen;
    const netEl = document.getElementById('summary-net');
    netEl.textContent = (netChange >= 0 ? '+' : '') + netChange;
    netEl.style.color = netChange >= 0 ? 'var(--success)' : 'var(--danger)';

    // Choice distribution
    const distEl = document.getElementById('summary-distribution');
    const entries = Object.entries(last.choiceDistribution).sort((a, b) => a[0] - b[0]);
    distEl.innerHTML = entries.map(([val, count]) =>
      `<span style="margin-right:12px;">${val} units: <strong>${count}</strong> player${count > 1 ? 's' : ''}</span>`
    ).join('');
  } else {
    summaryEl.style.display = 'none';
  }

  // Host controls
  const hostControls = document.getElementById('host-controls');
  if (state.isHost) {
    hostControls.style.display = 'block';
    document.getElementById('toggle-auto-advance').checked = state.autoAdvance;
    document.getElementById('toggle-hide-resource').checked = state.hideResource;
  } else {
    hostControls.style.display = 'none';
  }
}

// ── Render: End Screen ───────────────────────────────────────
function renderEnd(state) {
  // Outcome message
  const outcomeEl = document.getElementById('end-outcome');
  const collapsed = state.resource <= 0;
  outcomeEl.className = 'end-outcome ' + (collapsed ? 'collapsed' : 'survived');
  outcomeEl.innerHTML = collapsed
    ? `<h2>The Commons Collapsed!</h2><p>The shared resource was depleted after ${state.history.length} rounds.</p>`
    : `<h2>The Commons Survived!</h2><p>After ${state.history.length} rounds, ${state.resource} units remain.</p>`;

  // Host button
  document.getElementById('btn-play-again').style.display = state.isHost ? 'block' : 'none';

  // ── Charts ──
  destroyCharts();

  const rounds = state.history.map(h => `R${h.round}`);
  const resourceData = [state.startingResource, ...state.history.map(h => h.resourceAfter)];
  const resourceLabels = ['Start', ...rounds];

  // Chart 1: Resource over time
  const ctx1 = document.getElementById('chart-resource').getContext('2d');
  chartResource = new Chart(ctx1, {
    type: 'line',
    data: {
      labels: resourceLabels,
      datasets: [{
        label: 'Resource Level',
        data: resourceData,
        borderColor: '#4f8eff',
        backgroundColor: 'rgba(79, 142, 255, 0.1)',
        fill: true,
        tension: 0.3,
        pointBackgroundColor: '#4f8eff',
        pointRadius: 5,
        pointHoverRadius: 7,
        borderWidth: 3,
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { display: false },
      },
      scales: {
        y: {
          beginAtZero: true,
          grid: { color: 'rgba(255,255,255,0.06)' },
          ticks: { color: '#8b8fa3' },
        },
        x: {
          grid: { color: 'rgba(255,255,255,0.06)' },
          ticks: { color: '#8b8fa3' },
        },
      }
    }
  });

  // Chart 2: Extraction per round
  const ctx2 = document.getElementById('chart-extraction').getContext('2d');
  chartExtraction = new Chart(ctx2, {
    type: 'bar',
    data: {
      labels: rounds,
      datasets: [
        {
          label: 'Total Extracted',
          data: state.history.map(h => h.totalExtracted),
          backgroundColor: 'rgba(248, 113, 113, 0.6)',
          borderColor: '#f87171',
          borderWidth: 1,
          borderRadius: 4,
        },
        {
          label: 'Regenerated',
          data: state.history.map(h => h.regen),
          backgroundColor: 'rgba(52, 211, 153, 0.6)',
          borderColor: '#34d399',
          borderWidth: 1,
          borderRadius: 4,
        },
      ]
    },
    options: {
      responsive: true,
      plugins: {
        legend: {
          labels: { color: '#8b8fa3', usePointStyle: true, pointStyle: 'rect' },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          grid: { color: 'rgba(255,255,255,0.06)' },
          ticks: { color: '#8b8fa3' },
        },
        x: {
          grid: { color: 'rgba(255,255,255,0.06)' },
          ticks: { color: '#8b8fa3' },
        },
      }
    }
  });

  // Chart 3: Per-player extraction history (only shown at end with reveal)
  if (state.leaderboard && state.history.length > 0 && state.history[0].playerChoices) {
    const playerNames = state.leaderboard.map(p => p.name);
    const colors = generateColors(playerNames.length);

    const datasets = playerNames.map((name, i) => ({
      label: name,
      data: state.history.map(h => h.playerChoices[name] || 0),
      borderColor: colors[i],
      backgroundColor: colors[i] + '33',
      tension: 0.3,
      pointRadius: 4,
      pointHoverRadius: 6,
      borderWidth: 2,
    }));

    const ctx3 = document.getElementById('chart-players').getContext('2d');
    chartPlayers = new Chart(ctx3, {
      type: 'line',
      data: {
        labels: rounds,
        datasets,
      },
      options: {
        responsive: true,
        plugins: {
          legend: {
            labels: { color: '#8b8fa3', usePointStyle: true },
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            max: 10,
            grid: { color: 'rgba(255,255,255,0.06)' },
            ticks: { color: '#8b8fa3', stepSize: 1 },
            title: { display: true, text: 'Units Extracted', color: '#8b8fa3' },
          },
          x: {
            grid: { color: 'rgba(255,255,255,0.06)' },
            ticks: { color: '#8b8fa3' },
          },
        }
      }
    });
  }

  // ── Leaderboard ──
  const lbEl = document.getElementById('leaderboard');
  lbEl.innerHTML = '';
  if (state.leaderboard) {
    state.leaderboard.forEach((p, i) => {
      const row = document.createElement('div');
      row.className = 'lb-row';
      row.innerHTML = `
        <span class="lb-rank">${i + 1}</span>
        <span class="lb-name">${escapeHtml(p.name)}</span>
        <span class="lb-rounds">[${p.rounds.join(', ')}]</span>
        <span class="lb-total">${p.total}</span>
      `;
      lbEl.appendChild(row);
    });
  }

  // ── Round Details ──
  const detailsEl = document.getElementById('round-details');
  detailsEl.innerHTML = '';
  state.history.forEach((h, idx) => {
    const card = document.createElement('div');
    card.className = 'round-detail-card';

    const choicesHtml = h.playerChoices
      ? Object.entries(h.playerChoices)
          .sort((a, b) => b[1] - a[1])
          .map(([name, amount]) =>
            `<div class="choice-row"><span class="choice-name">${escapeHtml(name)}</span><span class="choice-amount">${amount}</span></div>`
          ).join('')
      : '';

    card.innerHTML = `
      <div class="round-detail-header" onclick="toggleRoundDetail(${idx})">
        <h4>Round ${h.round}</h4>
        <div class="round-detail-stats">
          <span>Resource: ${h.resourceBefore} → ${h.resourceAfter}</span>
          <span>Extracted: ${h.totalExtracted}</span>
          <span>Regen: +${h.regen}</span>
        </div>
        <span class="toggle-arrow" id="arrow-${idx}">▼</span>
      </div>
      <div class="round-detail-choices" id="detail-${idx}">
        ${choicesHtml}
      </div>
    `;
    detailsEl.appendChild(card);
  });
}

// ── Toggle round detail ──
window.toggleRoundDetail = function(idx) {
  const el = document.getElementById(`detail-${idx}`);
  const arrow = document.getElementById(`arrow-${idx}`);
  el.classList.toggle('open');
  arrow.classList.toggle('open');
};

// ── Round Transition Overlay ─────────────────────────────────
function showRoundOverlay(lastRound, state, isFinal = false) {
  const overlay = document.getElementById('round-overlay');
  const iconEl = document.getElementById('overlay-icon');
  const titleEl = document.getElementById('overlay-title');
  const subtitleEl = document.getElementById('overlay-subtitle');

  const netChange = -lastRound.totalExtracted + lastRound.regen;
  const collapsed = state.resource <= 0 || (state.resource === null && isFinal);

  if (collapsed && isFinal) {
    iconEl.className = 'overlay-icon danger';
    iconEl.textContent = '💀';
    titleEl.textContent = 'The Commons Collapsed!';
    titleEl.style.color = 'var(--danger)';
    subtitleEl.textContent = `${lastRound.totalExtracted} extracted, only +${lastRound.regen} regenerated`;
  } else if (isFinal) {
    iconEl.className = 'overlay-icon regen';
    iconEl.textContent = '🎉';
    titleEl.textContent = 'Game Over — The Commons Survived!';
    titleEl.style.color = 'var(--success)';
    subtitleEl.textContent = `${state.resource !== null ? state.resource + ' units remain' : 'Final results below'}`;
  } else if (netChange < 0) {
    iconEl.className = 'overlay-icon warning';
    iconEl.textContent = '📉';
    titleEl.textContent = `Round ${lastRound.round} Complete`;
    titleEl.style.color = 'var(--warning)';
    subtitleEl.textContent = `${lastRound.totalExtracted} extracted, +${lastRound.regen} regenerated (net ${netChange})`;
  } else {
    iconEl.className = 'overlay-icon regen';
    iconEl.textContent = '📈';
    titleEl.textContent = `Round ${lastRound.round} Complete`;
    titleEl.style.color = 'var(--success)';
    subtitleEl.textContent = `${lastRound.totalExtracted} extracted, +${lastRound.regen} regenerated (net +${netChange})`;
  }

  overlay.classList.add('visible');

  // Auto-dismiss after 2.5 seconds (longer for final)
  setTimeout(() => {
    overlay.classList.remove('visible');
  }, isFinal ? 3500 : 2500);
}

// ── Helpers ──────────────────────────────────────────────────
function showError(msg) {
  document.getElementById('join-error').textContent = msg;
}
function clearError() {
  document.getElementById('join-error').textContent = '';
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function destroyCharts() {
  if (chartResource) { chartResource.destroy(); chartResource = null; }
  if (chartExtraction) { chartExtraction.destroy(); chartExtraction = null; }
  if (chartPlayers) { chartPlayers.destroy(); chartPlayers = null; }
}

function generateColors(count) {
  const palette = [
    '#4f8eff', '#f87171', '#34d399', '#fbbf24', '#a78bfa',
    '#fb923c', '#38bdf8', '#f472b6', '#4ade80', '#e879f9',
    '#facc15', '#22d3ee', '#c084fc', '#fb7185', '#2dd4bf',
    '#818cf8', '#fdba74', '#86efac', '#f0abfc', '#67e8f9',
  ];
  return Array.from({ length: count }, (_, i) => palette[i % palette.length]);
}
