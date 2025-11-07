const SERVER_URL = 'http://localhost:3000';

let socket = null;
let localStream = null;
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
  await initializeMedia();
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
    
    // Create offer for new user
    if (localStream) {
      createAndSendOffer(data.userId);
    }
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
    alert('Cannot access camera/microphone: ' + error.message);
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
  
  // Add local stream tracks
  if (localStream) {
    localStream.getTracks().forEach(track => {
      peerConnection.addTrack(track, localStream);
    });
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
    console.log('Received remote track from', userId);
    addRemoteVideo(userId, event.streams[0], userName);
  };
  
  // Handle connection state changes
  peerConnection.onconnectionstatechange = () => {
    console.log(`Connection state with ${userId}:`, peerConnection.connectionState);
  };
  
  peerConnections.set(userId, peerConnection);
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
  }
  
  const video = document.getElementById(`video-${userId}`);
  video.srcObject = stream;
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
    const screenStream = await navigator.mediaDevices.getDisplayMedia({
      video: { cursor: 'always' },
      audio: false
    });
    
    const screenTrack = screenStream.getVideoTracks()[0];
    const sender = Array.from(peerConnections.values())[0]
      ?.getSenders()
      .find(s => s.track?.kind === 'video');
    
    if (sender) {
      await sender.replaceTrack(screenTrack);
      
      screenTrack.onended = async () => {
        const videoTrack = localStream.getVideoTracks()[0];
        await sender.replaceTrack(videoTrack);
      };
      
      isScreenSharing = true;
      document.getElementById('shareScreenBtn').textContent = 'Stop Sharing';
    }
  } catch (error) {
    console.error('Error sharing screen:', error);
  }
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
