import { STATE, CONFIG } from '../core/config.js';
import { addRemoteVideo } from '../ui/videoManager.js';

export function createPeerConnection(userId, userName) {
  const peerConnection = new RTCPeerConnection(CONFIG.ICE_SERVERS);
  
  console.log('=== Creating Peer Connection ===');
  console.log('For user:', userName);
  console.log('isScreenSharing:', STATE.isScreenSharing);
  console.log('screenStream exists:', !!STATE.screenStream);
  
  const streamToUse = STATE.isScreenSharing && STATE.screenStream ? STATE.screenStream : STATE.localStream;
  
  if (streamToUse) {
    const allTracks = streamToUse.getTracks();
    console.log('Total tracks in stream:', allTracks.length);
    
    allTracks.forEach((track, index) => {
      if (track) {
        peerConnection.addTrack(track, streamToUse);
        console.log(`✓ Track ${index}: ${track.kind}, enabled: ${track.enabled}`);
      }
    });
  } else {
    console.warn('❌ No stream available when creating peer connection');
  }
  
  peerConnection.onicecandidate = (event) => {
    if (event.candidate) {
      STATE.socket.emit('ice-candidate', {
        targetUserId: userId,
        candidate: event.candidate
      });
    }
  };
  
  peerConnection.ontrack = (event) => {
    console.log('🎬 ontrack event:', {
      kind: event.track.kind,
      enabled: event.track.enabled,
      user: userName
    });
    
    addRemoteVideo(userId, event.streams[0], userName);
  };
  
  peerConnection.onconnectionstatechange = () => {
    console.log(`Connection state with ${userName}:`, peerConnection.connectionState);
  };
  
  STATE.peerConnections.set(userId, peerConnection);
  console.log('✓ Peer connection created for:', userName);
  console.log('========================\n');
  return peerConnection;
}

export async function renegotiateAllConnections() {
  for (const [userId, peerConnection] of STATE.peerConnections.entries()) {
    try {
      const offer = await peerConnection.createOffer({ iceRestart: false });
      await peerConnection.setLocalDescription(offer);
      
      STATE.socket.emit('offer', {
        targetUserId: userId,
        offer: peerConnection.localDescription
      });
      console.log('Sent renegotiation offer to:', userId);
    } catch (err) {
      console.error('Error renegotiating with user:', userId, err);
    }
  }
}
