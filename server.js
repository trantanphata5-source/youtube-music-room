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
app.use(express.json());

// ============ Room Management ============
const rooms = new Map();

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

function extractVideoId(input) {
  if (!input) return null;
  const patterns = [
    /(?:youtube\.com\/watch\?.*v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/v\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /^([a-zA-Z0-9_-]{11})$/
  ];
  for (const pattern of patterns) {
    const match = input.match(pattern);
    if (match) return match[1];
  }
  return null;
}

async function getVideoTitle(videoId) {
  try {
    const url = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
    const response = await fetch(url);
    if (response.ok) {
      const data = await response.json();
      return data.title;
    }
  } catch (e) {}
  return null;
}

// ============ YouTube Search API ============
app.get('/api/search', async (req, res) => {
  const query = req.query.q;
  if (!query) return res.json([]);

  try {
    const YouTube = require('youtube-sr').default;
    const results = await YouTube.search(query, { limit: 5, type: 'video' });
    res.json(results.map(v => ({
      videoId: v.id,
      title: v.title,
      thumbnail: v.thumbnail?.url || '',
      duration: v.durationFormatted || '',
      channel: v.channel?.name || ''
    })));
  } catch (err) {
    console.error('Search error:', err.message);
    res.json([]);
  }
});

// ============ Socket.IO Handlers ============
io.on('connection', (socket) => {
  console.log(`✓ Connected: ${socket.id}`);

  // --- Create Room ---
  socket.on('create-room', ({ username }) => {
    const roomCode = generateRoomCode();
    const room = {
      code: roomCode,
      host: socket.id,
      users: new Map(),
      queue: [],
      currentSong: null,
      currentIndex: -1,
      skipVotes: new Set(),
      playbackState: 'stopped',
      playbackTime: 0,
      lastSyncTime: null
    };
    room.users.set(socket.id, { username, id: socket.id });
    rooms.set(roomCode, room);

    socket.join(roomCode);
    socket.roomCode = roomCode;
    socket.username = username;

    socket.emit('room-created', { roomCode, hostId: socket.id });
    io.to(roomCode).emit('user-list', Array.from(room.users.values()));
    io.to(roomCode).emit('chat-message', {
      type: 'system',
      message: `🎵 Phòng ${roomCode} đã được tạo bởi ${username}`
    });
  });

  // --- Join Room ---
  socket.on('join-room', ({ roomCode, username }) => {
    roomCode = roomCode.toUpperCase().trim();
    const room = rooms.get(roomCode);
    if (!room) {
      socket.emit('error-msg', { message: 'Phòng không tồn tại!' });
      return;
    }

    room.users.set(socket.id, { username, id: socket.id });
    socket.join(roomCode);
    socket.roomCode = roomCode;
    socket.username = username;

    const isPlaying = room.playbackState === 'playing';
    let currentSongTime = 0;
    if (room.currentSong && room.lastSyncTime) {
      currentSongTime = room.playbackTime + (isPlaying ? (Date.now() - room.lastSyncTime) / 1000 : 0);
    }

    socket.emit('room-joined', {
      roomCode,
      queue: room.queue,
      currentSong: room.currentSong,
      currentIndex: room.currentIndex,
      hostId: room.host,
      playbackState: room.playbackState || 'stopped',
      currentSongTime: currentSongTime
    });

    io.to(roomCode).emit('user-list', Array.from(room.users.values()));
    io.to(roomCode).emit('chat-message', {
      type: 'system',
      message: `👋 ${username} đã tham gia phòng!`
    });
  });

  // --- Add Song ---
  socket.on('add-song', async ({ input }) => {
    const room = rooms.get(socket.roomCode);
    if (!room) return;

    let videoId = extractVideoId(input);
    let title = input;

    if (videoId) {
      // It's a URL — get title from oEmbed
      const fetchedTitle = await getVideoTitle(videoId);
      if (fetchedTitle) title = fetchedTitle;
    } else {
      // It's a search query — use youtube-sr
      try {
        const YouTube = require('youtube-sr').default;
        const results = await YouTube.search(input, { limit: 1, type: 'video' });
        if (results.length > 0) {
          videoId = results[0].id;
          title = results[0].title;
        }
      } catch (e) {
        console.error('Search error:', e.message);
      }
    }

    if (!videoId) {
      socket.emit('error-msg', { message: 'Không tìm thấy bài hát! Hãy thử dán link YouTube.' });
      return;
    }

    const song = {
      videoId,
      title,
      addedBy: socket.username,
      id: Date.now().toString()
    };

    room.queue.push(song);
    io.to(socket.roomCode).emit('queue-updated', {
      queue: room.queue,
      currentIndex: room.currentIndex
    });
    io.to(socket.roomCode).emit('chat-message', {
      type: 'system',
      message: `🎶 ${socket.username} đã thêm: ${title}`
    });

    // If nothing is playing, start this song
    if (!room.currentSong) {
      room.currentIndex = room.queue.length - 1;
      room.currentSong = song;
      room.skipVotes.clear();
      room.playbackState = 'playing';
      room.playbackTime = 0;
      room.lastSyncTime = Date.now();
      io.to(socket.roomCode).emit('play-song', { song, index: room.currentIndex });
      io.to(socket.roomCode).emit('skip-votes-updated', {
        current: 0,
        needed: Math.ceil(room.users.size / 2)
      });
    }
  });

  // --- Vote Skip ---
  socket.on('vote-skip', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || !room.currentSong) return;

    if (room.skipVotes.has(socket.id)) {
      socket.emit('error-msg', { message: 'Bạn đã vote skip rồi!' });
      return;
    }

    room.skipVotes.add(socket.id);
    const needed = Math.ceil(room.users.size / 2);
    const current = room.skipVotes.size;

    io.to(socket.roomCode).emit('skip-votes-updated', { current, needed });
    io.to(socket.roomCode).emit('chat-message', {
      type: 'system',
      message: `⏭️ ${socket.username} đã vote skip (${current}/${needed})`
    });

    if (current >= needed) {
      playNextSong(room);
    }
  });

  // --- Song Ended ---
  socket.on('song-ended', () => {
    const room = rooms.get(socket.roomCode);
    if (!room) return;
    playNextSong(room);
  });

  // --- Remove Song ---
  socket.on('remove-song', ({ songId }) => {
    const room = rooms.get(socket.roomCode);
    if (!room) return;

    const index = room.queue.findIndex(s => s.id === songId);
    if (index === -1) return;
    if (index === room.currentIndex) {
      socket.emit('error-msg', { message: 'Không thể xóa bài đang phát!' });
      return;
    }

    const removed = room.queue.splice(index, 1)[0];
    if (index < room.currentIndex) room.currentIndex--;

    io.to(socket.roomCode).emit('queue-updated', {
      queue: room.queue,
      currentIndex: room.currentIndex
    });
    io.to(socket.roomCode).emit('chat-message', {
      type: 'system',
      message: `🗑️ ${socket.username} đã xóa: ${removed.title}`
    });
  });

  // --- Sync State ---
  socket.on('sync-state', ({ time, state }) => {
    const room = rooms.get(socket.roomCode);
    if (!room || room.host !== socket.id) return;

    room.playbackState = state;
    room.playbackTime = time;
    room.lastSyncTime = Date.now();

    // Broadcast to other users in the room
    socket.to(socket.roomCode).emit('sync-state', { time, state });
  });

  // --- Chat ---
  socket.on('chat-message', ({ message }) => {
    const room = rooms.get(socket.roomCode);
    if (!room) return;
    io.to(socket.roomCode).emit('chat-message', {
      type: 'user',
      username: socket.username,
      message
    });
  });

  // --- Disconnect ---
  socket.on('disconnect', () => {
    const room = rooms.get(socket.roomCode);
    if (!room) return;

    const username = socket.username;
    room.users.delete(socket.id);
    room.skipVotes.delete(socket.id);

    if (room.users.size === 0) {
      rooms.delete(socket.roomCode);
      console.log(`✗ Room ${socket.roomCode} deleted (empty)`);
      return;
    }

    // Transfer host
    if (room.host === socket.id) {
      room.host = room.users.keys().next().value;
      io.to(socket.roomCode).emit('host-changed', { hostId: room.host });
    }

    io.to(socket.roomCode).emit('user-list', Array.from(room.users.values()));
    io.to(socket.roomCode).emit('chat-message', {
      type: 'system',
      message: `👋 ${username} đã rời phòng.`
    });

    // Check skip votes after user left
    const needed = Math.ceil(room.users.size / 2);
    if (room.skipVotes.size >= needed && room.currentSong) {
      playNextSong(room);
    } else {
      io.to(socket.roomCode).emit('skip-votes-updated', {
        current: room.skipVotes.size,
        needed
      });
    }
  });
});

