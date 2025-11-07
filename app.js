import { STATE } from './src/core/config.js';
import { initializeSocket } from './src/socket/socketManager.js';
import { setupEventListeners } from './src/ui/controlButtons.js';

// Initialize
window.addEventListener('load', async () => {
  const params = new URLSearchParams(window.location.search);
  STATE.roomId = params.get('roomId');
  STATE.username = decodeURIComponent(params.get('username') || 'Anonymous');

  if (!STATE.roomId) {
    alert('No room specified. Redirecting to discovery page.');
    window.location.href = '../discovery-web/index.html';
    return;
  }

  document.getElementById('localUsername').textContent = STATE.username;
  
  // No media initialization needed - screen sharing only
  console.log('Media initialization skipped (screen sharing mode only)');
  
  // Connect to socket and join room
  initializeSocket();
  setupEventListeners();
});


