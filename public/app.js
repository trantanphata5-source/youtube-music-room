/* ============================================
   MusicRoom — Client Application
   ============================================ */

// ========== State ==========
const socket = io();
let currentRoom = null;
let isHost = false;
let hasVoted = false;
let player = null;
let playerReady = false;
let pendingSong = null;
let songEndedHandled = false;

// Sync state helper variables
let syncInterval = null;

function startHostSync() {
  if (syncInterval) clearInterval(syncInterval);
  syncInterval = setInterval(() => {
    if (isHost && player && playerReady && player.getPlayerState() === YT.PlayerState.PLAYING) {
      socket.emit('sync-state', {
        time: player.getCurrentTime(),
        state: 'playing'
      });
    }
  }, 2000);
}

function stopHostSync() {
  if (syncInterval) {
    clearInterval(syncInterval);
    syncInterval = null;
  }
}

// ========== DOM Elements ==========
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// Landing
const landingPage = $('#landing-page');
const roomPage = $('#room-page');
const usernameInput = $('#username-input');
const createRoomBtn = $('#create-room-btn');
const joinRoomBtn = $('#join-room-btn');
const roomCodeInput = $('#room-code-input');

// Room
const roomCodeDisplay = $('#room-code-display');
const roomCodeBadge = $('#room-code-badge');
const userCount = $('#user-count');
const queueCount = $('#queue-count');
const leaveRoomBtn = $('#leave-room-btn');

// Player
const playerPlaceholder = $('#player-placeholder');
const currentSongTitle = $('#current-song-title');
const currentSongAdded = $('#current-song-added');
const playingIndicator = $('#playing-indicator');
const voteSkipBtn = $('#vote-skip-btn');
const skipCountEl = $('#skip-count');

// Add Song
const addSongForm = $('#add-song-form');
const songInput = $('#song-input');
const searchResults = $('#search-results');

// Sidebar
const tabBtns = $$('.tab-btn');
const queueList = $('#queue-list');
const userList = $('#user-list');
const chatMessages = $('#chat-messages');
const chatForm = $('#chat-form');
const chatInput = $('#chat-input');

// ========== YouTube IFrame API ==========
(function loadYouTubeAPI() {
  const tag = document.createElement('script');
  tag.src = 'https://www.youtube.com/iframe_api';
  const first = document.getElementsByTagName('script')[0];
  first.parentNode.insertBefore(tag, first);
})();

window.onYouTubeIframeAPIReady = function () {
  player = new YT.Player('youtube-player', {
    height: '100%',
    width: '100%',
    playerVars: {
      autoplay: 1,
      controls: 1,
      rel: 0,
      modestbranding: 1,
      iv_load_policy: 3,
      fs: 1
    },
    events: {
      onReady: () => {
        playerReady = true;
        if (pendingSong) {
          playSong(pendingSong, pendingSong.playbackState, pendingSong.currentSongTime);
          pendingSong = null;
        }
      },
      onStateChange: (event) => {
        if (event.data === YT.PlayerState.ENDED && !songEndedHandled) {
          songEndedHandled = true;
          socket.emit('song-ended');
          setTimeout(() => { songEndedHandled = false; }, 1000);
        }
        
        // Host state synchronization
        if (isHost && playerReady) {
          if (event.data === YT.PlayerState.PLAYING) {
            socket.emit('sync-state', { time: player.getCurrentTime(), state: 'playing' });
            startHostSync();
          } else if (event.data === YT.PlayerState.PAUSED) {
            socket.emit('sync-state', { time: player.getCurrentTime(), state: 'paused' });
            stopHostSync();
          }
        }

        // Update playing indicator
        if (event.data === YT.PlayerState.PLAYING) {
          playingIndicator.classList.add('active');
        } else {
          playingIndicator.classList.remove('active');
        }
      }
    }
  });
};

// ========== Navigation ==========
function showPage(page) {
  landingPage.classList.remove('active');
  roomPage.classList.remove('active');
  if (page === 'landing') landingPage.classList.add('active');
  if (page === 'room') roomPage.classList.add('active');
}

