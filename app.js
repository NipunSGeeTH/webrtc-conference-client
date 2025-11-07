const SERVER_URL = 'http://localhost:3000';

let socket = null;
let localStream = null;
let screenStream = null;
let peerConnections = new Map();
let roomId = null;
let username = null;
let audioEnabled = true;
let videoEnabled = true;
let isScreenSharing = false;

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

// Initialize
window.addEventListener('load', async () => {
  const params = new URLSearchParams(window.location.search);
  roomId = params.get('roomId');
  username = decodeURIComponent(params.get('username') || 'Anonymous');

  if (!roomId) {
    alert('No room specified. Redirecting to discovery page.');
    window.location.href = '../discovery-web/index.html';
    return;
  }

  document.getElementById('localUsername').textContent = username;
  initializeSocket();
  
  // Initialize media but don't block room join if it fails
  await initializeMedia().catch(err => {
    console.error('Media initialization failed, continuing anyway:', err);
  });
  
  setupEventListeners();
});

function initializeSocket() {
  socket = io(SERVER_URL);

  socket.on('connect', () => {
    console.log('Connected to signaling server');
    joinRoom();
  });

  socket.on('room-joined', (data) => {
    console.log('Successfully joined room:', data);
    document.getElementById('roomName').textContent = data.roomName;
    updateUserCount(data.totalUsers);
    
    // Connect to existing users
    data.existingUsers.forEach(user => {
      addUserToList(user.id, user.username);
    });
  });

  socket.on('user-joined', (data) => {
    console.log('User joined:', data);
    addUserToList(data.userId, data.username);
    updateUserCount(data.totalUsers);
    
    // Create offer for new user (even if we don't have local stream)
    createAndSendOffer(data.userId);
  });

  socket.on('user-left', (data) => {
    console.log('User left:', data);
    removeUserFromList(data.userId);
    updateUserCount(data.totalUsers);
    
    // Close peer connection
    if (peerConnections.has(data.userId)) {
      peerConnections.get(data.userId).close();
      peerConnections.delete(data.userId);
      removeRemoteVideo(data.userId);
    }
  });

  socket.on('offer', async (data) => {
    console.log('Received offer from:', data.offererId);
    
    if (!peerConnections.has(data.offererId)) {
      createPeerConnection(data.offererId, data.offererUsername);
    }
    
    const peerConnection = peerConnections.get(data.offererId);
    await peerConnection.setRemoteDescription(new RTCSessionDescription(data.offer));
    
    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);
    
    socket.emit('answer', {
      targetUserId: data.offererId,
      answer: peerConnection.localDescription
    });
  });

  socket.on('answer', async (data) => {
    console.log('Received answer from:', data.answererId);
    
    if (peerConnections.has(data.answererId)) {
      const peerConnection = peerConnections.get(data.answererId);
      await peerConnection.setRemoteDescription(new RTCSessionDescription(data.answer));
    }
  });

  socket.on('ice-candidate', async (data) => {
    if (peerConnections.has(data.fromUserId)) {
      const peerConnection = peerConnections.get(data.fromUserId);
      try {
        await peerConnection.addIceCandidate(new RTCIceCandidate(data.candidate));
      } catch (error) {
        console.error('Error adding ICE candidate:', error);
      }
    }
  });

  socket.on('disconnect', () => {
    console.log('Disconnected from signaling server');
  });

  socket.on('error', (error) => {
    console.error('Socket error:', error);
    alert('Connection error: ' + error);
  });
}

async function initializeMedia() {
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: { width: { ideal: 1280 }, height: { ideal: 720 } }
    });
    
    const localVideo = document.getElementById('localVideo');
    localVideo.srcObject = localStream;
    console.log('Local media initialized');
  } catch (error) {
    console.error('Error accessing media devices:', error);
    
    // Try without audio if video+audio fails
    try {
      console.log('Retrying with video only...');
      localStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      
      const localVideo = document.getElementById('localVideo');
      localVideo.srcObject = localStream;
      console.log('Local media initialized (video only)');
    } catch (videoError) {
      console.error('Failed to get video stream:', videoError);
      alert('Cannot access camera: ' + videoError.message + '\nYou may still view others but cannot share video.');
    }
  }
}

function joinRoom() {
  socket.emit('join-room', {
    roomId: roomId,
    username: username
  });
}

