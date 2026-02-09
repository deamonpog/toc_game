const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(express.static(path.join(__dirname, 'public')));

// ── Game Rooms ──────────────────────────────────────────────
const rooms = new Map();

function createRoom(roomId, hostId, config = {}) {
  return {
    id: roomId,
    hostId,
    status: 'lobby',          // lobby | active | ended
    round: 0,
    maxRounds: config.maxRounds || 10,
    startingResource: config.startingResource || 50,
    resource: config.startingResource || 50,
    minExtract: 1,
    maxExtract: 10,
    autoAdvance: false,
    hostIsPlayer: config.hostIsPlayer !== false, // default true, host plays
    hideResource: config.hideResource || false,  // hide resource amount from players

    // Regeneration config
    regenMode: config.regenMode || 'threshold',  // 'threshold' | 'proportional'
    // Threshold mode settings
    regenThresholdPercent: config.regenThresholdPercent || 40,
    regenHigh: config.regenHigh || 10,
    regenLow: config.regenLow || 2,
    // Proportional mode settings
    regenPercent: config.regenPercent || 10,

    players: new Map(),       // socketId -> { name, connected }
    submissions: new Map(),   // socketId -> extraction amount (current round)
    history: [],              // array of round results
  };
}

function getRoomState(room, forSocketId = null) {
  const isHost = forSocketId === room.hostId;
  const players = [];
  for (const [sid, p] of room.players) {
    players.push({
      id: sid,
      name: p.name,
      isHost: sid === room.hostId,
      isSpectator: sid === room.hostId && !room.hostIsPlayer,
      connected: p.connected,
      hasSubmitted: room.submissions.has(sid),
    });
  }

  // Count active (non-spectator) players
  const activePlayers = Array.from(room.players.entries())
    .filter(([sid]) => room.hostIsPlayer || sid !== room.hostId);
  const activePlayerCount = activePlayers.length;
  const activeSubmittedCount = Array.from(room.submissions.keys())
    .filter(sid => room.hostIsPlayer || sid !== room.hostId).length;

  // Hide resource from non-host players if hideResource is on
  const showResource = isHost || !room.hideResource;

  const state = {
    roomId: room.id,
    status: room.status,
    round: room.round,
    maxRounds: room.maxRounds,
    resource: showResource ? Math.round(room.resource * 100) / 100 : null,
    startingResource: room.startingResource,
    hideResource: room.hideResource,
    hostIsPlayer: room.hostIsPlayer,
    playerCount: activePlayerCount,
    submittedCount: activeSubmittedCount,
    players,
    autoAdvance: room.autoAdvance,
    regenMode: room.regenMode,
    regenThresholdPercent: room.regenThresholdPercent,
    regenHigh: room.regenHigh,
    regenLow: room.regenLow,
    regenPercent: room.regenPercent,
    history: room.status === 'ended' ? room.history : room.history.map(h => ({
      round: h.round,
      totalExtracted: h.totalExtracted,
      resourceBefore: h.resourceBefore,
      resourceAfterExtraction: h.resourceAfterExtraction,
      regen: h.regen,
      resourceAfter: h.resourceAfter,
      choiceDistribution: h.choiceDistribution,
      // During active play, hide individual choices (anonymous)
      playerChoices: null,
    })),
    isHost,
  };

  // If game ended, include full player choices in history for reveal
  if (room.status === 'ended') {
    state.history = room.history.map(h => ({
      ...h,
      playerChoices: Object.fromEntries(
        Array.from(h.playerChoices).map(([sid, amount]) => {
          const player = room.players.get(sid);
          return [player ? player.name : 'Unknown', amount];
        })
      ),
    }));

    // Compute player totals for leaderboard (exclude spectator host)
    const totals = new Map();
    for (const [sid, p] of room.players) {
      if (!room.hostIsPlayer && sid === room.hostId) continue;
      totals.set(sid, { name: p.name, total: 0, rounds: [] });
    }
    for (const h of room.history) {
      for (const [sid, amount] of h.playerChoices) {
        if (totals.has(sid)) {
          totals.get(sid).total += amount;
          totals.get(sid).rounds.push(amount);
        }
      }
    }
    state.leaderboard = Array.from(totals.values())
      .sort((a, b) => b.total - a.total);
  }

  return state;
}

