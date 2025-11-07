import { STATE } from '../core/config.js';
import { renegotiateAllConnections } from '../webrtc/peerConnection.js';

export async function shareScreen() {
  try {
    console.log('Share screen clicked. isScreenSharing:', STATE.isScreenSharing);
    
    if (STATE.isScreenSharing) {
      await stopScreenSharing();
      return;
    }

    await startScreenSharing();
  } catch (error) {
    console.error('Error sharing screen:', error);
    if (error.name !== 'NotAllowedError') {
      alert('Error sharing screen: ' + error.message);
    }
  }
}

async function startScreenSharing() {
  console.log('Starting screen share');
  const displayStream = await navigator.mediaDevices.getDisplayMedia({
    video: { cursor: 'always' },
    audio: true
  });
  
  STATE.screenStream = displayStream;
  const screenTrack = STATE.screenStream.getVideoTracks()[0];
  
  document.getElementById('localVideo').srcObject = STATE.screenStream;
  const localVideoWrapper = document.getElementById('localVideo').parentElement;
  localVideoWrapper.style.display = 'block';
  
  screenTrack.onended = async () => {
    await handleScreenTrackEnded();
  };
  
  const trackReplacementPromises = [];
  
  for (const [userId, peerConnection] of STATE.peerConnections.entries()) {
    const sender = peerConnection.getSenders().find(s => s.track?.kind === 'video');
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
      trackReplacementPromises.push(
        Promise.resolve()
          .then(() => {
            peerConnection.addTrack(screenTrack, STATE.screenStream);
            console.log('Added screen track as new sender for user:', userId);
          })
      );
    }
  }
  
  await Promise.all(trackReplacementPromises);
  
  STATE.isScreenSharing = true;
  document.getElementById('shareScreenBtn').textContent = 'Stop Sharing';
  
  STATE.socket.emit('state-changed', {
    roomId: STATE.roomId,
    userId: STATE.socket.id,
    username: STATE.username,
    audioEnabled: STATE.audioEnabled,
    videoEnabled: STATE.videoEnabled,
    isScreenSharing: STATE.isScreenSharing
  });
  
  await renegotiateAllConnections();
  console.log('Screen share started successfully');
}

async function stopScreenSharing() {
  console.log('Stopping screen share');
  
  if (STATE.screenStream) {
    STATE.screenStream.getTracks().forEach(track => track.stop());
    STATE.screenStream = null;
  }
  
  document.getElementById('localVideo').srcObject = null;
  
  for (const [userId, peerConnection] of STATE.peerConnections.entries()) {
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
  
  const localVideoWrapper = document.getElementById('localVideo').parentElement;
  localVideoWrapper.style.display = 'block';
  
  document.querySelectorAll('[id^="video-wrapper-"]').forEach(wrapper => {
    wrapper.style.display = 'block';
  });
  
  const videosGrid = document.getElementById('videosGrid');
  videosGrid.style.display = 'grid';
  videosGrid.style.gridTemplateColumns = 'repeat(auto-fit, minmax(300px, 1fr))';
  videosGrid.style.padding = '15px';
  
  STATE.isScreenSharing = false;
  document.getElementById('shareScreenBtn').textContent = 'Share Screen';
  
  STATE.socket.emit('state-changed', {
    roomId: STATE.roomId,
    userId: STATE.socket.id,
    username: STATE.username,
    audioEnabled: STATE.audioEnabled,
    videoEnabled: STATE.videoEnabled,
    isScreenSharing: STATE.isScreenSharing
  });
  
  await renegotiateAllConnections();
}

async function handleScreenTrackEnded() {
  console.log('Screen track ended');
  
  document.getElementById('localVideo').srcObject = null;
  
  const videosGrid = document.getElementById('videosGrid');
  videosGrid.style.display = 'grid';
  videosGrid.style.gridTemplateColumns = 'repeat(auto-fit, minmax(300px, 1fr))';
  videosGrid.style.padding = '15px';
  
  const localVideoWrapper = document.getElementById('localVideo').parentElement;
  localVideoWrapper.style.display = 'block';
  
  document.querySelectorAll('[id^="video-wrapper-"]').forEach(wrapper => {
    wrapper.style.display = 'block';
  });
  
  if (STATE.screenStream) {
    STATE.screenStream.getTracks().forEach(track => track.stop());
    STATE.screenStream = null;
  }
  
  const trackReplacementPromises = [];
  for (const [userId, peerConnection] of STATE.peerConnections.entries()) {
    const sender = peerConnection.getSenders().find(s => s.track?.kind === 'video');
    if (sender) {
      trackReplacementPromises.push(
        sender.replaceTrack(null)
          .then(() => {
            console.log('Removed video track for user:', userId);
          })
      );
    }
  }
  
  await Promise.all(trackReplacementPromises);
  
  STATE.isScreenSharing = false;
  document.getElementById('shareScreenBtn').textContent = 'Share Screen';
  
  await renegotiateAllConnections();
}