function createPeerConnection(userId, userName) {
  const peerConnection = new RTCPeerConnection(ICE_SERVERS);
  
  console.log('=== Creating Peer Connection ===');
  console.log('For user:', userName);
  console.log('isScreenSharing:', isScreenSharing);
  console.log('screenStream exists:', !!screenStream);
  console.log('localStream exists:', !!localStream);
  
  // Add local stream tracks
  // If currently screen sharing, add screen track; otherwise add camera
  const streamToUse = isScreenSharing && screenStream ? screenStream : localStream;
  
  const streamType = isScreenSharing && screenStream ? 'SCREEN' : 'CAMERA';
  console.log('Using stream type:', streamType);
  
  if (streamToUse) {
    const allTracks = streamToUse.getTracks();
    console.log('Total tracks in stream:', allTracks.length);
    
    allTracks.forEach((track, index) => {
      if (track && !track.muted) {
        peerConnection.addTrack(track, streamToUse);
        console.log(`✓ Track ${index}: ${track.kind}, enabled: ${track.enabled}, id: ${track.id}`);
      } else {
        console.warn(`⚠️ Track ${index} is ${track ? 'muted' : 'null'}`);
      }
    });
    
    console.log('Total senders after adding:', peerConnection.getSenders().length);
  } else {
    console.warn('❌ No stream available when creating peer connection');
  }
  
  // Handle ICE candidates
  peerConnection.onicecandidate = (event) => {
    if (event.candidate) {
      socket.emit('ice-candidate', {
        targetUserId: userId,
        candidate: event.candidate
      });
    }
  };
  
  // Handle remote stream
  peerConnection.ontrack = (event) => {
    console.log('🎬 ontrack event:', {
      kind: event.track.kind,
      enabled: event.track.enabled,
      streams: event.streams.length,
      user: userName
    });
    addRemoteVideo(userId, event.streams[0], userName);
  };
  
  // Handle connection state changes
  peerConnection.onconnectionstatechange = () => {
    console.log(`Connection state with ${userName}:`, peerConnection.connectionState);
  };
  
  peerConnections.set(userId, peerConnection);
  console.log('✓ Peer connection created for:', userName);
  console.log('========================\n');
  return peerConnection;
}

async function createAndSendOffer(userId) {
  const peerConnection = createPeerConnection(userId, 'Remote User');
  
  const offer = await peerConnection.createOffer();
  await peerConnection.setLocalDescription(offer);
  
  socket.emit('offer', {
    targetUserId: userId,
    offer: peerConnection.localDescription
  });
}

function addRemoteVideo(userId, stream, userName) {
  console.log('addRemoteVideo called for', userName, '- stream tracks:', stream ? stream.getTracks().map(t => t.kind).join(', ') : 'null');
  
  let videoWrapper = document.getElementById(`video-wrapper-${userId}`);
  
  if (!videoWrapper) {
    videoWrapper = document.createElement('div');
    videoWrapper.id = `video-wrapper-${userId}`;
    videoWrapper.className = 'video-wrapper';
    
    const video = document.createElement('video');
    video.id = `video-${userId}`;
    video.autoplay = true;
    video.playsinline = true;
    
    const label = document.createElement('div');
    label.className = 'video-label';
    label.textContent = userName || 'Remote User';
    
    videoWrapper.appendChild(video);
    videoWrapper.appendChild(label);
    document.getElementById('videosGrid').appendChild(videoWrapper);
    console.log('Created video element for', userName);
    
    // Add fullscreen click listener
    videoWrapper.addEventListener('click', () => enterFullscreen(videoWrapper));
  }
  
  const video = document.getElementById(`video-${userId}`);
  video.srcObject = stream;
  
  // Debug: check if video is playing
  setTimeout(() => {
    console.log(`Video for ${userName}:`, {
      hasStream: !!video.srcObject,
      tracks: video.srcObject ? video.srcObject.getTracks().length : 0,
      videoReady: video.readyState,
      networkState: video.networkState
    });
  }, 1000);
}

function removeRemoteVideo(userId) {
  const videoWrapper = document.getElementById(`video-wrapper-${userId}`);
  if (videoWrapper) {
    videoWrapper.remove();
  }
}

function addUserToList(userId, userName) {
  const usersList = document.getElementById('usersList');
  
  if (!document.getElementById(`user-item-${userId}`)) {
    const userItem = document.createElement('div');
    userItem.id = `user-item-${userId}`;
    userItem.className = 'user-item remote';
    userItem.innerHTML = `
      <span class="user-status"></span>
      <span>${userName}</span>
    `;
    usersList.appendChild(userItem);
  }
}

function removeUserFromList(userId) {
  const userItem = document.getElementById(`user-item-${userId}`);
  if (userItem) {
    userItem.remove();
  }
}

function updateUserCount(count) {
  document.getElementById('userCount').textContent = `Users: ${count}`;
}