function computeRegen(room) {
  if (room.resource <= 0) return 0;

  if (room.regenMode === 'proportional') {
    return Math.round((room.resource * room.regenPercent / 100) * 100) / 100;
  }

  // Threshold mode
  const thresholdValue = room.startingResource * room.regenThresholdPercent / 100;
  if (room.resource >= thresholdValue) {
    return room.regenHigh;
  } else {
    return room.regenLow;
  }
}

function advanceRound(room) {
  if (room.status !== 'active') return;

  const resourceBefore = room.resource;

  // Calculate total extraction
  let totalExtracted = 0;
  const playerChoices = new Map(room.submissions);
  for (const amount of room.submissions.values()) {
    totalExtracted += amount;
  }

  // Players who didn't submit extract 0
  room.resource -= totalExtracted;
  const resourceAfterExtraction = room.resource;

  // Compute regeneration
  let regen = 0;
  if (room.resource > 0) {
    regen = computeRegen(room);
    room.resource += regen;
  }

  // Clamp resource
  if (room.resource < 0) room.resource = 0;

  const resourceAfter = Math.round(room.resource * 100) / 100;
  room.resource = resourceAfter;

  // Build choice distribution
  const choiceDistribution = {};
  for (const amount of room.submissions.values()) {
    choiceDistribution[amount] = (choiceDistribution[amount] || 0) + 1;
  }

  // Record history
  room.history.push({
    round: room.round,
    resourceBefore: Math.round(resourceBefore * 100) / 100,
    totalExtracted,
    resourceAfterExtraction: Math.round(resourceAfterExtraction * 100) / 100,
    regen: Math.round(regen * 100) / 100,
    resourceAfter,
    choiceDistribution,
    playerChoices,
    playerCount: room.hostIsPlayer ? room.players.size : room.players.size - 1,
  });

  // Clear submissions for next round
  room.submissions.clear();

  // Check end conditions
  if (room.resource <= 0) {
    room.status = 'ended';
    room.resource = 0;
  } else if (room.round >= room.maxRounds) {
    room.status = 'ended';
  } else {
    room.round++;
  }
}

function broadcastState(room) {
  for (const [sid, p] of room.players) {
    const socket = io.sockets.sockets.get(sid);
    if (socket) {
      socket.emit('state', getRoomState(room, sid));
    }
  }
}

