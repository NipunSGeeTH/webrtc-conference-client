# Modular File Structure Documentation

## Project Structure

```
conference-web/
├── app.js                    # Main entry point (now minimal)
├── index.html                # Updated to use ES modules
├── style.css                 # Styling (unchanged)
└── src/
    ├── core/
    │   └── config.js         # Configuration & Global STATE
    ├── socket/
    │   └── socketManager.js  # Socket.IO communication
    ├── webrtc/
    │   └── peerConnection.js # WebRTC peer connection logic
    ├── media/
    │   └── mediaManager.js   # Screen sharing functionality
    └── ui/
        ├── controlButtons.js # Button event handlers
        ├── userListManager.js # User list & UI management
        └── videoManager.js    # Remote video display
```

## Module Responsibilities

### `src/core/config.js`
- **Purpose**: Centralized configuration and global state
- **Exports**: `CONFIG`, `STATE`
- **Contains**: Server URL, ICE servers, global application state

### `src/socket/socketManager.js`
- **Purpose**: All Socket.IO communication
- **Exports**: `initializeSocket()`, `joinRoom()`
- **Handles**: All socket events and server communication

### `src/webrtc/peerConnection.js`
- **Purpose**: WebRTC peer connection management
- **Exports**: `createPeerConnection()`, `renegotiateAllConnections()`
- **Handles**: RTCPeerConnection creation and negotiation

### `src/media/mediaManager.js`
- **Purpose**: Screen sharing functionality
- **Exports**: `shareScreen()`
- **Handles**: Screen capture, system audio, track management

### `src/ui/controlButtons.js`
- **Purpose**: Button event handlers and room cleanup
- **Exports**: `setupEventListeners()`, `leaveRoom()`
- **Handles**: User interaction with controls

### `src/ui/userListManager.js`
- **Purpose**: User list and participant panel management
- **Exports**: `addUserToList()`, `removeUserFromList()`, `updateUserCount()`, `addRemoteVideoPlaceholder()`, `removeRemoteVideo()`, `enterFullscreen()`
- **Handles**: UI elements for users and fullscreen

### `src/ui/videoManager.js`
- **Purpose**: Remote video display and handling
- **Exports**: `addRemoteVideo()`, `updateRemoteVideoDisplay()`
- **Handles**: Remote video streams and placeholder management

### `app.js`
- **Purpose**: Application bootstrap
- **Now contains**: Only initialization logic
- **Imports**: All necessary modules

## How to Use

1. **Add new features**: Create new module files in appropriate `src/` subdirectory
2. **Share state**: Use `STATE` from `config.js`
3. **Add socket listeners**: Add to `socketManager.js`
4. **Update UI**: Modify relevant files in `ui/` folder
5. **Screen sharing**: Modify `mediaManager.js`

## Benefits

✅ **Maintainability**: Each module has single responsibility  
✅ **Scalability**: Easy to add new features  
✅ **Testability**: Individual modules can be tested  
✅ **Reusability**: Modules can be imported in other projects  
✅ **Cleaner**: Reduced clutter in main `app.js`  

## Screen Sharing Only Mode

The application now operates in **screen sharing only** mode:
- No camera/microphone access required
- System audio is captured during screen sharing
- Audio/Video toggle buttons are hidden
- Simplified stream management