// ========== Landing Events ==========
createRoomBtn.addEventListener('click', () => {
  const username = usernameInput.value.trim();
  if (!username) {
    showToast('Vui lòng nhập tên hiển thị!', 'error');
    usernameInput.focus();
    return;
  }
  createRoomBtn.disabled = true;
  createRoomBtn.innerHTML = '<span class="spinner"></span> Đang tạo...';
  socket.emit('create-room', { username });
});

joinRoomBtn.addEventListener('click', () => {
  const username = usernameInput.value.trim();
  const roomCode = roomCodeInput.value.trim().toUpperCase();
  if (!username) {
    showToast('Vui lòng nhập tên hiển thị!', 'error');
    usernameInput.focus();
    return;
  }
  if (!roomCode || roomCode.length < 4) {
    showToast('Vui lòng nhập mã phòng hợp lệ!', 'error');
    roomCodeInput.focus();
    return;
  }
  joinRoomBtn.disabled = true;
  joinRoomBtn.innerHTML = '<span class="spinner"></span>';
  socket.emit('join-room', { roomCode, username });
});

// Enter key on inputs
usernameInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') createRoomBtn.click();
});
roomCodeInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') joinRoomBtn.click();
});

// Check URL for room code
(function checkURLRoom() {
  const params = new URLSearchParams(window.location.search);
  const room = params.get('room');
  if (room) {
    roomCodeInput.value = room.toUpperCase();
  }
})();

// ========== Room Events ==========
leaveRoomBtn.addEventListener('click', () => {
  if (confirm('Bạn có chắc muốn rời phòng?')) {
    window.location.reload();
  }
});

// Copy room code
roomCodeBadge.addEventListener('click', () => {
  const code = roomCodeDisplay.textContent;
  const url = `${window.location.origin}?room=${code}`;
  navigator.clipboard.writeText(url).then(() => {
    showToast('Đã copy link phòng! 📋', 'success');
  }).catch(() => {
    navigator.clipboard.writeText(code).then(() => {
      showToast('Đã copy mã phòng! 📋', 'success');
    });
  });
});

// ========== Tab Navigation ==========
tabBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    tabBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    $$('.tab-panel').forEach(p => p.classList.remove('active'));
    $(`#panel-${tab}`).classList.add('active');
  });
});

// ========== Add Song ==========
let searchTimeout = null;

addSongForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const input = songInput.value.trim();
  if (!input) return;

  socket.emit('add-song', { input });
  songInput.value = '';
  searchResults.classList.remove('visible');
  searchResults.innerHTML = '';
  showToast('Đang thêm bài hát...', 'success');
});

// Live search as user types
songInput.addEventListener('input', () => {
  const query = songInput.value.trim();
  clearTimeout(searchTimeout);

  if (!query || query.length < 3 || isYouTubeURL(query)) {
    searchResults.classList.remove('visible');
    searchResults.innerHTML = '';
    return;
  }

  searchTimeout = setTimeout(async () => {
    try {
      searchResults.innerHTML = '<div class="loading-spinner" style="padding:0.75rem"><span class="spinner"></span> Đang tìm kiếm...</div>';
      searchResults.classList.add('visible');

      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
      const results = await res.json();

      if (results.length === 0) {
        searchResults.innerHTML = '<div style="padding:0.75rem;color:var(--text-muted);font-size:0.82rem;">Không tìm thấy kết quả</div>';
        return;
      }

      searchResults.innerHTML = results.map(r => `
        <div class="search-item" data-id="${r.videoId}" data-title="${escapeAttr(r.title)}">
          <img class="search-thumb" src="${r.thumbnail}" alt="" loading="lazy" onerror="this.style.display='none'">
          <div class="search-info">
            <div class="search-title">${escapeHTML(r.title)}</div>
            <div class="search-meta">${escapeHTML(r.channel)} • ${r.duration}</div>
          </div>
        </div>
      `).join('');

      // Click handler for search results
      searchResults.querySelectorAll('.search-item').forEach(item => {
        item.addEventListener('click', () => {
          const videoId = item.dataset.id;
          const title = item.dataset.title;
          socket.emit('add-song', { input: `https://www.youtube.com/watch?v=${videoId}` });
          songInput.value = '';
          searchResults.classList.remove('visible');
          searchResults.innerHTML = '';
          showToast('Đang thêm bài hát...', 'success');
        });
      });
    } catch (err) {
      searchResults.innerHTML = '<div style="padding:0.75rem;color:var(--text-muted);font-size:0.82rem;">Lỗi tìm kiếm</div>';
    }
  }, 500);
});