// ── Socket.io Events ────────────────────────────────────────
io.on('connection', (socket) => {
  let currentRoom = null;

  socket.on('create_room', ({ roomId, name, config }) => {
    const id = roomId.trim().toUpperCase().replace(/[^A-Z0-9-_]/g, '');
    if (!id) {
      socket.emit('error_msg', { message: 'Invalid room code.' });
      return;
    }
    if (rooms.has(id)) {
      socket.emit('error_msg', { message: 'Room already exists. Try a different code.' });
      return;
    }

    const room = createRoom(id, socket.id, config);
    room.players.set(socket.id, { name: name.trim() || 'Host', connected: true });
    rooms.set(id, room);
    currentRoom = room;
    socket.join(id);
    broadcastState(room);
  });

  socket.on('join_room', ({ roomId, name }) => {
    const id = roomId.trim().toUpperCase().replace(/[^A-Z0-9-_]/g, '');
    const room = rooms.get(id);

    if (!room) {
      socket.emit('error_msg', { message: 'Room not found. Check the code and try again.' });
      return;
    }
    if (room.status === 'ended') {
      socket.emit('error_msg', { message: 'This game has already ended.' });
      return;
    }
    if (room.players.has(socket.id)) {
      socket.emit('error_msg', { message: 'You are already in this room.' });
      return;
    }

    const playerName = name.trim() || `Player${room.players.size + 1}`;
    room.players.set(socket.id, { name: playerName, connected: true });
    currentRoom = room;
    socket.join(id);
    broadcastState(room);
  });

  socket.on('start_game', () => {
    if (!currentRoom || socket.id !== currentRoom.hostId) return;
    if (currentRoom.status !== 'lobby') return;
    const activeCount = currentRoom.hostIsPlayer
      ? currentRoom.players.size
      : currentRoom.players.size - 1;
    if (activeCount < 2) {
      socket.emit('error_msg', { message: 'Need at least 2 players to start.' });
      return;
    }

    currentRoom.status = 'active';
    currentRoom.round = 1;
    broadcastState(currentRoom);
  });

  socket.on('submit_choice', ({ amount }) => {
    if (!currentRoom || currentRoom.status !== 'active') return;
    if (!currentRoom.players.has(socket.id)) return;
    if (currentRoom.submissions.has(socket.id)) return;
    // Spectator host cannot submit
    if (!currentRoom.hostIsPlayer && socket.id === currentRoom.hostId) return;

    const val = parseInt(amount);
    if (isNaN(val) || val < currentRoom.minExtract || val > currentRoom.maxExtract) {
      socket.emit('error_msg', { message: `Choose a number between ${currentRoom.minExtract} and ${currentRoom.maxExtract}.` });
      return;
    }

    // Don't allow extraction more than available resource
    if (val > currentRoom.resource) {
      socket.emit('error_msg', { message: `Only ${Math.floor(currentRoom.resource)} units available.` });
      return;
    }

    currentRoom.submissions.set(socket.id, val);
    broadcastState(currentRoom);

    // Auto-advance check
    if (currentRoom.autoAdvance) {
      const connectedActivePlayers = Array.from(currentRoom.players.entries())
        .filter(([sid, p]) => p.connected && (currentRoom.hostIsPlayer || sid !== currentRoom.hostId)).length;
      if (currentRoom.submissions.size >= connectedActivePlayers) {
        advanceRound(currentRoom);
        broadcastState(currentRoom);
      }
    }
  });

  socket.on('host_advance', () => {
    if (!currentRoom || socket.id !== currentRoom.hostId) return;
    if (currentRoom.status !== 'active') return;

    advanceRound(currentRoom);
    broadcastState(currentRoom);
  });

  socket.on('toggle_auto_advance', () => {
    if (!currentRoom || socket.id !== currentRoom.hostId) return;
    currentRoom.autoAdvance = !currentRoom.autoAdvance;
    broadcastState(currentRoom);
  });

  socket.on('toggle_hide_resource', () => {
    if (!currentRoom || socket.id !== currentRoom.hostId) return;
    currentRoom.hideResource = !currentRoom.hideResource;
    broadcastState(currentRoom);
  });

  socket.on('toggle_host_is_player', () => {
    if (!currentRoom || socket.id !== currentRoom.hostId) return;
    if (currentRoom.status !== 'lobby') return;
    currentRoom.hostIsPlayer = !currentRoom.hostIsPlayer;
    broadcastState(currentRoom);
  });

  socket.on('update_regen', (config) => {
    if (!currentRoom || socket.id !== currentRoom.hostId) return;
    if (currentRoom.status !== 'lobby') return;

    if (config.regenMode) currentRoom.regenMode = config.regenMode;
    if (config.regenThresholdPercent !== undefined) currentRoom.regenThresholdPercent = Number(config.regenThresholdPercent);
    if (config.regenHigh !== undefined) currentRoom.regenHigh = Number(config.regenHigh);
    if (config.regenLow !== undefined) currentRoom.regenLow = Number(config.regenLow);
    if (config.regenPercent !== undefined) currentRoom.regenPercent = Number(config.regenPercent);

    broadcastState(currentRoom);
  });

  socket.on('reset_game', () => {
    if (!currentRoom || socket.id !== currentRoom.hostId) return;

    currentRoom.status = 'lobby';
    currentRoom.round = 0;
    currentRoom.resource = currentRoom.startingResource;
    currentRoom.submissions.clear();
    currentRoom.history = [];

    broadcastState(currentRoom);
  });

  socket.on('leave_room', () => {
    if (!currentRoom) return;
    currentRoom.players.delete(socket.id);
    socket.leave(currentRoom.id);

    // If no players left, delete the room immediately
    if (currentRoom.players.size === 0) {
      rooms.delete(currentRoom.id);
    } else {
      broadcastState(currentRoom);
    }
    currentRoom = null;
  });

  socket.on('disconnect', () => {
    if (!currentRoom) return;
    const player = currentRoom.players.get(socket.id);
    if (player) {
      player.connected = false;
      broadcastState(currentRoom);
    }

    // Clean up empty rooms after 5 minutes
    setTimeout(() => {
      if (!currentRoom) return;
      const anyConnected = Array.from(currentRoom.players.values()).some(p => p.connected);
      if (!anyConnected) {
        rooms.delete(currentRoom.id);
      }
    }, 5 * 60 * 1000);
  });
});

// ── Start Server ────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Commons Game server running on port ${PORT}`);
});
