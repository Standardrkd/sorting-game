import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import crypto from 'crypto';

const app = express();
app.use(cors());

const server = createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*", // allow all origins for local testing
    methods: ["GET", "POST"]
  }
});

const rooms = {};

io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  socket.on('joinRoom', ({ roomCode, mode }) => {
    const roomKey = `${roomCode}_${mode}`;
    
    if (!rooms[roomKey]) {
      rooms[roomKey] = {
        players: [],
        status: 'waiting',
        gameData: null,
        results: []
      };
    }

    const room = rooms[roomKey];

    if (room.status === 'playing') {
      socket.emit('error', '해당 방은 이미 게임이 진행 중입니다.');
      return;
    }

    if (room.players.length >= 2) {
      socket.emit('error', '방이 꽉 찼습니다.');
      return;
    }

    room.players.push(socket.id);
    socket.join(roomKey);

    console.log(`Player ${socket.id} joined room ${roomKey}`);

    if (room.players.length === 2) {
      room.status = 'playing';
      const arraySize = Math.floor(Math.random() * 21) + 10; // 10 ~ 30
      const minVal = Math.floor(Math.random() * 50) + 1;
      const maxVal = minVal + Math.floor(Math.random() * 50) + 20;
      
      const items = [];
      for (let i = 0; i < arraySize; i++) {
        items.push({
          id: crypto.randomUUID(),
          value: Math.floor(Math.random() * (maxVal - minVal + 1)) + minVal
        });
      }

      room.gameData = {
        arraySize,
        minVal,
        maxVal,
        items,
        sortOrder: Math.random() > 0.5 ? 'asc' : 'desc'
      };

      io.to(roomKey).emit('gameStart', room.gameData);
    } else {
      socket.emit('waitingForOpponent');
    }
  });

  socket.on('finishGame', ({ roomCode, mode, moveCount, timeMs }) => {
    const roomKey = `${roomCode}_${mode}`;
    const room = rooms[roomKey];
    if (!room) return;

    room.results.push({
      playerId: socket.id,
      moveCount,
      timeMs
    });

    if (mode === 'speed') {
      // First one to finish wins
      if (room.results.length === 1) {
        io.to(roomKey).emit('gameOver', {
          winner: socket.id,
          reason: 'speed',
          results: room.results
        });
        delete rooms[roomKey];
      }
    } else if (mode === 'moves') {
      // Wait for both
      if (room.results.length === 1) {
        socket.emit('waitingForOpponentFinish');
      } else if (room.results.length === 2) {
        const p1 = room.results[0];
        const p2 = room.results[1];
        let winner = null;
        if (p1.moveCount < p2.moveCount) winner = p1.playerId;
        else if (p2.moveCount < p1.moveCount) winner = p2.playerId;
        else winner = 'tie';

        io.to(roomKey).emit('gameOver', {
          winner,
          reason: 'moves',
          results: room.results
        });
        delete rooms[roomKey];
      }
    }
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
    for (const [roomKey, room] of Object.entries(rooms)) {
      const idx = room.players.indexOf(socket.id);
      if (idx !== -1) {
        room.players.splice(idx, 1);
        if (room.players.length === 0) {
          delete rooms[roomKey];
        } else {
          io.to(roomKey).emit('opponentDisconnected');
          delete rooms[roomKey];
        }
      }
    }
  });
});

const PORT = 3001;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Socket.IO Server running on port ${PORT}`);
});
