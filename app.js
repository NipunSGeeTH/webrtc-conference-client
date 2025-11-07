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
  
  // Initialize media BEFORE connecting to socket
  // This ensures we have tracks ready before joining the room
  await initializeMedia().catch(err => {
    console.error('Media initialization failed, continuing anyway:', err);
  });
  
  // Now connect to socket and join room
  initializeSocket();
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
    
    // Add all existing users to list and create video placeholders for them
    data.existingUsers.forEach(user => {
      addUserToList(user.id, user.username);
      // Create placeholder video tiles for all existing users
      addRemoteVideoPlaceholder(user.id, user.username);
    });
    
    // If anyone is already screen sharing, request them to send new offer (with slight delay)
    if (data.screenSharers && data.screenSharers.length > 0) {
      console.log('Screen sharing detected from:', data.screenSharers);
      setTimeout(() => {
        data.screenSharers.forEach(screenSharerId => {
          socket.emit('request-renegotiation', {
            targetUserId: screenSharerId,
            requesterUsername: username
          });
        });
      }, 500);
    }
  });

  socket.on('user-joined', (data) => {
    console.log('User joined:', data);
    addUserToList(data.userId, data.username);
    updateUserCount(data.totalUsers);
    
    // IMPORTANT: Add video tile to grid IMMEDIATELY, even before peer connection
    // This ensures all users appear in the grid regardless of media state
    addRemoteVideoPlaceholder(data.userId, data.username);
    
    // Create peer connection and send offer to new user
    // This is received by everyone EXCEPT the new user
    // So the new user will receive this offer and send answer back
    setTimeout(async () => {
      const peerConnection = createPeerConnection(data.userId, data.username);
      
      try {
        const offer = await peerConnection.createOffer();
        await peerConnection.setLocalDescription(offer);
        
        socket.emit('offer', {
          targetUserId: data.userId,
          offer: peerConnection.localDescription
        });
        console.log('Sent offer to new user:', data.username, 'Screen sharing active:', isScreenSharing);
      } catch (err) {
        console.error('Error creating offer for new user:', err);
      }
    }, 100);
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
    console.log('Received offer from:', data.offererId, 'offerer username:', data.offererUsername);
    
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
    
    // After receiving offer and setting remote description, update remote video display
    // This ensures track changes are reflected immediately
    setTimeout(() => {
      const receivers = peerConnection.getReceivers();
      receivers.forEach(receiver => {
        if (receiver.track && receiver.track.kind === 'video') {
          updateRemoteVideoDisplay(data.offererId, data.offererUsername);
        }
      });
    }, 200);
    
    // If we're currently screen sharing or have video enabled, immediately renegotiate back
    // This ensures new users see our screen/video immediately instead of frozen frames
    if (isScreenSharing || videoEnabled) {
      console.log('Immediately renegotiating with new/rejoining user:', data.offererUsername);
      setTimeout(async () => {
        try {
          const renegotiateOffer = await peerConnection.createOffer({ iceRestart: false });
          await peerConnection.setLocalDescription(renegotiateOffer);
          
          socket.emit('offer', {
            targetUserId: data.offererId,
            offer: peerConnection.localDescription
          });
          console.log('Sent immediate renegotiation offer to:', data.offererId);
        } catch (err) {
          console.error('Error sending immediate renegotiation offer:', err);
        }
      }, 300);
    }
  });

  socket.on('answer', async (data) => {
    console.log('Received answer from:', data.answererId);
    
    if (peerConnections.has(data.answererId)) {
      const peerConnection = peerConnections.get(data.answererId);
      await peerConnection.setRemoteDescription(new RTCSessionDescription(data.answer));
      
      // After setting remote description, update remote video displays
      // This ensures any track changes are reflected immediately
      setTimeout(() => {
        const receivers = peerConnection.getReceivers();
        receivers.forEach(receiver => {
          if (receiver.track && receiver.track.kind === 'video') {
            updateRemoteVideoDisplay(data.answererId, 'Remote User');
          }
        });
      }, 200);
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

  // Listen for user state updates (audio/video/screen share changes)
  socket.on('user-state-updated', (data) => {
    console.log('User state updated:', data.username, '- screen share:', data.isScreenSharing, 'video:', data.videoEnabled, 'audio:', data.audioEnabled);
    
    // When someone starts/stops screen sharing, request them to send us new offer
    if (peerConnections.has(data.userId)) {
      console.log('Requesting renegotiation from:', data.username);
      // Send a request for them to renegotiate
      socket.emit('request-renegotiation', {
        targetUserId: data.userId,
        requesterUsername: username
      });
    }
  });

  socket.on('request-renegotiation', async (data) => {
    console.log('Renegotiation requested by:', data.requesterUsername, '(ID: ' + data.targetUserId + ')');
    
    // Get the peer connection for the requester
    const peerConnection = peerConnections.get(data.targetUserId);
    if (!peerConnection) {
      console.warn('No peer connection found for user:', data.targetUserId);
      return;
    }
    
    try {
      // Create new offer with current stream state
      const offer = await peerConnection.createOffer({ iceRestart: false });
      await peerConnection.setLocalDescription(offer);
      
      socket.emit('offer', {
        targetUserId: data.targetUserId,
        offer: peerConnection.localDescription
      });
      console.log('Sent renegotiation offer to:', data.targetUserId);
    } catch (err) {
      console.error('Error renegotiating:', err);
    }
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
      if (track) {
        peerConnection.addTrack(track, streamToUse);
        console.log(`✓ Track ${index}: ${track.kind}, enabled: ${track.enabled}, id: ${track.id}`);
      } else {
        console.warn(`⚠️ Track ${index} is null`);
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
    
    // When track is added/changed
    if (event.track.kind === 'video') {
      // Listen for track end event
      event.track.onended = () => {
        console.log('Video track ended for', userName);
        updateRemoteVideoDisplay(userId, userName);
      };
      
      // Also listen for mute/unmute events
      event.track.onmute = () => {
        console.log('Video track muted for', userName);
        updateRemoteVideoDisplay(userId, userName);
      };
      
      event.track.onunmute = () => {
        console.log('Video track unmuted for', userName);
        updateRemoteVideoDisplay(userId, userName);
      };
    }
    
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

function addRemoteVideoPlaceholder(userId, userName) {
  console.log('addRemoteVideoPlaceholder called for', userName);
  
  // Check if placeholder already exists
  let videoWrapper = document.getElementById(`video-wrapper-${userId}`);
  
  if (!videoWrapper) {
    videoWrapper = document.createElement('div');
    videoWrapper.id = `video-wrapper-${userId}`;
    videoWrapper.className = 'video-wrapper remote-video-placeholder';
    
    const video = document.createElement('video');
    video.id = `video-${userId}`;
    video.autoplay = true;
    video.playsinline = true;
    
    const label = document.createElement('div');
    label.className = 'video-label';
    label.textContent = userName || 'Remote User';
    
    // Add placeholder overlay for users without video
    const placeholder = document.createElement('div');
    placeholder.id = `placeholder-${userId}`;
    placeholder.className = 'video-placeholder-overlay';
    placeholder.innerHTML = `<div class="placeholder-content"><span>${userName}</span><div class="placeholder-spinner"></div></div>`;
    
    videoWrapper.appendChild(video);
    videoWrapper.appendChild(placeholder);
    videoWrapper.appendChild(label);
    document.getElementById('videosGrid').appendChild(videoWrapper);
    console.log('Created video placeholder for', userName);
    
    // Add fullscreen click listener
    videoWrapper.addEventListener('click', () => enterFullscreen(videoWrapper));
  }
}

function addRemoteVideo(userId, stream, userName) {
  console.log('addRemoteVideo called for', userName, '- stream tracks:', stream ? stream.getTracks().map(t => `${t.kind}(${t.enabled?'enabled':'disabled'})`).join(', ') : 'null');
  
  let videoWrapper = document.getElementById(`video-wrapper-${userId}`);
  
  // If placeholder doesn't exist, create it first
  if (!videoWrapper) {
    addRemoteVideoPlaceholder(userId, userName);
    videoWrapper = document.getElementById(`video-wrapper-${userId}`);
  }
  
  const video = document.getElementById(`video-${userId}`);
  const placeholder = document.getElementById(`placeholder-${userId}`);
  
  // Check if stream has video tracks that are enabled
  const videoTracks = stream ? stream.getVideoTracks() : [];
  const hasEnabledVideoTracks = videoTracks.length > 0 && videoTracks.some(t => t.enabled);
  
  if (hasEnabledVideoTracks) {
    // There are enabled video tracks, set the stream and hide placeholder
    video.srcObject = stream;
    
    if (placeholder) {
      // Hide placeholder once video has data
      video.onloadedmetadata = () => {
        placeholder.style.display = 'none';
        console.log('Video loaded for', userName, '- hiding placeholder');
      };
      
      // Fallback: hide placeholder after 2 seconds
      setTimeout(() => {
        if (placeholder && placeholder.style.display !== 'none') {
          console.log('Hiding placeholder for', userName, 'via timeout');
          placeholder.style.display = 'none';
        }
      }, 2000);
    }
  } else {
    // No enabled video tracks, clear video and show placeholder
    video.srcObject = null;
    if (placeholder) {
      placeholder.style.display = 'block';
      console.log('No enabled video tracks for', userName, '(total tracks:', videoTracks.length, ') - showing placeholder');
    }
  }
  
  // Debug: check if video is playing
  setTimeout(() => {
    if (video && video.srcObject) {
      const tracks = video.srcObject.getTracks();
      const videoTracks = video.srcObject.getVideoTracks();
      console.log(`Video for ${userName}:`, {
        hasStream: !!video.srcObject,
        totalTracks: tracks.length,
        videoTracks: videoTracks.length,
        videoEnabled: videoTracks.some(t => t.enabled),
        videoReady: video.readyState,
        networkState: video.networkState
      });
    }
  }, 1000);
}

function updateRemoteVideoDisplay(userId, userName) {
  // Called when a track ends or mute state changes
  const video = document.getElementById(`video-${userId}`);
  const placeholder = document.getElementById(`placeholder-${userId}`);
  
  if (video && video.srcObject) {
    const videoTracks = video.srcObject.getVideoTracks();
    
    // Check if there are enabled video tracks
    const hasEnabledVideoTracks = videoTracks.some(track => track.enabled && track.readyState === 'live');
    
    if (videoTracks.length === 0 || !hasEnabledVideoTracks) {
      // No video tracks or all tracks are disabled/ended, clear and show placeholder
      console.log('No enabled video tracks for', userName, '- showing placeholder');
      console.log('Track count:', videoTracks.length, 'Enabled:', videoTracks.filter(t => t.enabled).length);
      
      video.srcObject = null;
      if (placeholder) {
        placeholder.style.display = 'block';
        console.log('Video track ended/disabled for', userName, '- showing placeholder');
      }
    } else {
      // Has enabled video tracks
      if (placeholder) {
        placeholder.style.display = 'none';
        console.log('Video track enabled for', userName, '- hiding placeholder');
      }
    }
  }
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
  
  // Broadcast audio state change to all users in room
  socket.emit('state-changed', {
    roomId: roomId,
    userId: socket.id,
    username: username,
    audioEnabled: audioEnabled,
    videoEnabled: videoEnabled,
    isScreenSharing: isScreenSharing
  });
  
  // Renegotiate all peer connections to send updated tracks
  renegotiateAllConnections();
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
  
  // Broadcast video state change to all users in room
  socket.emit('state-changed', {
    roomId: roomId,
    userId: socket.id,
    username: username,
    audioEnabled: audioEnabled,
    videoEnabled: videoEnabled,
    isScreenSharing: isScreenSharing
  });
  
  // Renegotiate all peer connections to send updated tracks
  renegotiateAllConnections();
}

// Renegotiate all peer connections
async function renegotiateAllConnections() {
  for (const [userId, peerConnection] of peerConnections.entries()) {
    try {
      const offer = await peerConnection.createOffer({ iceRestart: false });
      await peerConnection.setLocalDescription(offer);
      
      socket.emit('offer', {
        targetUserId: userId,
        offer: peerConnection.localDescription
      });
      console.log('Sent renegotiation offer to:', userId);
    } catch (err) {
      console.error('Error renegotiating with user:', userId, err);
    }
  }
  
  // After renegotiation, update remote video displays in case tracks changed
  // This helps when video/screen share state changes
  setTimeout(() => {
    peerConnections.forEach((peerConnection, userId) => {
      const receivers = peerConnection.getReceivers();
      receivers.forEach(receiver => {
        if (receiver.track && receiver.track.kind === 'video') {
          // Get the video element to find the user name
          const usersList = document.getElementById('usersList');
          let userName = 'Remote User';
          const userItem = usersList.querySelector(`[id="user-item-${userId}"]`);
          if (userItem) {
            userName = userItem.querySelector('span:last-child')?.textContent || 'Remote User';
          }
          
          // Update the remote video display based on current track state
          updateRemoteVideoDisplay(userId, userName);
        }
      });
    });
  }, 100);
}

async function shareScreen() {
  try {
    console.log('Share screen clicked. isScreenSharing:', isScreenSharing);
    console.log('Active peer connections:', peerConnections.size);
    
    if (isScreenSharing) {
      // Stop screen sharing - go back to camera
      console.log('Stopping screen share, switching back to camera');
      
      // Stop all screen tracks
      if (screenStream) {
        screenStream.getTracks().forEach(track => track.stop());
        screenStream = null;
      }
      
      const videoTrack = localStream ? localStream.getVideoTracks()[0] : null;
      
      if (videoTrack) {
        // Update local video display
        document.getElementById('localVideo').srcObject = localStream;
        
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
      } else {
        console.log('No camera available, just stopping screen share');
        // Clear local video display
        document.getElementById('localVideo').srcObject = null;
        
        // Even without camera, we need to remove the screen track from all connections
        for (const [userId, peerConnection] of peerConnections.entries()) {
          const sender = peerConnection.getSenders().find(s => s.track?.kind === 'video');
          if (sender) {
            try {
              await sender.replaceTrack(null);
              console.log('Removed video track for user:', userId);
            } catch (err) {
              console.error('Error removing track for', userId, err);
            }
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
      
      // Broadcast screen share state change
      socket.emit('state-changed', {
        roomId: roomId,
        userId: socket.id,
        username: username,
        audioEnabled: audioEnabled,
        videoEnabled: videoEnabled,
        isScreenSharing: isScreenSharing
      });
      
      // Renegotiate all peer connections
      renegotiateAllConnections();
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
    
    // Set up handler for when user stops sharing screen (via browser dialog or Stop button)
    screenTrack.onended = async () => {
      console.log('Screen track ended, switching back to camera');
      const videoTrack = localStream ? localStream.getVideoTracks()[0] : null;
      
      if (videoTrack) {
        // Switch back to camera
        document.getElementById('localVideo').srcObject = localStream;
      } else {
        // Clear local video if no camera
        document.getElementById('localVideo').srcObject = null;
      }
      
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
      
      // Replace tracks back to camera or remove them
      const trackReplacementPromises = [];
      if (videoTrack) {
        for (const [userId, peerConnection] of peerConnections.entries()) {
          const sender = peerConnection.getSenders().find(s => s.track?.kind === 'video');
          if (sender) {
            trackReplacementPromises.push(
              sender.replaceTrack(videoTrack)
                .then(() => {
                  console.log('Restored camera for user:', userId);
                })
                .catch(err => {
                  console.error('Error restoring camera for', userId, err);
                })
            );
          }
        }
      } else {
        // Remove video tracks if no camera
        for (const [userId, peerConnection] of peerConnections.entries()) {
          const sender = peerConnection.getSenders().find(s => s.track?.kind === 'video');
          if (sender) {
            trackReplacementPromises.push(
              sender.replaceTrack(null)
                .then(() => {
                  console.log('Removed video track for user:', userId);
                })
                .catch(err => {
                  console.error('Error removing track for', userId, err);
                })
            );
          }
        }
      }
      
      // Wait for all replacements
      await Promise.all(trackReplacementPromises);
      
      isScreenSharing = false;
      document.getElementById('shareScreenBtn').textContent = 'Share Screen';
      
      // Renegotiate to notify others
      await renegotiateAllConnections();
    };
    
    // Replace video track for ALL peer connections
    console.log('Updating', peerConnections.size, 'peer connections');
    const trackReplacementPromises = [];
    
    for (const [userId, peerConnection] of peerConnections.entries()) {
      console.log('Checking peer connection for user:', userId);
      const senders = peerConnection.getSenders();
      console.log('Senders for this connection:', senders.length);
      
      const sender = senders.find(s => s.track?.kind === 'video');
      if (sender) {
        trackReplacementPromises.push(
          sender.replaceTrack(screenTrack)
            .then(() => {
              console.log('Successfully replaced track for user:', userId);
            })
            .catch(err => {
              console.error('Error replacing track for', userId, err);
            })
        );
      } else {
        // No video sender exists, so add the screen track as a new sender
        trackReplacementPromises.push(
          Promise.resolve()
            .then(() => {
              peerConnection.addTrack(screenTrack, screenStream);
              console.log('Added screen track as new sender for user:', userId);
            })
            .catch(err => {
              console.error('Error adding screen track for', userId, err);
            })
        );
      }
    }
    
    // Wait for all track replacements to complete
    await Promise.all(trackReplacementPromises);
    console.log('All track replacements completed');
    
    isScreenSharing = true;
    document.getElementById('shareScreenBtn').textContent = 'Stop Sharing';
    console.log('Screen share started successfully');
    
    // Broadcast screen share state change
    socket.emit('state-changed', {
      roomId: roomId,
      userId: socket.id,
      username: username,
      audioEnabled: audioEnabled,
      videoEnabled: videoEnabled,
      isScreenSharing: isScreenSharing
    });
    
    // NOW renegotiate with all tracks in place
    await renegotiateAllConnections();
    console.log('Renegotiation completed, all users should see screen share now');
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
