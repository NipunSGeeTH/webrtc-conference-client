import { STATE, CONFIG } from '../core/config.js';
import { createPeerConnection } from '../webrtc/peerConnection.js';
import { addUserToList, removeUserFromList, updateUserCount } from '../ui/userListManager.js';
import { createRemoteVideoElement, removeRemoteVideoElement } from '../ui/videoManager.js';

// Socket initialization
export function initializeSocket() {
  STATE.socket = io(CONFIG.SERVER_URL);

  STATE.socket.on('connect', () => {
    console.log('🔌 Socket CONNECTED to signaling server');
    joinRoom();
  });

  STATE.socket.on('room-joined', handleRoomJoined);
  STATE.socket.on('user-joined', handleUserJoined);
  STATE.socket.on('user-left', handleUserLeft);
  STATE.socket.on('offer', handleOffer);
  STATE.socket.on('answer', handleAnswer);
  STATE.socket.on('ice-candidate', handleIceCandidate);
  STATE.socket.on('disconnect', handleDisconnect);
  STATE.socket.on('error', handleSocketError);
  STATE.socket.on('user-state-updated', handleUserStateUpdated);
  STATE.socket.on('request-renegotiation', handleRenegotiationRequest);
}

export function joinRoom() {
  console.log('📨 JOIN room:', STATE.roomId);
  STATE.socket.emit('join-room', {
    roomId: STATE.roomId,
    username: STATE.username
  });
}

function handleRoomJoined(data) {
  console.log('✅ ROOM JOINED:', data.roomName, 'users:', data.totalUsers);
  
  document.getElementById('roomName').textContent = data.roomName;
  updateUserCount(data.totalUsers);
  
  // Create video elements for all existing users FIRST
  console.log('   → Creating video elements for', data.existingUsers.length, 'existing users');
  data.existingUsers.forEach(user => {
    addUserToList(user.id, user.username);
    createRemoteVideoElement(user.id, user.username);
  });
  
  // If there are active screen sharers, request their stream
  if (data.screenSharers && data.screenSharers.length > 0) {
    console.log('   → Screen sharers detected:', data.screenSharers.length);
    
    setTimeout(() => {
      data.screenSharers.forEach(screenSharerId => {
        console.log('   → Requesting renegotiation from screen sharer:', screenSharerId);
        STATE.socket.emit('request-renegotiation', {
          targetUserId: screenSharerId,
          requesterUsername: STATE.username
        });
      });
    }, 300);
  }
}

function handleUserJoined(data) {
  console.log('👤 USER JOINED:', data.username, 'userId:', data.userId);
  
  // Add to UI
  addUserToList(data.userId, data.username);
  updateUserCount(data.totalUsers);
  
  // Create video element FIRST (important!)
  console.log('   → Creating video element for incoming user...');
  createRemoteVideoElement(data.userId, data.username);
  
  // Then create peer connection and send offer
  // Use a small delay to ensure video element is in DOM
  setTimeout(async () => {
    console.log('   → Creating peer connection...');
    const peerConnection = createPeerConnection(data.userId, data.username);
    
    try {
      console.log('   → Creating and sending offer...');
      const offer = await peerConnection.createOffer();
      await peerConnection.setLocalDescription(offer);
      
      STATE.socket.emit('offer', {
        targetUserId: data.userId,
        offer: peerConnection.localDescription
      });
      console.log('   ✓ Offer sent to:', data.username);
    } catch (err) {
      console.error('   ✗ Error creating offer:', err);
    }
  }, 150);
}

function handleUserLeft(data) {
  console.log('👤 USER LEFT:', data.username, 'userId:', data.userId);
  
  // Remove from UI
  removeUserFromList(data.userId);
  updateUserCount(data.totalUsers);
  
  // Remove video element
  removeRemoteVideoElement(data.userId);
  
  // Close peer connection
  if (STATE.peerConnections.has(data.userId)) {
    STATE.peerConnections.get(data.userId).close();
    STATE.peerConnections.delete(data.userId);
    console.log('   ✓ Peer connection closed');
  }
}

