/**
 * COMPLETE REBUILD: Video Display System
 * 
 * Design principles:
 * 1. Video elements are created FIRST (on user join)
 * 2. When tracks arrive, we immediately attach them to the video element
 * 3. Track state (live/ended) controls placeholder display
 * 4. Clear separation: video element management vs stream management
 */

// Map to track current streams for each user (for reference)
const userStreams = new Map(); // userId -> stream
const userVideoTracks = new Map(); // userId -> track

/**
 * Create the video DOM element FIRST when user joins
 * This must happen before any track arrives
 */
export function createRemoteVideoElement(userId, userName) {
  console.log('🎬 CREATE video element for:', userId, userName);
  
  // Check if already exists
  if (document.getElementById(`video-${userId}`)) {
    console.log('   → Already exists, skipping');
    return;
  }
  
  // Create wrapper
  const videoWrapper = document.createElement('div');
  videoWrapper.id = `video-wrapper-${userId}`;
  videoWrapper.className = 'video-wrapper remote-video';
  
  // Create video element
  const video = document.createElement('video');
  video.id = `video-${userId}`;
  video.autoplay = true;
  video.playsinline = true;
  video.style.width = '100%';
  video.style.height = '100%';
  video.muted = false; // Allow audio from remote video
  
  // Create label
  const label = document.createElement('div');
  label.className = 'video-label';
  label.textContent = userName;
  
  // Create display control buttons
  const controlsBar = document.createElement('div');
  controlsBar.className = 'video-controls-bar';
  controlsBar.style.cssText = `
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    background: linear-gradient(to top, rgba(0,0,0,0.8), rgba(0,0,0,0));
    padding: 15px 10px 10px 10px;
    display: flex;
    gap: 5px;
    justify-content: center;
    opacity: 0;
    transition: opacity 0.2s;
    z-index: 10;
  `;
  
  // Fullscreen button
  const fullscreenBtn = document.createElement('button');
  fullscreenBtn.title = 'Fullscreen (or double-click)';
  fullscreenBtn.innerHTML = '🖥️';
  fullscreenBtn.style.cssText = `
    padding: 6px 10px;
    background-color: rgba(40, 167, 69, 0.8);
    border: none;
    border-radius: 3px;
    color: white;
    cursor: pointer;
    font-size: 14px;
    transition: background-color 0.2s;
  `;
  fullscreenBtn.addEventListener('mouseover', () => fullscreenBtn.style.backgroundColor = 'rgba(40, 167, 69, 1)');
  fullscreenBtn.addEventListener('mouseout', () => fullscreenBtn.style.backgroundColor = 'rgba(40, 167, 69, 0.8)');
  fullscreenBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleVideoFullscreen(videoWrapper);
  });
  
  // Maximize button (make bigger in grid)
  const maximizeBtn = document.createElement('button');
  maximizeBtn.title = 'Maximize';
  maximizeBtn.innerHTML = '▢';
  maximizeBtn.style.cssText = `
    padding: 6px 10px;
    background-color: rgba(40, 167, 69, 0.8);
    border: none;
    border-radius: 3px;
    color: white;
    cursor: pointer;
    font-size: 14px;
    transition: background-color 0.2s;
  `;
  maximizeBtn.addEventListener('mouseover', () => maximizeBtn.style.backgroundColor = 'rgba(40, 167, 69, 1)');
  maximizeBtn.addEventListener('mouseout', () => maximizeBtn.style.backgroundColor = 'rgba(40, 167, 69, 0.8)');
  maximizeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleVideoMaximize(videoWrapper);
  });
  
  // Spotlight button
  const spotlightBtn = document.createElement('button');
  spotlightBtn.title = 'Spotlight View';
  spotlightBtn.innerHTML = '📍';
  spotlightBtn.style.cssText = `
    padding: 6px 10px;
    background-color: rgba(40, 167, 69, 0.8);
    border: none;
    border-radius: 3px;
    color: white;
    cursor: pointer;
    font-size: 14px;
    transition: background-color 0.2s;
  `;
  spotlightBtn.addEventListener('mouseover', () => spotlightBtn.style.backgroundColor = 'rgba(40, 167, 69, 1)');
  spotlightBtn.addEventListener('mouseout', () => spotlightBtn.style.backgroundColor = 'rgba(40, 167, 69, 0.8)');
  spotlightBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setVideoSpotlight(videoWrapper);
  });
  
  controlsBar.appendChild(fullscreenBtn);
  controlsBar.appendChild(maximizeBtn);
  controlsBar.appendChild(spotlightBtn);
  
  // Show controls on hover
  videoWrapper.addEventListener('mouseover', () => {
    controlsBar.style.opacity = '1';
  });
  
  videoWrapper.addEventListener('mouseout', () => {
    controlsBar.style.opacity = '0';
  });
  
  // Create placeholder (shown when no active video)
  const placeholder = document.createElement('div');
  placeholder.id = `placeholder-${userId}`;
  placeholder.className = 'video-placeholder-overlay';
  placeholder.style.display = 'flex';
  placeholder.style.alignItems = 'center';
  placeholder.style.justifyContent = 'center';
  placeholder.style.width = '100%';
  placeholder.style.height = '100%';
  placeholder.style.backgroundColor = '#222';
  placeholder.style.color = '#fff';
  placeholder.style.position = 'absolute';
  placeholder.style.top = '0';
  placeholder.style.left = '0';
  placeholder.style.zIndex = '1';
  placeholder.innerHTML = `<div style="text-align: center;"><div>${userName}</div><div style="font-size: 12px; margin-top: 8px;">No video stream</div></div>`;
  
  // Assemble
  videoWrapper.appendChild(video);
  videoWrapper.appendChild(placeholder);
  videoWrapper.appendChild(label);
  videoWrapper.appendChild(controlsBar);
  
  // Add to grid
  const videosGrid = document.getElementById('videosGrid');
  if (videosGrid) {
    videosGrid.appendChild(videoWrapper);
    console.log('   ✓ Video element created and added to grid');
  } else {
    console.warn('   ✗ videosGrid not found');
  }
}

