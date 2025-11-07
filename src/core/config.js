// Global configuration
export const CONFIG = {
  SERVER_URL: 'http://localhost:3000',
  ICE_SERVERS: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
  }
};

// Global state
export const STATE = {
  socket: null,
  localStream: null,
  screenStream: null,
  audioStream: null,
  videoStream: null,
  peerConnections: new Map(),
  roomId: null,
  username: null,
  audioEnabled: true,
  videoEnabled: true,
  isScreenSharing: false,
  isAudioSharing: false,
  isVideoSharing: false,
  videoShareUserId: null // Virtual user ID for video share
};