// Close search on click outside
document.addEventListener('click', (e) => {
  if (!e.target.closest('.add-song')) {
    searchResults.classList.remove('visible');
  }
});

// ========== Vote Skip ==========
voteSkipBtn.addEventListener('click', () => {
  if (hasVoted) {
    showToast('Bạn đã vote skip rồi!', 'error');
    return;
  }
  socket.emit('vote-skip');
  hasVoted = true;
  voteSkipBtn.style.borderColor = 'rgba(139,92,246,0.4)';
  voteSkipBtn.style.color = 'var(--accent-light)';
});

// ========== Chat ==========
chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const msg = chatInput.value.trim();
  if (!msg) return;
  socket.emit('chat-message', { message: msg });
  chatInput.value = '';
});

// ========== Socket Handlers ==========

// Room Created
socket.on('room-created', ({ roomCode, hostId }) => {
  currentRoom = roomCode;
  isHost = true;
  roomCodeDisplay.textContent = roomCode;
  showPage('room');
  showToast(`Phòng ${roomCode} đã được tạo! ✨`, 'success');
  // Update URL
  history.replaceState(null, '', `?room=${roomCode}`);
});

// Room Joined
socket.on('room-joined', ({ roomCode, queue, currentSong, currentIndex, hostId, playbackState, currentSongTime }) => {
  currentRoom = roomCode;
  isHost = socket.id === hostId;
  roomCodeDisplay.textContent = roomCode;
  showPage('room');
  showToast(`Đã tham gia phòng ${roomCode}! 🎉`, 'success');
  history.replaceState(null, '', `?room=${roomCode}`);

  // Render queue
  renderQueue(queue, currentIndex);

  // Play current song if exists
  if (currentSong) {
    playSong(currentSong, playbackState, currentSongTime);
  }
});

// Error
socket.on('error-msg', ({ message }) => {
  showToast(message, 'error');
  // Reset buttons
  createRoomBtn.disabled = false;
  createRoomBtn.innerHTML = '<span class="btn-icon">✨</span><span>Tạo Phòng Mới</span>';
  joinRoomBtn.disabled = false;
  joinRoomBtn.innerHTML = '<span class="btn-icon">🚪</span><span>Tham Gia</span>';
});

// User List
socket.on('user-list', (users) => {
  userCount.textContent = users.length;
  renderUserList(users);
});

// Queue Updated
socket.on('queue-updated', ({ queue, currentIndex }) => {
  queueCount.textContent = queue.length;
  renderQueue(queue, currentIndex);
});

// Play Song
socket.on('play-song', ({ song, index }) => {
  hasVoted = false;
  voteSkipBtn.style.borderColor = '';
  voteSkipBtn.style.color = '';
  voteSkipBtn.disabled = false;
  playSong(song);
  
  if (isHost) {
    startHostSync();
  }
});

// Sync State from Host
socket.on('sync-state', ({ time, state }) => {
  if (isHost) return;

  if (player && playerReady) {
    const playerState = player.getPlayerState();
    const currTime = player.getCurrentTime();

    if (state === 'playing') {
      if (playerState !== YT.PlayerState.PLAYING && playerState !== YT.PlayerState.BUFFERING) {
        player.playVideo();
      }
    } else if (state === 'paused') {
      if (playerState !== YT.PlayerState.PAUSED) {
        player.pauseVideo();
      }
    }

    if (Math.abs(currTime - time) > 2.5) {
      player.seekTo(time, true);
    }
  }
});

// Skip Votes Updated
socket.on('skip-votes-updated', ({ current, needed }) => {
  skipCountEl.textContent = `${current}/${needed}`;
});

// Queue Ended
socket.on('queue-ended', () => {
  currentSongTitle.textContent = 'Đã hết danh sách phát';
  currentSongAdded.textContent = 'Thêm bài hát mới để tiếp tục';
  playingIndicator.classList.remove('active');
  voteSkipBtn.disabled = true;
  playerPlaceholder.classList.remove('hidden');
  stopHostSync();
  if (player && playerReady) {
    player.stopVideo();
  }
});

