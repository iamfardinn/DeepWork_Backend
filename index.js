const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors());

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

// rooms registry: { [roomId]: { creator: socketId, mode: 'shared'|'boss' } }
const rooms = {};

io.on('connection', (socket) => {
  console.log(`User connected: ${socket.id}`);

  // ── Create a new room ──────────────────────────────────────────────────────
  socket.on('create_room', ({ roomId, roomMode }) => {
    if (rooms[roomId]) {
      socket.emit('room_error', 'Room already exists. Try a different code.');
      return;
    }
    rooms[roomId] = { creator: socket.id, mode: roomMode || 'shared' };
    socket.join(roomId);
    console.log(`Room created: ${roomId} | mode: ${roomMode} | creator: ${socket.id}`);
    socket.emit('room_joined', { isCreator: true, roomMode: rooms[roomId].mode });
  });

  // ── Join an existing room ──────────────────────────────────────────────────
  socket.on('join_room', (roomId) => {
    const room = rooms[roomId];
    if (!room) {
      socket.emit('room_error', 'Room not found. Check the code and try again.');
      return;
    }
    socket.join(roomId);
    const isCreator = room.creator === socket.id;
    console.log(`User ${socket.id} joined room: ${roomId} | role: ${isCreator ? 'creator' : 'member'}`);
    socket.emit('room_joined', { isCreator, roomMode: room.mode });
  });

  // ── Timer action ───────────────────────────────────────────────────────────
  socket.on('timer_action', ({ roomId, action, timeLeft, mode }) => {
    const room = rooms[roomId];
    if (!room) return;

    // Boss mode: only the creator can broadcast actions
    if (room.mode === 'boss' && room.creator !== socket.id) {
      console.log(`Blocked: non-creator tried to control boss room ${roomId}`);
      return;
    }

    console.log(`Room ${roomId} [${room.mode}] action: ${action} | ${timeLeft}s | mode: ${mode}`);
    socket.to(roomId).emit('timer_action', { action, timeLeft, mode });
  });

  // ── Leave room ─────────────────────────────────────────────────────────────
  socket.on('leave_room', (roomId) => {
    socket.leave(roomId);
    // If creator leaves, dissolve the room
    if (rooms[roomId]?.creator === socket.id) {
      delete rooms[roomId];
      io.to(roomId).emit('room_dissolved', 'The room host has left.');
      console.log(`Room dissolved: ${roomId}`);
    }
  });

  // ── Disconnect cleanup ─────────────────────────────────────────────────────
  socket.on('disconnect', () => {
    console.log(`User disconnected: ${socket.id}`);
    for (const [roomId, room] of Object.entries(rooms)) {
      if (room.creator === socket.id) {
        delete rooms[roomId];
        io.to(roomId).emit('room_dissolved', 'The room host has disconnected.');
        console.log(`Room dissolved on disconnect: ${roomId}`);
      }
    }
  });
});

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => {
  console.log(`DeepWork Timer Backend listening on port ${PORT}`);
});
