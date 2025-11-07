# WebRTC Conference Web

The main video conference interface for multi-user WebRTC calls.

## Setup

Serve with a simple HTTP server:

```bash
# Using Python
python3 -m http.server 8002

# Using Node.js (npx)
npx http-server -p 8002
```

Navigate to `http://localhost:8002/index.html?roomId=<roomId>&username=<name>`

Or use the discovery page to join: `http://localhost:8001`

## Features

- Multi-user video conferencing (supports unlimited users)
- Audio/Video toggle
- Screen sharing capability
- Real-time participant list
- P2P connections via WebRTC

## Configuration

Update `SERVER_URL` in `app.js` if your signaling server is on a different host/port:

```javascript
const SERVER_URL = 'http://localhost:3000';
```

## Browser Requirements

- Modern browser with WebRTC support (Chrome, Firefox, Edge, Safari 14.1+)
- HTTPS or localhost (for security policy)