// ============ Play Next Song ============
function playNextSong(room) {
  room.skipVotes.clear();
  room.currentIndex++;

  if (room.currentIndex < room.queue.length) {
    room.currentSong = room.queue[room.currentIndex];
    room.playbackState = 'playing';
    room.playbackTime = 0;
    room.lastSyncTime = Date.now();
    io.to(room.code).emit('play-song', { song: room.currentSong, index: room.currentIndex });
    io.to(room.code).emit('chat-message', {
      type: 'system',
      message: `🎵 Đang phát: ${room.currentSong.title}`
    });
  } else {
    room.currentSong = null;
    room.playbackState = 'stopped';
    room.playbackTime = 0;
    room.lastSyncTime = null;
    io.to(room.code).emit('queue-ended');
    io.to(room.code).emit('chat-message', {
      type: 'system',
      message: '📋 Đã hết danh sách phát!'
    });
  }

  io.to(room.code).emit('skip-votes-updated', {
    current: 0,
    needed: Math.ceil(room.users.size / 2)
  });
  io.to(room.code).emit('queue-updated', {
    queue: room.queue,
    currentIndex: room.currentIndex
  });
}

// ============ Start Server ============
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log('');
  console.log('🎵 ═══════════════════════════════════');
  console.log('   YouTube Music Room Server');
  console.log('═══════════════════════════════════════');
  console.log(`🌐 http://localhost:${PORT}`);
  console.log('✓  Ready!');
  console.log('');
});