function setupEventListeners() {
  document.getElementById('toggleAudioBtn').addEventListener('click', toggleAudio);
  document.getElementById('toggleVideoBtn').addEventListener('click', toggleVideo);
  document.getElementById('shareScreenBtn').addEventListener('click', shareScreen);
  document.getElementById('leaveRoomBtn').addEventListener('click', leaveRoom);
  
  // Add fullscreen support to local video
  const localVideoWrapper = document.querySelector('.video-wrapper.local-video');
  if (localVideoWrapper) {
    localVideoWrapper.addEventListener('click', () => enterFullscreen(localVideoWrapper));
  }
}

function toggleAudio() {
  const btn = document.getElementById('toggleAudioBtn');
  audioEnabled = !audioEnabled;
  
  if (localStream) {
    localStream.getAudioTracks().forEach(track => {
      track.enabled = audioEnabled;
    });
  }
  
  btn.textContent = audioEnabled ? 'Audio On' : 'Audio Off';
  btn.className = audioEnabled ? 'control-btn audio-on' : 'control-btn audio-off';
}

function toggleVideo() {
  const btn = document.getElementById('toggleVideoBtn');
  videoEnabled = !videoEnabled;
  
  if (localStream) {
    localStream.getVideoTracks().forEach(track => {
      track.enabled = videoEnabled;
    });
  }
  
  btn.textContent = videoEnabled ? 'Video On' : 'Video Off';
  btn.className = videoEnabled ? 'control-btn video-on' : 'control-btn video-off';
}

async function shareScreen() {
  try {
    console.log('Share screen clicked. isScreenSharing:', isScreenSharing);
    console.log('Active peer connections:', peerConnections.size);
    
    if (isScreenSharing) {
      // Stop screen sharing - go back to camera
      console.log('Stopping screen share, switching back to camera');
      const videoTrack = localStream.getVideoTracks()[0];
      
      if (!videoTrack) {
        console.error('No video track in local stream');
        return;
      }
      
      // Update local video display
      document.getElementById('localVideo').srcObject = localStream;
      
      // Stop all screen tracks
      if (screenStream) {
        screenStream.getTracks().forEach(track => track.stop());
        screenStream = null;
      }
      
      // Update all peer connections
      for (const [userId, peerConnection] of peerConnections.entries()) {
        const sender = peerConnection.getSenders().find(s => s.track?.kind === 'video');
        if (sender) {
          try {
            await sender.replaceTrack(videoTrack);
            console.log('Replaced track for user:', userId);
          } catch (err) {
            console.error('Error replacing track for', userId, err);
          }
        }
      }
      
      // Show all remote videos again
      const localVideoWrapper = document.getElementById('localVideo').parentElement;
      localVideoWrapper.style.display = 'block';
      
      document.querySelectorAll('[id^="video-wrapper-"]').forEach(wrapper => {
        wrapper.style.display = 'block';
      });
      
      // Restore grid layout
      const videosGrid = document.getElementById('videosGrid');
      videosGrid.style.display = 'grid';
      videosGrid.style.gridTemplateColumns = 'repeat(auto-fit, minmax(300px, 1fr))';
      videosGrid.style.padding = '15px';
      videosGrid.style.backgroundColor = '';
      
      isScreenSharing = false;
      document.getElementById('shareScreenBtn').textContent = 'Share Screen';
      return;
    }

    console.log('Starting screen share');
    const displayStream = await navigator.mediaDevices.getDisplayMedia({
      video: { cursor: 'always' },
      audio: false
    });
    
    screenStream = displayStream;
    const screenTrack = screenStream.getVideoTracks()[0];
    console.log('Screen track obtained:', screenTrack);
    console.log('screenStream is now set:', !!screenStream);
    console.log('screenStream tracks:', screenStream.getTracks().map(t => t.kind).join(', '));
    
    // Update local video to show screen
    document.getElementById('localVideo').srcObject = screenStream;
    
    // Show local video (shared screen) and remote videos in grid
    const localVideoWrapper = document.getElementById('localVideo').parentElement;
    localVideoWrapper.style.display = 'block';
    
    // Replace video track for ALL peer connections
    console.log('Updating', peerConnections.size, 'peer connections');
    for (const [userId, peerConnection] of peerConnections.entries()) {
      console.log('Checking peer connection for user:', userId);
      const senders = peerConnection.getSenders();
      console.log('Senders for this connection:', senders.length);
      
      const sender = senders.find(s => s.track?.kind === 'video');
      if (sender) {
        try {
          await sender.replaceTrack(screenTrack);
          console.log('Successfully replaced track for user:', userId);
        } catch (err) {
          console.error('Error replacing track for', userId, err);
        }
      } else {
        console.warn('No video sender found for user:', userId);
      }
    }
    
    // When user stops sharing screen (via browser dialog or Stop button)
    screenTrack.onended = async () => {
      console.log('Screen track ended, switching back to camera');
      const videoTrack = localStream.getVideoTracks()[0];
      
      if (videoTrack) {
        // Switch back to camera
        document.getElementById('localVideo').srcObject = localStream;
        
        // Restore layout
        const videosGrid = document.getElementById('videosGrid');
        videosGrid.style.display = 'grid';
        videosGrid.style.gridTemplateColumns = 'repeat(auto-fit, minmax(300px, 1fr))';
        videosGrid.style.padding = '15px';
        videosGrid.style.backgroundColor = '';
        
        const localVideoWrapper = document.getElementById('localVideo').parentElement;
        localVideoWrapper.style.display = 'block';
        
        // Show remote videos again
        document.querySelectorAll('[id^="video-wrapper-"]').forEach(wrapper => {
          wrapper.style.display = 'block';
        });
        
        // Stop all screen tracks
        if (screenStream) {
          screenStream.getTracks().forEach(track => track.stop());
          screenStream = null;
        }
        
        for (const [userId, peerConnection] of peerConnections.entries()) {
          const sender = peerConnection.getSenders().find(s => s.track?.kind === 'video');
          if (sender) {
            try {
              await sender.replaceTrack(videoTrack);
              console.log('Restored camera for user:', userId);
            } catch (err) {
              console.error('Error restoring camera for', userId, err);
            }
          }
        }
      }
      isScreenSharing = false;
      document.getElementById('shareScreenBtn').textContent = 'Share Screen';
    };
    
    isScreenSharing = true;
    document.getElementById('shareScreenBtn').textContent = 'Stop Sharing';
    console.log('Screen share started successfully');
  } catch (error) {
    console.error('Error sharing screen:', error);
    if (error.name !== 'NotAllowedError') {
      alert('Error sharing screen: ' + error.message);
    }
  }
}

