import { STATE } from '../core/config.js';
import { shareScreen, shareAudio, shareVideo } from '../media/mediaManager.js';
import { setupVideoDisplayControls } from './displayManager.js';

export function setupEventListeners() {
  document.getElementById('shareScreenBtn').addEventListener('click', shareScreen);
  document.getElementById('shareAudioBtn').addEventListener('click', shareAudio);
  document.getElementById('shareVideoBtn').addEventListener('click', shareVideo);
  document.getElementById('leaveRoomBtn').addEventListener('click', leaveRoom);
  
  const toggleAudioBtn = document.getElementById('toggleAudioBtn');
  const toggleVideoBtn = document.getElementById('toggleVideoBtn');
  if (toggleAudioBtn) toggleAudioBtn.style.display = 'none';
  if (toggleVideoBtn) toggleVideoBtn.style.display = 'none';
  
  // Setup video display controls (fullscreen, spotlight, grid)
  setupVideoDisplayControls();
}

export function leaveRoom() {
  STATE.peerConnections.forEach(pc => pc.close());
  STATE.peerConnections.clear();
  
  if (STATE.localStream) {
    STATE.localStream.getTracks().forEach(track => track.stop());
  }
  
  if (STATE.screenStream) {
    STATE.screenStream.getTracks().forEach(track => track.stop());
  }
  
  if (STATE.audioStream) {
    STATE.audioStream.getTracks().forEach(track => track.stop());
  }
  
  if (STATE.videoStream) {
    STATE.videoStream.getTracks().forEach(track => track.stop());
  }
  
  if (STATE.socket) {
    STATE.socket.disconnect();
  }
  
  window.location.href = '../discovery-web/index.html';
}
