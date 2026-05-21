/* ============================================
   MusicRoom — Google Sheets Client Application
   ============================================ */

// DÁN ĐƯỜNG DẪN WEB APP GOOGLE APPS SCRIPT CỦA BẠN VÀO ĐÂY:
const GAS_API_URL = "https://script.google.com/macros/s/AKfycbxrS3-LgaNrLo9mwgMWLKGNdzXHuLGF3NEOzOTf3GLb8gAETo6Vkhyq4NQxyEkSGU0/exec";

// ========== State ==========
let currentRoom = null;
let isHost = false;
let hasVoted = false;
let player = null;
let playerReady = false;
let pendingSong = null;
let songEndedHandled = false;

let userId = null;        // Sinh ra tự động từ Google Sheets
let pollInterval = null;  // Định kỳ heartbeat & kéo dữ liệu
let lastKnownState = null;
let localChatLength = 0;

// ========== DOM Elements ==========
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// Landing Page
const landingPage = $('#landing-page');
const roomPage = $('#room-page');
const usernameInput = $('#username-input');
const createRoomBtn = $('#create-room-btn');
const joinRoomBtn = $('#join-room-btn');
const roomCodeInput = $('#room-code-input');

// Room Page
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

// Sidebar Tabs
const tabBtns = $$('.tab-btn');
const queueList = $('#queue-list');
const userList = $('#user-list');
const chatMessages = $('#chat-messages');
const chatForm = $('#chat-form');
const chatInput = $('#chat-input');

// ========== Google Apps Script Fetch Helper ==========
async function callGAS(action, params = {}) {
  if (GAS_API_URL.includes("/exec") === false) {
    showToast("Vui lòng dán liên kết Google Apps Script Web App của bạn vào dòng 5 file app.js!", "error");
    throw new Error("Missing GAS_API_URL");
  }
  
  const url = new URL(GAS_API_URL);
  url.searchParams.append("action", action);
  for (const key in params) {
    if (params[key] !== undefined && params[key] !== null) {
      url.searchParams.append(key, params[key]);
    }
  }
  
  const res = await fetch(url.toString(), {
    method: "GET",
    redirect: "follow"
  });
  
  if (!res.ok) {
    const text = await res.text();
    console.error("GAS Error:", res.status, text);
    throw new Error("GAS returned " + res.status);
  }
  
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (e) {
    console.error("GAS invalid JSON:", text.substring(0, 200));
    throw new Error("Invalid JSON from GAS");
  }
}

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
          if (isHost) {
            // Khi chủ phòng xem xong, báo cho Sheets tự động qua bài mới
            callGAS("song-ended", { roomCode: currentRoom }).then(handleStateUpdate);
          }
        }
        
        // Đồng bộ hóa trạng thái tức thì từ chủ phòng
        if (isHost && playerReady) {
          if (event.data === YT.PlayerState.PLAYING) {
            emitHostSync('playing', player.getCurrentTime());
            startHostSync();
          } else if (event.data === YT.PlayerState.PAUSED) {
            emitHostSync('paused', player.getCurrentTime());
            stopHostSync();
          }
        }

        // Cập nhật hiệu ứng sóng nhạc đang chạy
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

function resetLandingButtons() {
  createRoomBtn.disabled = false;
  createRoomBtn.innerHTML = '<span class="btn-icon">✨</span><span>Tạo Phòng Mới</span>';
  joinRoomBtn.disabled = false;
  joinRoomBtn.innerHTML = '<span class="btn-icon">🚪</span><span>Tham Gia</span>';
}

// ========== Landing Page Actions ==========

createRoomBtn.addEventListener('click', async () => {
  const username = usernameInput.value.trim();
  if (!username) {
    showToast('Vui lòng nhập tên hiển thị!', 'error');
    usernameInput.focus();
    return;
  }
  
  createRoomBtn.disabled = true;
  createRoomBtn.innerHTML = '<span class="spinner"></span> Đang tạo...';
  
  try {
    const data = await callGAS("create-room", { username });
    if (data.success) {
      currentRoom = data.roomCode;
      userId = data.userId;
      isHost = true;
      roomCodeDisplay.textContent = data.roomCode;
      showPage('room');
      showToast(`Phòng ${data.roomCode} đã được tạo! ✨`, 'success');
      history.replaceState(null, '', `?room=${data.roomCode}`);
      
      startPolling();
    } else {
      showToast(data.message || 'Lỗi không rõ!', 'error');
      resetLandingButtons();
    }
  } catch (err) {
    showToast('Không thể kết nối đến Google Sheets!', 'error');
    resetLandingButtons();
  }
});