/**
 * When a remote track arrives (via ontrack event)
 * Attach the stream to the video element
 */
export function addRemoteVideo(userId, stream, userName) {
  console.log('🎬 ADD remote video for:', userName, 'userId:', userId);
  
  const video = document.getElementById(`video-${userId}`);
  if (!video) {
    console.error('   ✗ Video element not found! Creating it now...');
    createRemoteVideoElement(userId, userName);
    // Try again
    return addRemoteVideo(userId, stream, userName);
  }
  
  if (!stream) {
    console.warn('   ✗ Stream is null, clearing video');
    clearRemoteVideo(userId, userName);
    return;
  }
  
  // Store stream reference
  userStreams.set(userId, stream);
  
  // Get video tracks
  const videoTracks = stream.getVideoTracks();
  console.log('   → Stream has', videoTracks.length, 'video track(s)');
  
  if (videoTracks.length === 0) {
    // No video in this stream, clear and show placeholder
    console.log('   → No video tracks in stream, clearing video');
    video.pause();
    video.srcObject = null;
    clearRemoteVideo(userId, userName);
    return;
  }
  
  const track = videoTracks[0];
  userVideoTracks.set(userId, track);
  
  // Attach stream to video element IMMEDIATELY
  console.log('   → Attaching stream to video element...');
  video.srcObject = stream;
  
  // Try to play the video
  if (video.play) {
    video.play().catch(err => {
      console.warn('   ⚠️  Could not autoplay video:', err.message);
    });
  }
  
  console.log('   → Stream attached, checking track state...');
  
  // Monitor track state
  if (track.readyState === 'live') {
    console.log('   → Track is LIVE, hiding placeholder');
    hidePlaceholder(userId);
  } else if (track.readyState === 'ended') {
    console.log('   → Track is ENDED, showing placeholder');
    showPlaceholder(userId);
  } else {
    console.log('   → Track readyState:', track.readyState, ', checking enabled flag...');
    if (track.enabled) {
      hidePlaceholder(userId);
    } else {
      showPlaceholder(userId);
    }
  }
  
  // Set up track event listeners
  track.onended = () => {
    console.log('🔴 Track ENDED for:', userName);
    clearRemoteVideo(userId, userName);
  };
  
  track.onmute = () => {
    console.log('🔇 Track MUTED for:', userName);
    showPlaceholder(userId);
  };
  
  track.onunmute = () => {
    console.log('🔊 Track UNMUTED for:', userName);
    hidePlaceholder(userId);
  };
  
  console.log('   ✓ Remote video added and monitoring started');
}

/**
 * Show the placeholder overlay
 */
export function showPlaceholder(userId) {
  const placeholder = document.getElementById(`placeholder-${userId}`);
  if (placeholder) {
    placeholder.style.display = 'flex';
    console.log('   ✓ Placeholder shown for:', userId);
  }
}

/**
 * Hide the placeholder overlay
 */
export function hidePlaceholder(userId) {
  const placeholder = document.getElementById(`placeholder-${userId}`);
  if (placeholder) {
    placeholder.style.display = 'none';
    console.log('   ✓ Placeholder hidden for:', userId);
  }
}

