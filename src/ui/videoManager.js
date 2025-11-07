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