function showError(message) {
  console.error(message);
  alert(message);
}

// Fullscreen management
function enterFullscreen(videoWrapper) {
  // Create overlay
  const overlay = document.createElement('div');
  overlay.className = 'fullscreen-overlay';
  overlay.id = 'fullscreen-overlay';
  
  // Create exit button
  const exitBtn = document.createElement('button');
  exitBtn.className = 'fullscreen-exit-btn';
  exitBtn.textContent = '✕ Exit Fullscreen';
  exitBtn.onclick = () => exitFullscreen();
  
  // Add keyboard support (ESC key)
  const handleKeyPress = (e) => {
    if (e.key === 'Escape') {
      exitFullscreen();
    }
  };
  document.addEventListener('keydown', handleKeyPress);
  
  // Store reference to handler for cleanup
  exitBtn.dataset.keyHandler = handleKeyPress;
  
  // Add overlay and exit button to body
  document.body.appendChild(overlay);
  document.body.appendChild(exitBtn);
  
  // Move video wrapper to body and make fullscreen
  const originalParent = videoWrapper.parentElement;
  videoWrapper.classList.add('fullscreen');
  document.body.appendChild(videoWrapper);
  
  // Store original state for restoration
  videoWrapper.dataset.originalParent = originalParent.id;
  
  // Exit fullscreen on overlay click
  overlay.addEventListener('click', () => exitFullscreen());
  
  console.log('Entered fullscreen mode for video');
}

function exitFullscreen() {
  const videoWrapper = document.querySelector('.video-wrapper.fullscreen');
  
  if (!videoWrapper) return;
  
  // Get original parent
  const originalParentId = videoWrapper.dataset.originalParent;
  const originalParent = document.getElementById(originalParentId);
  
  // Remove fullscreen class
  videoWrapper.classList.remove('fullscreen');
  
  // Move back to original parent
  if (originalParent) {
    originalParent.appendChild(videoWrapper);
  }
  
  // Remove overlay and exit button
  const overlay = document.getElementById('fullscreen-overlay');
  const exitBtn = document.querySelector('.fullscreen-exit-btn');
  
  if (overlay) {
    overlay.remove();
  }
  if (exitBtn) {
    exitBtn.remove();
  }
  
  console.log('Exited fullscreen mode');
}

function leaveRoom() {
  // Close all peer connections
  peerConnections.forEach(pc => pc.close());
  peerConnections.clear();
  
  // Stop local stream
  if (localStream) {
    localStream.getTracks().forEach(track => track.stop());
  }
  
  // Disconnect socket
  if (socket) {
    socket.disconnect();
  }
  
  // Redirect to discovery page
  window.location.href = '../discovery-web/index.html';
}
