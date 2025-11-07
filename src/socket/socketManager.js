import { STATE, CONFIG } from '../core/config.js';
import { createPeerConnection } from '../webrtc/peerConnection.js';
import { addUserToList, removeUserFromList, updateUserCount, addRemoteVideoPlaceholder, removeRemoteVideo } from '../ui/userListManager.js';

// Socket initialization
export function initializeSocket() {
  STATE.socket = io(CONFIG.SERVER_URL);

  STATE.socket.on('connect', () => {
    console.log('Connected to signaling server');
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
  STATE.socket.emit('join-room', {
    roomId: STATE.roomId,
    username: STATE.username
  });
}

function handleRoomJoined(data) {
  console.log('Successfully joined room:', data);
  document.getElementById('roomName').textContent = data.roomName;
  updateUserCount(data.totalUsers);
  
  data.existingUsers.forEach(user => {
    addUserToList(user.id, user.username);
    addRemoteVideoPlaceholder(user.id, user.username);
  });
  
  if (data.screenSharers && data.screenSharers.length > 0) {
    console.log('Screen sharing detected from:', data.screenSharers);
    setTimeout(() => {
      data.screenSharers.forEach(screenSharerId => {
        STATE.socket.emit('request-renegotiation', {
          targetUserId: screenSharerId,
          requesterUsername: STATE.username
        });
      });
    }, 500);
  }
}

function handleUserJoined(data) {
  console.log('User joined:', data);
  addUserToList(data.userId, data.username);
  updateUserCount(data.totalUsers);
  addRemoteVideoPlaceholder(data.userId, data.username);
  
  setTimeout(async () => {
    const peerConnection = createPeerConnection(data.userId, data.username);
    
    try {
      const offer = await peerConnection.createOffer();
      await peerConnection.setLocalDescription(offer);
      
      STATE.socket.emit('offer', {
        targetUserId: data.userId,
        offer: peerConnection.localDescription
      });
      console.log('Sent offer to new user:', data.username);
    } catch (err) {
      console.error('Error creating offer for new user:', err);
    }
  }, 100);
}

function handleUserLeft(data) {
  console.log('User left:', data);
  removeUserFromList(data.userId);
  updateUserCount(data.totalUsers);
  
  if (STATE.peerConnections.has(data.userId)) {
    STATE.peerConnections.get(data.userId).close();
    STATE.peerConnections.delete(data.userId);
    removeRemoteVideo(data.userId);
  }
}

async function handleOffer(data) {
  console.log('Received offer from:', data.offererId);
  
  if (!STATE.peerConnections.has(data.offererId)) {
    createPeerConnection(data.offererId, data.offererUsername);
  }
  
  const peerConnection = STATE.peerConnections.get(data.offererId);
  await peerConnection.setRemoteDescription(new RTCSessionDescription(data.offer));
  
  const answer = await peerConnection.createAnswer();
  await peerConnection.setLocalDescription(answer);
  
  STATE.socket.emit('answer', {
    targetUserId: data.offererId,
    answer: peerConnection.localDescription
  });
  
  if (STATE.isScreenSharing) {
    console.log('Immediately renegotiating with new user:', data.offererUsername);
    setTimeout(async () => {
      try {
        const renegotiateOffer = await peerConnection.createOffer({ iceRestart: false });
        await peerConnection.setLocalDescription(renegotiateOffer);
        
        STATE.socket.emit('offer', {
          targetUserId: data.offererId,
          offer: peerConnection.localDescription
        });
        console.log('Sent immediate renegotiation offer to:', data.offererId);
      } catch (err) {
        console.error('Error sending immediate renegotiation offer:', err);
      }
    }, 300);
  }
}

async function handleAnswer(data) {
  console.log('Received answer from:', data.answererId);
  
  if (STATE.peerConnections.has(data.answererId)) {
    const peerConnection = STATE.peerConnections.get(data.answererId);
    await peerConnection.setRemoteDescription(new RTCSessionDescription(data.answer));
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
  console.log('Disconnected from signaling server');
}

function handleSocketError(error) {
  console.error('Socket error:', error);
  alert('Connection error: ' + error);
}

function handleUserStateUpdated(data) {
  console.log('User state updated:', data.username, '- screen share:', data.isScreenSharing);
  
  if (STATE.peerConnections.has(data.userId)) {
    console.log('Requesting renegotiation from:', data.username);
    STATE.socket.emit('request-renegotiation', {
      targetUserId: data.userId,
      requesterUsername: STATE.username
    });
  }
}

async function handleRenegotiationRequest(data) {
  console.log('Renegotiation requested by:', data.requesterUsername);
  
  const peerConnection = STATE.peerConnections.get(data.targetUserId);
  if (!peerConnection) {
    console.warn('No peer connection found for user:', data.targetUserId);
    return;
  }
  
  try {
    const offer = await peerConnection.createOffer({ iceRestart: false });
    await peerConnection.setLocalDescription(offer);
    
    STATE.socket.emit('offer', {
      targetUserId: data.targetUserId,
      offer: peerConnection.localDescription
    });
    console.log('Sent renegotiation offer to:', data.targetUserId);
  } catch (err) {
    console.error('Error renegotiating:', err);
  }
}