async function handleOffer(data) {
  console.log('📨 OFFER received from:', data.offererUsername, 'userId:', data.offererId);
  
  // Ensure peer connection exists
  if (!STATE.peerConnections.has(data.offererId)) {
    console.log('   → No peer connection, creating one...');
    createPeerConnection(data.offererId, data.offererUsername);
  }
  
  const peerConnection = STATE.peerConnections.get(data.offererId);
  
  try {
    // Set remote description
    console.log('   → Setting remote description...');
    await peerConnection.setRemoteDescription(new RTCSessionDescription(data.offer));
    
    // Check if offer has video
    const videoDescription = data.offer.sdp.includes('m=video');
    console.log('   → Offer has video stream:', videoDescription);
    
    // Create and send answer
    console.log('   → Creating answer...');
    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);
    
    STATE.socket.emit('answer', {
      targetUserId: data.offererId,
      answer: peerConnection.localDescription,
      offererUsername: data.offererUsername
    });
    console.log('   ✓ Answer sent');
    
    // If offer has no video, clear the video display
    if (!videoDescription) {
      console.log('   → No video in offer, clearing display...');
      // Use a small delay to let the answer be processed first
      setTimeout(() => {
        import('../ui/videoManager.js').then(mod => {
          mod.clearRemoteVideo(data.offererId, data.offererUsername);
        });
      }, 100);
    }
  } catch (err) {
    console.error('   ✗ Error handling offer:', err);
  }
}

async function handleAnswer(data) {
  console.log('📨 ANSWER received from:', data.answererId);
  
  if (STATE.peerConnections.has(data.answererId)) {
    const peerConnection = STATE.peerConnections.get(data.answererId);
    
    try {
      console.log('   → Setting remote description...');
      await peerConnection.setRemoteDescription(new RTCSessionDescription(data.answer));
      console.log('   ✓ Remote description set');
      
      // Check receivers to see if they have video tracks
      console.log('   → Checking receivers for video tracks...');
      const receivers = peerConnection.getReceivers();
      const videoReceivers = receivers.filter(r => r.track?.kind === 'video');
      console.log('     → Video receivers:', videoReceivers.length);
      
      // If no video receivers, clear the video display
      if (videoReceivers.length === 0) {
        console.log('   → No video tracks after renegotiation, clearing display...');
        import('../ui/videoManager.js').then(mod => {
          mod.clearRemoteVideo(data.answererId, 'Unknown');
        });
      }
    } catch (err) {
      console.error('   ✗ Error setting remote description:', err);
    }
  } else {
    console.warn('   ✗ No peer connection for user:', data.answererId);
  }
}

async function handleIceCandidate(data) {
  if (STATE.peerConnections.has(data.fromUserId)) {
    const peerConnection = STATE.peerConnections.get(data.fromUserId);
    try {
      await peerConnection.addIceCandidate(new RTCIceCandidate(data.candidate));
    } catch (error) {
      console.error('Error adding ICE candidate:', error);
    }
  }
}

function handleDisconnect() {
  console.log('🔌 Socket DISCONNECTED');
}

function handleSocketError(error) {
  console.error('🔌 Socket ERROR:', error);
  alert('Connection error: ' + error);
}

function handleUserStateUpdated(data) {
  console.log('📢 STATE UPDATE from:', data.username);
  console.log('   → isScreenSharing:', data.isScreenSharing);
  
  // When someone changes their screen sharing state, they should send us a new offer
  // So we request renegotiation
  if (STATE.peerConnections.has(data.userId)) {
    console.log('   → Requesting renegotiation...');
    STATE.socket.emit('request-renegotiation', {
      targetUserId: data.userId,
      requesterUsername: STATE.username
    });
  }
}

async function handleRenegotiationRequest(data) {
  console.log('🔄 RENEGOTIATION REQUEST from:', data.requesterUsername, 'userId:', data.targetUserId);
  
  const peerConnection = STATE.peerConnections.get(data.targetUserId);
  if (!peerConnection) {
    console.warn('   ✗ No peer connection found for:', data.targetUserId);
    return;
  }
  
  try {
    console.log('   → Creating offer with current stream state...');
    const offer = await peerConnection.createOffer({ iceRestart: false });
    await peerConnection.setLocalDescription(offer);
    
    STATE.socket.emit('offer', {
      targetUserId: data.targetUserId,
      offer: peerConnection.localDescription
    });
    console.log('   ✓ Renegotiation offer sent');
  } catch (err) {
    console.error('   ✗ Error creating renegotiation offer:', err);
  }
}