joinRoomBtn.addEventListener('click', async () => {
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
  joinRoomBtn.innerHTML = '<span class="spinner"></span> Đang vào...';
  
  try {
    const data = await callGAS("join-room", { roomCode, username });
    if (data.success) {
      currentRoom = data.roomCode;
      userId = data.userId;
      isHost = false;
      roomCodeDisplay.textContent = data.roomCode;
      showPage('room');
      showToast(`Đã tham gia phòng ${data.roomCode}! 🎉`, 'success');
      history.replaceState(null, '', `?room=${data.roomCode}`);
      
      startPolling();
    } else {
      showToast(data.message || 'Lỗi không tìm thấy phòng!', 'error');
      resetLandingButtons();
    }
  } catch (err) {
    showToast('Không thể kết nối đến Google Sheets!', 'error');
    resetLandingButtons();
  }
});

// Nhấn Enter để gửi
usernameInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') createRoomBtn.click();
});
roomCodeInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') joinRoomBtn.click();
});

// Tự động đọc mã phòng từ URL
(function checkURLRoom() {
  const params = new URLSearchParams(window.location.search);
  const room = params.get('room');
  if (room) {
    roomCodeInput.value = room.toUpperCase();
  }
})();

// ========== HTTP Polling & Sync State Engine ==========

function startPolling() {
  stopPolling();
  // Kéo dữ liệu định kỳ mỗi 2.5 giây (Tiết kiệm quota của Google)
  pollInterval = setInterval(pollState, 2500);
  pollState(); // Kéo ngay lập tức
}

function stopPolling() {
  if (pollInterval) {
    clearInterval(pollInterval);
    pollInterval = null;
  }
}

async function pollState() {
  if (!currentRoom || !userId) return;
  try {
    const data = await callGAS("get-state", { roomCode: currentRoom, userId });
    if (data.success) {
      handleStateUpdate(data);
    } else {
      showToast(data.message || 'Phòng đã bị đóng!', 'error');
      stopPolling();
      setTimeout(() => {
        window.location.reload();
      }, 3000);
    }
  } catch (err) {
    console.error("Lỗi kéo dữ liệu:", err);
  }
}

