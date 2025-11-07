import { STATE, CONFIG } from '../core/config.js';
import { addRemoteVideo, clearRemoteVideo } from '../ui/videoManager.js';

export function createPeerConnection(userId, userName) {
  console.log('🔗 CREATE peer connection for:', userName, userId);
  
  const peerConnection = new RTCPeerConnection(CONFIG.ICE_SERVERS);
  
  // Add local tracks to the connection
  const streamToUse = STATE.isScreenSharing && STATE.screenStream ? STATE.screenStream : STATE.localStream;
  
  if (streamToUse) {
    const tracks = streamToUse.getTracks();
    console.log('   → Adding', tracks.length, 'local track(s)');
    
    tracks.forEach((track, index) => {
      if (track) {
        peerConnection.addTrack(track, streamToUse);
        console.log(`     Added track ${index}:`, track.kind);
      }
    });
  } else {
    console.log('   → No local stream to add');
  }
  
  // ICE candidates
  peerConnection.onicecandidate = (event) => {
    if (event.candidate) {
      STATE.socket.emit('ice-candidate', {
        targetUserId: userId,
        candidate: event.candidate
      });
    }
  };
  
  // CRITICAL: When remote track arrives
  peerConnection.ontrack = (event) => {
    console.log('📥 REMOTE TRACK received from', userName, ':', event.track.kind);
    console.log('   → readyState:', event.track.readyState, 'enabled:', event.track.enabled);
    
    // Always handle video tracks immediately
    if (event.track.kind === 'video') {
      console.log('   → Attaching remote video stream immediately...');
      // Ensure we pass the stream and attach it ASAP
      const stream = event.streams[0];
      if (stream) {
        addRemoteVideo(userId, stream, userName);
      } else {
        console.warn('   ✗ No stream in ontrack event');
      }
    }
  };
  
  // CRITICAL: When remote track is removed
  peerConnection.onremovetrack = (event) => {
    console.log('🔴 REMOTE TRACK REMOVED from', userName, ':', event.track.kind);
    
    if (event.track.kind === 'video') {
      console.log('   → Calling clearRemoteVideo immediately...');
      clearRemoteVideo(userId, userName);
      
      // Force a UI update with a small delay to ensure DOM has updated
      setTimeout(() => {
        console.log('   → Verifying video is cleared...');
        const video = document.getElementById(`video-${userId}`);
        if (video && video.srcObject) {
          console.warn('   ⚠️  Video still has srcObject after clearRemoteVideo! Force clearing...');
          video.pause();
          video.srcObject = null;
          const placeholder = document.getElementById(`placeholder-${userId}`);
          if (placeholder) {
            placeholder.style.display = 'flex';
          }
        }
      }, 50);
    }
  };
  
  peerConnection.onconnectionstatechange = () => {
    console.log('🔗 Connection state with', userName, ':', peerConnection.connectionState);
  };
  
  STATE.peerConnections.set(userId, peerConnection);
  console.log('   ✓ Peer connection created and stored');
  
  return peerConnection;
}

export async function renegotiateAllConnections() {
  console.log('🔄 RENEGOTIATE: Starting with', STATE.peerConnections.size, 'peer(s)');
  console.log('   → isScreenSharing:', STATE.isScreenSharing);
  console.log('   → screenStream:', !!STATE.screenStream);
  
  for (const [userId, peerConnection] of STATE.peerConnections.entries()) {
    try {
      console.log('   → Renegotiating with:', userId);
      const offer = await peerConnection.createOffer({ iceRestart: false });
      await peerConnection.setLocalDescription(offer);
      
      STATE.socket.emit('offer', {
        targetUserId: userId,
        offer: peerConnection.localDescription
      });
      
      console.log('   ✓ Sent offer to:', userId);
    } catch (err) {
      console.error('   ✗ Error renegotiating with', userId, ':', err);
    }
  }
  
  console.log('🔄 RENEGOTIATE: Complete');
}