/**
 * When remote track is removed (track ended, stream removed, or renegotiation)
 * Clear the video element and show placeholder
 */
export function clearRemoteVideo(userId, userName) {
  console.log('🔴 CLEAR remote video for:', userName);
  
  const video = document.getElementById(`video-${userId}`);
  if (!video) {
    console.log('   → Video element not found');
    return;
  }
  
  // Fully clear the video element
  console.log('   → Pausing video...');
  video.pause();
  
  console.log('   → Setting srcObject to null...');
  video.srcObject = null;
  
  // Clear any pending playback
  if (video.currentTime !== 0) {
    video.currentTime = 0;
  }
  
  // Clean up references
  userStreams.delete(userId);
  userVideoTracks.delete(userId);
  
  // Show placeholder - with double-check to ensure it's visible
  showPlaceholder(userId);
  
  // Verify placeholder is shown after a small delay
  setTimeout(() => {
    const placeholder = document.getElementById(`placeholder-${userId}`);
    if (placeholder && placeholder.style.display !== 'flex') {
      console.warn('   ⚠️  Placeholder not visible, forcing...');
      placeholder.style.display = 'flex';
      placeholder.style.zIndex = '1';
    }
  }, 10);
  
  console.log('   ✓ Video cleared, placeholder shown');
}

/**
 * Update video display after renegotiation/offer-answer exchange
 * Called to refresh what's showing after track changes
 */
export function updateRemoteVideoDisplay(userId, userName) {
  console.log('🔄 UPDATE video display for:', userName);
  
  const video = document.getElementById(`video-${userId}`);
  if (!video) {
    console.warn('   ✗ Video element not found');
    return;
  }
  
  // If video element has a stream, check its state
  if (video.srcObject) {
    const stream = video.srcObject;
    const videoTracks = stream.getVideoTracks();
    
    if (videoTracks.length === 0) {
      console.log('   → No video tracks in stream');
      showPlaceholder(userId);
      return;
    }
    
    const track = videoTracks[0];
    if (track.readyState === 'live' && track.enabled) {
      console.log('   → Video track is live and enabled');
      hidePlaceholder(userId);
    } else {
      console.log('   → Video track not live (state:', track.readyState, 'enabled:', track.enabled, ')');
      showPlaceholder(userId);
    }
  } else {
    console.log('   → No stream attached, showing placeholder');
    showPlaceholder(userId);
  }
}

/**
 * Remove the video element completely when user leaves
 */
export function removeRemoteVideoElement(userId) {
  console.log('🗑️  REMOVE video element for:', userId);
  
  const videoWrapper = document.getElementById(`video-wrapper-${userId}`);
  if (!videoWrapper) {
    console.log('   → Wrapper not found');
    return;
  }
  
  // Stop video playback
  const video = videoWrapper.querySelector('video');
  if (video) {
    video.pause();
    video.srcObject = null;
  }
  
  // Remove from DOM
  videoWrapper.remove();
  
  // Clean up references
  userStreams.delete(userId);
  userVideoTracks.delete(userId);
  
  console.log('   ✓ Video element removed');
}

/**
 * Toggle fullscreen for a video
 */
function toggleVideoFullscreen(videoWrapper) {
  const videoId = videoWrapper.id;
  console.log('🖥️ Toggling fullscreen for:', videoId);
  
  // Check if already fullscreen
  if (videoWrapper.classList.contains('video-fullscreen-active')) {
    exitVideoFullscreen(videoWrapper);
  } else {
    enterVideoFullscreen(videoWrapper);
  }
}

/**
 * Enter fullscreen mode for a video
 */