function handleStateUpdate(state) {
  // 1. Đồng bộ chủ phòng
  isHost = userId === state.hostId;
  
  // 2. Cập nhật số người dùng & Danh sách
  userCount.textContent = state.users.length;
  renderUserList(state.users);
  
  // 3. Cập nhật Queue
  queueCount.textContent = state.queue.length;
  renderQueue(state.queue, state.currentIndex);
  
  // 4. Cập nhật số lượt Vote Skip
  skipCountEl.textContent = `${state.skipVotes.current}/${state.skipVotes.needed}`;
  hasVoted = state.skipVotes.votedUsers.includes(userId);
  if (hasVoted) {
    voteSkipBtn.style.borderColor = 'rgba(139,92,246,0.4)';
    voteSkipBtn.style.color = 'var(--accent-light)';
  } else {
    voteSkipBtn.style.borderColor = '';
    voteSkipBtn.style.color = '';
  }
  
  // 5. Đồng bộ tin nhắn Chat mới
  if (state.chat.length > localChatLength) {
    const newMsgs = state.chat.slice(localChatLength);
    newMsgs.forEach(c => {
      appendChatMessage(c.type, c.username, c.message);
    });
    localChatLength = state.chat.length;
  }
  
  // 6. Đồng bộ đầu phát nhạc (YouTube Player)
  if (state.currentSong) {
    playerPlaceholder.classList.add('hidden');
    currentSongTitle.textContent = state.currentSong.title;
    currentSongAdded.textContent = `Thêm bởi ${state.currentSong.addedBy}`;
    voteSkipBtn.disabled = false;
    
    const currentVideoId = player && playerReady && player.getVideoData ? player.getVideoData().video_id : null;
    
    // Nếu chuyển bài mới hoặc chưa load bài nào
    if (currentVideoId !== state.currentSong.videoId) {
      songEndedHandled = false;
      playSong(state.currentSong, state.playbackState, calculateSongTime(state));
    } else {
      // Đồng bộ liên tục cho máy khách (Clients)
      if (!isHost && player && playerReady) {
        const pState = player.getPlayerState();
        const currTime = player.getCurrentTime();
        const targetTime = calculateSongTime(state);
        
        // Đồng bộ Tạm dừng/Phát tiếp
        if (state.playbackState === 'playing') {
          if (pState !== YT.PlayerState.PLAYING && pState !== YT.PlayerState.BUFFERING) {
            player.playVideo();
          }
        } else if (state.playbackState === 'paused') {
          if (pState !== YT.PlayerState.PAUSED) {
            player.pauseVideo();
          }
        }
        
        // Đồng bộ thời gian nếu bị lệch quá 3.5 giây (Tránh giật nhạc khi mạng lag)
        if (Math.abs(currTime - targetTime) > 3.5) {
          player.seekTo(targetTime, true);
        }
      }
    }
  } else {
    // Không có bài hát nào được phát
    currentSongTitle.textContent = 'Đã hết danh sách phát';
    currentSongAdded.textContent = 'Thêm bài hát mới để tiếp tục';
    playingIndicator.classList.remove('active');
    voteSkipBtn.disabled = true;
    playerPlaceholder.classList.remove('hidden');
    stopHostSync();
    if (player && playerReady) {
      player.stopVideo();
    }
  }
  
  lastKnownState = state;
}

function calculateSongTime(state) {
  if (state.playbackState === 'playing' && state.lastSyncTime) {
    const elapsedSeconds = (new Date().getTime() - state.lastSyncTime) / 1000;
    return state.playbackTime + elapsedSeconds;
  }
  return state.playbackTime;
}

// ========== Host Sync Actions ==========

async function emitHostSync(stateName, time) {
  if (!isHost || !currentRoom || !userId) return;
  try {
    await callGAS("sync-state", {
      roomCode: currentRoom,
      userId,
      time: time,
      state: stateName
    });
  } catch (e) {}
}

let syncInterval = null;

function startHostSync() {
  if (syncInterval) clearInterval(syncInterval);
  // Đồng bộ định kỳ 4 giây từ chủ phòng lên Google Sheets (tránh overload api)
  syncInterval = setInterval(() => {
    if (isHost && player && playerReady && player.getPlayerState() === YT.PlayerState.PLAYING) {
      emitHostSync('playing', player.getCurrentTime());
    }
  }, 4000);
}

function stopHostSync() {
  if (syncInterval) {
    clearInterval(syncInterval);
    syncInterval = null;
  }
}

// ========== Mutator Actions ==========

// Copy mã phòng & Link phòng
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

// Chuyển hướng Tab trên Sidebar
tabBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    tabBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    $$('.tab-panel').forEach(p => p.classList.remove('active'));
    $(`#panel-${tab}`).classList.add('active');
  });
});

// Tìm kiếm trực tiếp dạng Auto-complete
let searchTimeout = null;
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

      // Gọi Serverless Function tìm kiếm của Vercel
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

      searchResults.querySelectorAll('.search-item').forEach(item => {
        item.addEventListener('click', () => {
          const videoId = item.dataset.id;
          const title = item.dataset.title;
          
          songInput.value = '';
          searchResults.classList.remove('visible');
          searchResults.innerHTML = '';
          
          showToast('Đang thêm bài hát...', 'success');
          callGAS("add-song", {
            roomCode: currentRoom,
            videoId,
            title,
            addedBy: usernameInput.value.trim()
          }).then(pollState);
        });
      });
    } catch (err) {
      searchResults.innerHTML = '<div style="padding:0.75rem;color:var(--text-muted);font-size:0.82rem;">Lỗi kết nối tìm kiếm</div>';
    }
  }, 500);
});

