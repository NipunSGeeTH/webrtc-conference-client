import { STATE } from '../core/config.js';
import { renegotiateAllConnections } from '../webrtc/peerConnection.js';
import { checkMediaDevicesSupport } from './mediaUtils.js';

export async function shareVideo() {
  try {
    console.log('📹 Share Video button clicked. isVideoSharing:', STATE.isVideoSharing);
    
    if (STATE.isVideoSharing) {
      await stopVideoSharing();
    } else {
      await startVideoSharing();
    }
  } catch (error) {
    console.error('📹 Error sharing video:', error);
    if (error.name !== 'NotAllowedError') {
      alert('Error sharing video: ' + error.message);
    }
  }
}

async function startVideoSharing() {
  console.log('📹 START video sharing - appearing as virtual user');
  
  try {
    // Check if mediaDevices is available
    checkMediaDevicesSupport();
    
    // Request camera video only (no audio)
    const videoStream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 }
      }
    });
    
    STATE.videoStream = videoStream;
    const videoTrack = STATE.videoStream.getVideoTracks()[0];
    
    console.log('   ✓ Got video stream with', STATE.videoStream.getTracks().length, 'track(s)');
    
    // Create virtual user ID for this video share
    STATE.videoShareUserId = `video-${STATE.socket.id}-${Date.now()}`;
    const videoShareName = `${STATE.username} (Video)`;
    
    console.log('   → Creating virtual user:', STATE.videoShareUserId, videoShareName);
    
    // Import functions dynamically to avoid circular dependencies
    const { addUserToList } = await import('../ui/userListManager.js');
    const { createRemoteVideoElement, addRemoteVideo } = await import('../ui/videoManager.js');
    
    // Create virtual user in participants list
    addUserToList(STATE.videoShareUserId, videoShareName);
    
    // Create video element for virtual user
    createRemoteVideoElement(STATE.videoShareUserId, videoShareName);
    
    // Display local video stream in BOTH places:
    // 1. In the virtual user's video element (for the grid)
    const videoElement = document.getElementById(`video-${STATE.videoShareUserId}`);
    if (videoElement) {
      videoElement.srcObject = STATE.videoStream;
      console.log('   → Attached video stream to virtual user element');
    }
    
    // 2. In the local video area (so you see your own camera)
    const localVideo = document.getElementById('localVideo');
    if (localVideo) {
      localVideo.srcObject = STATE.videoStream;
      console.log('   → Attached video stream to local video area');
    }
    
    // Handle user stopping video via browser UI
    videoTrack.onended = async () => {
      console.log('📹 Video track ended by user (via browser UI)');
      await handleVideoTrackEnded();
    };
    
    // Update state FIRST
    STATE.isVideoSharing = true;
    document.getElementById('shareVideoBtn').textContent = 'Stop Video';
    
    // Register virtual user with server so it persists
    console.log('   → Registering virtual user with server...');
    STATE.socket.emit('virtual-user-join', {
      roomId: STATE.roomId,
      virtualUserId: STATE.videoShareUserId,
      virtualUsername: videoShareName,
      parentUserId: STATE.socket.id
    });
    
    // Wait for server to register virtual user
    console.log('   → Waiting for virtual user to be registered...');
    await new Promise(resolve => setTimeout(resolve, 300));
    
    // Add video track to all peer connections
    console.log('   → Adding video tracks to peer connections...');
    for (const [userId, peerConnection] of STATE.peerConnections.entries()) {
      const sender = peerConnection.getSenders().find(s => s.track?.kind === 'video');
      
      if (sender) {
        // Replace existing video track
        await sender.replaceTrack(videoTrack);
        console.log('     ✓ Replaced video track for user:', userId);
      } else {
        // Add video track as new sender
        peerConnection.addTrack(videoTrack, STATE.videoStream);
        console.log('     ✓ Added video track for user:', userId);
      }
    }
    
    console.log('   → Renegotiating connections with video track...');
    await renegotiateAllConnections();
    
    // Wait for offers to be sent
    console.log('   → Waiting for renegotiation to complete...');
    await new Promise(resolve => setTimeout(resolve, 300));
    
    console.log('📹 Video sharing started ✓');
  } catch (error) {
    console.error('📹 Error starting video share:', error);
    STATE.isVideoSharing = false;
    document.getElementById('shareVideoBtn').textContent = 'Share Video';
    if (error.name !== 'NotAllowedError') {
      throw error;
    }
  }
}

