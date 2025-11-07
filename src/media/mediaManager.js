import { STATE } from '../core/config.js';
import { renegotiateAllConnections } from '../webrtc/peerConnection.js';

export async function shareScreen() {
  try {
    console.log('📺 Share Screen button clicked. isScreenSharing:', STATE.isScreenSharing);
    
    if (STATE.isScreenSharing) {
      await stopScreenSharing();
    } else {
      await startScreenSharing();
    }
  } catch (error) {
    console.error('📺 Error sharing screen:', error);
    if (error.name !== 'NotAllowedError') {
      alert('Error sharing screen: ' + error.message);
    }
  }
}

export async function shareAudio() {
  try {
    console.log('🎙️  Share Audio button clicked. isAudioSharing:', STATE.isAudioSharing);
    
    if (STATE.isAudioSharing) {
      await stopAudioSharing();
    } else {
      await startAudioSharing();
    }
  } catch (error) {
    console.error('🎙️  Error sharing audio:', error);
    if (error.name !== 'NotAllowedError') {
      alert('Error sharing audio: ' + error.message);
    }
  }
}

async function startScreenSharing() {
  console.log('📺 START screen sharing');
  
  try {
    // Request screen + system audio
    const displayStream = await navigator.mediaDevices.getDisplayMedia({
      video: { cursor: 'always' },
      audio: true
    });
    
    STATE.screenStream = displayStream;
    const screenTrack = STATE.screenStream.getVideoTracks()[0];
    
    console.log('   ✓ Got screen stream with', STATE.screenStream.getTracks().length, 'track(s)');
    
    // Show on local video
    document.getElementById('localVideo').srcObject = STATE.screenStream;
    const localVideoWrapper = document.getElementById('localVideo').parentElement;
    localVideoWrapper.style.display = 'block';
    
    // Handle user stopping screen share via browser UI
    screenTrack.onended = async () => {
      console.log('📺 Screen track ended by user (via browser UI)');
      await handleScreenTrackEnded();
    };
    
    // Update state FIRST
    STATE.isScreenSharing = true;
    document.getElementById('shareScreenBtn').textContent = 'Stop Sharing';
    
    // Notify server of state change
    console.log('   → Broadcasting state change to server...');
    STATE.socket.emit('state-changed', {
      roomId: STATE.roomId,
      userId: STATE.socket.id,
      username: STATE.username,
      isScreenSharing: true
    });
    
    // CRITICAL: Wait a bit for server to process state change
    console.log('   → Waiting for server state update...');
    await new Promise(resolve => setTimeout(resolve, 200));
    
    // Replace video track in all peer connections
    console.log('   → Updating peer connections with screen tracks...');
    for (const [userId, peerConnection] of STATE.peerConnections.entries()) {
      const sender = peerConnection.getSenders().find(s => s.track?.kind === 'video');
      
      if (sender) {
        // Replace existing video track
        await sender.replaceTrack(screenTrack);
        console.log('     ✓ Replaced track for user:', userId);
      } else {
        // Add video track as new sender
        peerConnection.addTrack(screenTrack, STATE.screenStream);
        console.log('     ✓ Added screen track for user:', userId);
      }
    }
    
    console.log('   → Renegotiating connections with screen track...');
    await renegotiateAllConnections();
    
    // Wait for offers to be sent
    console.log('   → Waiting for renegotiation to complete...');
    await new Promise(resolve => setTimeout(resolve, 300));
    
    console.log('📺 Screen sharing started ✓');
  } catch (error) {
    console.error('📺 Error starting screen share:', error);
    STATE.isScreenSharing = false;
    document.getElementById('shareScreenBtn').textContent = 'Share Screen';
    if (error.name !== 'NotAllowedError') {
      throw error;
    }
  }
}