// Đóng ô tìm kiếm khi click ra ngoài
document.addEventListener('click', (e) => {
  if (!e.target.closest('.add-song')) {
    searchResults.classList.remove('visible');
  }
});

// Thêm bài hát thủ công qua form (Link hoặc tiêu đề)
addSongForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = songInput.value.trim();
  if (!input) return;

  songInput.value = '';
  searchResults.classList.remove('visible');
  searchResults.innerHTML = '';
  showToast('Đang phân tích bài hát...', 'success');
  
  try {
    let videoId = isYouTubeURL(input) ? extractVideoId(input) : null;
    let title = input;
    
    if (videoId) {
      // Dán link -> Lấy tiêu đề qua oEmbed
      try {
        const res = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`);
        if (res.ok) {
          const info = await res.json();
          title = info.title;
        }
      } catch (err) {}
    } else {
      // Dán chữ -> Gọi Vercel Search để lấy bài tốt nhất
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(input)}`);
        const list = await res.json();
        if (list.length > 0) {
          videoId = list[0].videoId;
          title = list[0].title;
        }
      } catch (err) {}
    }
    
    if (!videoId) {
      showToast('Không tìm thấy nhạc! Vui lòng thử dán liên kết khác.', 'error');
      return;
    }
    
    await callGAS("add-song", {
      roomCode: currentRoom,
      videoId,
      title,
      addedBy: usernameInput.value.trim()
    });
    pollState();
  } catch (err) {
    showToast('Lỗi khi thêm bài hát!', 'error');
  }
});

// Vote Skip bài hát
voteSkipBtn.addEventListener('click', async () => {
  if (hasVoted) {
    showToast('Bạn đã biểu quyết skip rồi!', 'error');
    return;
  }
  try {
    const data = await callGAS("vote-skip", {
      roomCode: currentRoom,
      userId,
      username: usernameInput.value.trim()
    });
    if (data.success) {
      hasVoted = true;
      pollState();
    } else {
      showToast(data.message, "error");
    }
  } catch (err) {
    showToast('Lỗi gửi biểu quyết skip!', 'error');
  }
});

// Gửi tin nhắn Chat
chatForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = chatInput.value.trim();
  if (!msg) return;
  chatInput.value = '';
  
  try {
    await callGAS("chat-message", {
      roomCode: currentRoom,
      username: usernameInput.value.trim(),
      message: msg
    });
    pollState();
  } catch (err) {}
});

// Rời phòng
leaveRoomBtn.addEventListener('click', async () => {
  if (confirm('Bạn có chắc muốn rời phòng?')) {
    stopPolling();
    try {
      await callGAS("leave-room", { roomCode: currentRoom, userId });
    } catch (e) {}
    window.location.reload();
  }
});

// ========== Render Helpers ==========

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
      }, 700);
    }
    
    if (isHost) {
      startHostSync();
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

async function removeSong(songId) {
  try {
    await callGAS("remove-song", {
      roomCode: currentRoom,
      songId,
      username: usernameInput.value.trim()
    });
    pollState();
  } catch (err) {
    showToast('Lỗi khi xóa bài hát!', 'error');
  }
}

const avatarColors = [
  '#8b5cf6', '#06b6d4', '#ec4899', '#10b981',
  '#f59e0b', '#ef4444', '#3b82f6', '#14b8a6'
];

function renderUserList(users) {
  userList.innerHTML = users.map((user, i) => {
    const color = avatarColors[i % avatarColors.length];
    const initial = user.username.charAt(0).toUpperCase();
    const isCurrentUser = user.id === userId;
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

  const chatTabBtn = $('#tab-btn-chat');
  if (!chatTabBtn.classList.contains('active') && type === 'user') {
    chatTabBtn.style.color = 'var(--accent-light)';
    setTimeout(() => { chatTabBtn.style.color = ''; }, 2000);
  }
}

// ========== Toast Notifications ==========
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

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function escapeAttr(str) {
  return str.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