async function stopVideoSharing() {
  console.log('📹 STOP video sharing - removing virtual user');
  
  // Update state immediately
  STATE.isVideoSharing = false;
  
  // Stop all video tracks
  if (STATE.videoStream) {
    const tracks = STATE.videoStream.getTracks();
    console.log('   → Stopping', tracks.length, 'video track(s)');
    tracks.forEach(track => {
      track.stop();
    });
    STATE.videoStream = null;
  }
  
  // CRITICAL: Remove video senders from all peer connections
  console.log('   → Removing video senders from peer connections...');
  for (const [userId, peerConnection] of STATE.peerConnections.entries()) {
    const senders = peerConnection.getSenders();
    
    // Remove all video senders
    for (const sender of senders) {
      if (sender.track?.kind === 'video') {
        console.log('     → Removing video sender for user:', userId);
        await peerConnection.removeTrack(sender);
        console.log('     ✓ Video sender removed for user:', userId);
      }
    }
  }
  
  // Remove virtual user from UI
  if (STATE.videoShareUserId) {
    console.log('   → Removing virtual user:', STATE.videoShareUserId);
    
    const { removeUserFromList } = await import('../ui/userListManager.js');
    const { removeRemoteVideoElement } = await import('../ui/videoManager.js');
    
    removeUserFromList(STATE.videoShareUserId);
    removeRemoteVideoElement(STATE.videoShareUserId);
    
    // Notify server that virtual user is leaving
    console.log('   → Unregistering virtual user from server...');
    STATE.socket.emit('virtual-user-leave', {
      roomId: STATE.roomId,
      virtualUserId: STATE.videoShareUserId,
      virtualUsername: `${STATE.username} (Video)`,
      parentUserId: STATE.socket.id
    });
    
    STATE.videoShareUserId = null;
  }
  
  // Clear local video area
  const localVideo = document.getElementById('localVideo');
  if (localVideo) {
    localVideo.pause();
    localVideo.srcObject = null;
    console.log('   → Cleared local video area');
  }
  
  // Update UI
  document.getElementById('shareVideoBtn').textContent = 'Share Video';
  
  // Notify server
  console.log('   → Broadcasting state change...');
  STATE.socket.emit('state-changed', {
    roomId: STATE.roomId,
    userId: STATE.socket.id,
    username: STATE.username,
    isVideoSharing: false
  });
  
  // Wait a bit for state to propagate
  console.log('   → Waiting for server state update...');
  await new Promise(resolve => setTimeout(resolve, 300));
  
  // Renegotiate to tell peers we have NO video share
  console.log('   → Renegotiating connections (NO VIDEO SHARE)...');
  await renegotiateAllConnections();
  
  console.log('📹 Video sharing stopped ✓');
}

async function handleVideoTrackEnded() {
  console.log('📹 HANDLE video track ended');
  
  // Update state
  STATE.isVideoSharing = false;
  
  // Stop any remaining video tracks
  if (STATE.videoStream) {
    STATE.videoStream.getTracks().forEach(track => {
      track.stop();
    });
    STATE.videoStream = null;
  }
  
  // Remove video senders from all peer connections
  console.log('   → Removing video senders...');
  for (const [userId, peerConnection] of STATE.peerConnections.entries()) {
    const senders = peerConnection.getSenders();
    
    // Remove all video senders
    for (const sender of senders) {
      if (sender.track?.kind === 'video') {
        console.log('     → Removing video sender for user:', userId);
        await peerConnection.removeTrack(sender);
        console.log('     ✓ Video sender removed for user:', userId);
      }
    }
  }
  
  // Remove virtual user from UI
  if (STATE.videoShareUserId) {
    console.log('   → Removing virtual user:', STATE.videoShareUserId);
    
    const { removeUserFromList } = await import('../ui/userListManager.js');
    const { removeRemoteVideoElement } = await import('../ui/videoManager.js');
    
    removeUserFromList(STATE.videoShareUserId);
    removeRemoteVideoElement(STATE.videoShareUserId);
    
    // Notify server that virtual user is leaving
    console.log('   → Unregistering virtual user from server...');
    STATE.socket.emit('virtual-user-leave', {
      roomId: STATE.roomId,
      virtualUserId: STATE.videoShareUserId,
      virtualUsername: `${STATE.username} (Video)`,
      parentUserId: STATE.socket.id
    });
    
    STATE.videoShareUserId = null;
  }
  
  // Clear local video area
  const localVideo = document.getElementById('localVideo');
  if (localVideo) {
    localVideo.pause();
    localVideo.srcObject = null;
    console.log('   → Cleared local video area');
  }
  
  // Update UI
  document.getElementById('shareVideoBtn').textContent = 'Share Video';
  
  // Notify server
  console.log('   → Broadcasting state change...');
  STATE.socket.emit('state-changed', {
    roomId: STATE.roomId,
    userId: STATE.socket.id,
    username: STATE.username,
    isVideoSharing: false
  });
  
  // Wait a bit for state to propagate
  console.log('   → Waiting for server state update...');
  await new Promise(resolve => setTimeout(resolve, 300));
  
  // Renegotiate (NO VIDEO SHARE)
  console.log('   → Renegotiating (NO VIDEO SHARE)...');
  await renegotiateAllConnections();
  
  console.log('📹 Video ended ✓');
}