// Host Changed
socket.on('host-changed', ({ hostId }) => {
  if (hostId === socket.id) {
    isHost = true;
    showToast('Bạn đã trở thành chủ phòng! 👑', 'success');
    startHostSync();
  } else {
    isHost = false;
    stopHostSync();
  }
});

// Chat Message
socket.on('chat-message', ({ type, username, message }) => {
  appendChatMessage(type, username, message);
});

// Disconnect
socket.on('disconnect', () => {
  showToast('Mất kết nối đến server! Đang thử kết nối lại...', 'error');
});

socket.on('connect', () => {
  if (currentRoom) {
    showToast('Đã kết nối lại!', 'success');
  }
});

// ========== Render Functions ==========

function playSong(song, playbackState = 'playing', currentSongTime = 0) {
  playerPlaceholder.classList.add('hidden');
  currentSongTitle.textContent = song.title;
  currentSongAdded.textContent = `Thêm bởi ${song.addedBy}`;
  playingIndicator.classList.add('active');

  const startSeconds = Math.max(0, Math.floor(currentSongTime));

  if (player && playerReady) {
    player.loadVideoById({
      videoId: song.videoId,
      startSeconds: startSeconds
    });

    if (playbackState === 'paused') {
      setTimeout(() => {
        if (player && playerReady) player.pauseVideo();
      }, 500);
    }
  } else {
    pendingSong = { ...song, playbackState, currentSongTime };
  }
}

function renderQueue(queue, currentIndex) {
  if (queue.length === 0) {
    queueList.innerHTML = `
      <div class="empty-state" id="queue-empty">
        <span class="empty-icon">📋</span>
        <p>Hàng đợi trống</p>
        <small>Thêm bài hát để bắt đầu nghe nhạc!</small>
      </div>
    `;
    return;
  }

  queueList.innerHTML = queue.map((song, i) => {
    const isPlaying = i === currentIndex;
    const isPast = i < currentIndex;
    return `
      <div class="queue-item ${isPlaying ? 'playing' : ''}" style="${isPast ? 'opacity:0.4' : ''}">
        <div class="queue-num">${isPlaying ? '▶' : i + 1}</div>
        <div class="queue-info">
          <div class="queue-title">${escapeHTML(song.title)}</div>
          <div class="queue-added">${escapeHTML(song.addedBy)}</div>
        </div>
        ${!isPlaying && !isPast ? `<button class="queue-remove" onclick="removeSong('${song.id}')" title="Xóa">✕</button>` : ''}
      </div>
    `;
  }).join('');
}

function removeSong(songId) {
  socket.emit('remove-song', { songId });
}

const avatarColors = [
  '#8b5cf6', '#06b6d4', '#ec4899', '#10b981',
  '#f59e0b', '#ef4444', '#3b82f6', '#14b8a6'
];

function renderUserList(users) {
  userList.innerHTML = users.map((user, i) => {
    const color = avatarColors[i % avatarColors.length];
    const initial = user.username.charAt(0).toUpperCase();
    const isCurrentUser = user.id === socket.id;
    return `
      <div class="user-item">
        <div class="user-avatar" style="background:${color}">${initial}</div>
        <span class="user-name">${escapeHTML(user.username)}${isCurrentUser ? ' (Bạn)' : ''}</span>
      </div>
    `;
  }).join('');
}

function appendChatMessage(type, username, message) {
  const div = document.createElement('div');
  div.className = `chat-msg ${type}`;

  if (type === 'system') {
    div.textContent = message;
  } else {
    div.innerHTML = `<span class="chat-author">${escapeHTML(username)}</span>${escapeHTML(message)}`;
  }

  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;

  // Auto-switch to chat tab for new messages (optional visual cue)
  const chatTabBtn = $('#tab-btn-chat');
  if (!chatTabBtn.classList.contains('active') && type === 'user') {
    chatTabBtn.style.color = 'var(--accent-light)';
    setTimeout(() => { chatTabBtn.style.color = ''; }, 2000);
  }
}

// ========== Toast Notification ==========
function showToast(message, type = 'info') {
  const container = $('#toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.animation = 'toastOut 0.3s var(--ease) forwards';
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

// ========== Utility Functions ==========
function isYouTubeURL(str) {
  return /(?:youtube\.com|youtu\.be)/.test(str);
}

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function escapeAttr(str) {
  return str.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