async function stopScreenSharing() {
  console.log('📺 STOP screen sharing');
  
  // Update state immediately
  STATE.isScreenSharing = false;
  
  // Stop all screen tracks
  if (STATE.screenStream) {
    const tracks = STATE.screenStream.getTracks();
    console.log('   → Stopping', tracks.length, 'screen track(s)');
    tracks.forEach(track => {
      track.stop();
    });
    STATE.screenStream = null;
  }
  
  // Clear local video
  const localVideo = document.getElementById('localVideo');
  localVideo.pause();
  localVideo.srcObject = null;
  
  // CRITICAL: Remove video senders from all peer connections
  console.log('   → Removing ALL video senders from peer connections...');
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
  
  // Update UI
  document.getElementById('shareScreenBtn').textContent = 'Share Screen';
  
  // Notify server
  console.log('   → Broadcasting state change...');
  STATE.socket.emit('state-changed', {
    roomId: STATE.roomId,
    userId: STATE.socket.id,
    username: STATE.username,
    isScreenSharing: false
  });
  
  // Wait a bit for state to propagate
  console.log('   → Waiting for server state update...');
  await new Promise(resolve => setTimeout(resolve, 300));
  
  // Renegotiate to tell peers we have NO video
  console.log('   → Renegotiating connections (NO VIDEO)...');
  await renegotiateAllConnections();
  
  console.log('📺 Screen sharing stopped ✓');
}

async function handleScreenTrackEnded() {
  console.log('📺 HANDLE screen track ended');
  
  // Update state
  STATE.isScreenSharing = false;
  
  // Stop any remaining screen tracks
  if (STATE.screenStream) {
    STATE.screenStream.getTracks().forEach(track => {
      track.stop();
    });
    STATE.screenStream = null;
  }
  
  // Clear local video
  const localVideo = document.getElementById('localVideo');
  localVideo.pause();
  localVideo.srcObject = null;
  
  // Remove video senders from all peer connections
  console.log('   → Removing ALL video senders...');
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
  
  // Update UI
  document.getElementById('shareScreenBtn').textContent = 'Share Screen';
  
  // Notify server
  console.log('   → Broadcasting state change...');
  STATE.socket.emit('state-changed', {
    roomId: STATE.roomId,
    userId: STATE.socket.id,
    username: STATE.username,
    isScreenSharing: false
  });
  
  // Wait a bit for state to propagate
  console.log('   → Waiting for server state update...');
  await new Promise(resolve => setTimeout(resolve, 300));
  
  // Renegotiate (NO VIDEO)
  console.log('   → Renegotiating (NO VIDEO)...');
  await renegotiateAllConnections();
  
  console.log('📺 Screen ended ✓');
}

// ========================
// AUDIO SHARING FUNCTIONS
// ========================

async function startAudioSharing() {
  console.log('🎙️  START audio sharing');
  
  try {
    // Request audio only
    const audioStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    });
    
    STATE.audioStream = audioStream;
    const audioTrack = STATE.audioStream.getAudioTracks()[0];
    
    console.log('   ✓ Got audio stream with', STATE.audioStream.getTracks().length, 'track(s)');
    
    // Handle user stopping audio via browser UI
    audioTrack.onended = async () => {
      console.log('🎙️  Audio track ended by user (via browser UI)');
      await handleAudioTrackEnded();
    };
    
    // Update state FIRST
    STATE.isAudioSharing = true;
    document.getElementById('shareAudioBtn').textContent = 'Stop Audio';
    
    // Notify server of state change
    console.log('   → Broadcasting state change to server...');
    STATE.socket.emit('state-changed', {
      roomId: STATE.roomId,
      userId: STATE.socket.id,
      username: STATE.username,
      isAudioSharing: true
    });
    
    // CRITICAL: Wait a bit for server to process state change
    console.log('   → Waiting for server state update...');
    await new Promise(resolve => setTimeout(resolve, 200));
    
    // Add audio track to all peer connections
    console.log('   → Adding audio tracks to peer connections...');
    for (const [userId, peerConnection] of STATE.peerConnections.entries()) {
      const sender = peerConnection.getSenders().find(s => s.track?.kind === 'audio');
      
      if (sender) {
        // Replace existing audio track
        await sender.replaceTrack(audioTrack);
        console.log('     ✓ Replaced audio track for user:', userId);
      } else {
        // Add audio track as new sender
        peerConnection.addTrack(audioTrack, STATE.audioStream);
        console.log('     ✓ Added audio track for user:', userId);
      }
    }
    
    console.log('   → Renegotiating connections with audio track...');
    await renegotiateAllConnections();
    
    // Wait for offers to be sent
    console.log('   → Waiting for renegotiation to complete...');
    await new Promise(resolve => setTimeout(resolve, 300));
    
    console.log('🎙️  Audio sharing started ✓');
  } catch (error) {
    console.error('🎙️  Error starting audio share:', error);
    STATE.isAudioSharing = false;
    document.getElementById('shareAudioBtn').textContent = 'Share Audio';
    if (error.name !== 'NotAllowedError') {
      throw error;
    }
  }
}