function enterVideoFullscreen(videoWrapper) {
  console.log('🖥️ Entering fullscreen');
  
  // Exit any existing fullscreen
  const existing = document.querySelector('.video-fullscreen-active');
  if (existing && existing !== videoWrapper) {
    exitVideoFullscreen(existing);
  }
  
  // Create fullscreen overlay (the full black background)
  const overlay = document.createElement('div');
  overlay.id = 'videoFullscreenOverlay';
  overlay.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-color: #000;
    z-index: 9999;
  `;
  document.body.appendChild(overlay);
  
  // Create fullscreen container
  const container = document.createElement('div');
  container.id = 'videoFullscreenContainer';
  container.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-color: #000;
    z-index: 10000;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  `;
  
  // Get the video element from wrapper
  const video = videoWrapper.querySelector('video');
  if (!video || !video.srcObject) {
    console.warn('   ✗ Video element or stream not found');
    return;
  }
  
  // Create new video element for fullscreen
  const fsVideo = document.createElement('video');
  fsVideo.style.cssText = `
    width: 100%;
    height: 100%;
    object-fit: contain;
    background-color: #000;
  `;
  fsVideo.srcObject = video.srcObject;
  fsVideo.autoplay = true;
  fsVideo.muted = video.muted;
  fsVideo.play().catch(err => console.warn('Could not autoplay in fullscreen:', err));
  
  container.appendChild(fsVideo);
  
  // Add exit button
  const exitBtn = document.createElement('button');
  exitBtn.innerHTML = '✕ ESC to Exit';
  exitBtn.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    padding: 12px 20px;
    background-color: rgba(40, 167, 69, 0.9);
    color: white;
    border: none;
    border-radius: 4px;
    cursor: pointer;
    font-size: 14px;
    font-weight: bold;
    z-index: 10002;
    transition: background-color 0.2s;
  `;
  exitBtn.addEventListener('mouseover', () => exitBtn.style.backgroundColor = 'rgba(40, 167, 69, 1)');
  exitBtn.addEventListener('mouseout', () => exitBtn.style.backgroundColor = 'rgba(40, 167, 69, 0.9)');
  exitBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    exitVideoFullscreen(videoWrapper);
  });
  container.appendChild(exitBtn);
  
  // Click outside video to exit
  container.addEventListener('click', (e) => {
    if (e.target === container || e.target === fsVideo) {
      exitVideoFullscreen(videoWrapper);
    }
  });
  
  // ESC key to exit
  const escapeHandler = (e) => {
    if (e.key === 'Escape') {
      console.log('📌 ESC pressed - exiting fullscreen');
      exitVideoFullscreen(videoWrapper);
    }
  };
  window.videoFullscreenEscapeHandler = escapeHandler;
  document.addEventListener('keydown', escapeHandler);
  
  document.body.appendChild(container);
  
  console.log('✓ Fullscreen entered');
}

/**
 * Exit fullscreen mode
 */
function exitVideoFullscreen(videoWrapper) {
  console.log('🖥️ Exiting fullscreen');
  
  videoWrapper.classList.remove('video-fullscreen-active');
  
  // Remove fullscreen container
  const container = document.getElementById('videoFullscreenContainer');
  if (container) {
    const fsVideo = container.querySelector('video');
    if (fsVideo) {
      fsVideo.pause();
      fsVideo.srcObject = null;
    }
    container.remove();
  }
  
  // Remove fullscreen overlay
  const overlay = document.getElementById('videoFullscreenOverlay');
  if (overlay) {
    overlay.remove();
  }
  
  // Remove escape handler
  if (window.videoFullscreenEscapeHandler) {
    document.removeEventListener('keydown', window.videoFullscreenEscapeHandler);
    window.videoFullscreenEscapeHandler = null;
  }
  
  console.log('✓ Exited fullscreen');
}

/**
 * Toggle maximize for a video (make it larger in grid)
 */
function toggleVideoMaximize(videoWrapper) {
  console.log('▢ Toggling maximize');
  
  if (videoWrapper.classList.contains('video-maximized')) {
    videoWrapper.classList.remove('video-maximized');
    videoWrapper.style.gridColumn = 'auto';
    videoWrapper.style.gridRow = 'auto';
  } else {
    // Remove maximize from other videos
    document.querySelectorAll('.video-maximized').forEach(v => {
      v.classList.remove('video-maximized');
      v.style.gridColumn = 'auto';
      v.style.gridRow = 'auto';
    });
    
    videoWrapper.classList.add('video-maximized');
    videoWrapper.style.gridColumn = 'span 2';
    videoWrapper.style.gridRow = 'span 2';
  }
}

/**
 * Set spotlight mode for a video
 */
function setVideoSpotlight(videoWrapper) {
  console.log('📍 Setting spotlight mode');
  
  const videosGrid = document.getElementById('videosGrid');
  
  // Remove existing spotlight
  const existingSpotlight = document.querySelector('.video-spotlight');
  if (existingSpotlight && existingSpotlight !== videoWrapper) {
    existingSpotlight.classList.remove('video-spotlight');
    existingSpotlight.style.gridColumn = 'auto';
    existingSpotlight.style.gridRow = 'auto';
  }
  
  if (videoWrapper.classList.contains('video-spotlight')) {
    videoWrapper.classList.remove('video-spotlight');
    videoWrapper.style.gridColumn = 'auto';
    videoWrapper.style.gridRow = 'auto';
  } else {
    videoWrapper.classList.add('video-spotlight');
    videoWrapper.style.gridColumn = '1 / -1';
    videoWrapper.style.gridRow = '1';
    videoWrapper.style.minHeight = '60vh';
  }
}