async function stopAudioSharing() {
  console.log('🎙️  STOP audio sharing');
  
  // Update state immediately
  STATE.isAudioSharing = false;
  
  // Stop all audio tracks
  if (STATE.audioStream) {
    const tracks = STATE.audioStream.getTracks();
    console.log('   → Stopping', tracks.length, 'audio track(s)');
    tracks.forEach(track => {
      track.stop();
    });
    STATE.audioStream = null;
  }
  
  // CRITICAL: Remove audio senders from all peer connections
  console.log('   → Removing audio senders from peer connections...');
  for (const [userId, peerConnection] of STATE.peerConnections.entries()) {
    const senders = peerConnection.getSenders();
    
    // Remove all audio senders
    for (const sender of senders) {
      if (sender.track?.kind === 'audio') {
        console.log('     → Removing audio sender for user:', userId);
        await peerConnection.removeTrack(sender);
        console.log('     ✓ Audio sender removed for user:', userId);
      }
    }
  }
  
  // Update UI
  document.getElementById('shareAudioBtn').textContent = 'Share Audio';
  
  // Notify server
  console.log('   → Broadcasting state change...');
  STATE.socket.emit('state-changed', {
    roomId: STATE.roomId,
    userId: STATE.socket.id,
    username: STATE.username,
    isAudioSharing: false
  });
  
  // Wait a bit for state to propagate
  console.log('   → Waiting for server state update...');
  await new Promise(resolve => setTimeout(resolve, 300));
  
  // Renegotiate to tell peers we have NO audio from share
  console.log('   → Renegotiating connections (NO AUDIO SHARE)...');
  await renegotiateAllConnections();
  
  console.log('🎙️  Audio sharing stopped ✓');
}

async function handleAudioTrackEnded() {
  console.log('🎙️  HANDLE audio track ended');
  
  // Update state
  STATE.isAudioSharing = false;
  
  // Stop any remaining audio tracks
  if (STATE.audioStream) {
    STATE.audioStream.getTracks().forEach(track => {
      track.stop();
    });
    STATE.audioStream = null;
  }
  
  // Remove audio senders from all peer connections
  console.log('   → Removing audio senders...');
  for (const [userId, peerConnection] of STATE.peerConnections.entries()) {
    const senders = peerConnection.getSenders();
    
    // Remove all audio senders
    for (const sender of senders) {
      if (sender.track?.kind === 'audio') {
        console.log('     → Removing audio sender for user:', userId);
        await peerConnection.removeTrack(sender);
        console.log('     ✓ Audio sender removed for user:', userId);
      }
    }
  }
  
  // Update UI
  document.getElementById('shareAudioBtn').textContent = 'Share Audio';
  
  // Notify server
  console.log('   → Broadcasting state change...');
  STATE.socket.emit('state-changed', {
    roomId: STATE.roomId,
    userId: STATE.socket.id,
    username: STATE.username,
    isAudioSharing: false
  });
  
  // Wait a bit for state to propagate
  console.log('   → Waiting for server state update...');
  await new Promise(resolve => setTimeout(resolve, 300));
  
  // Renegotiate (NO AUDIO SHARE)
  console.log('   → Renegotiating (NO AUDIO SHARE)...');
  await renegotiateAllConnections();
  
  console.log('🎙️  Audio ended ✓');
}
