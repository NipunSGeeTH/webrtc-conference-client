export function addRemoteVideo(userId, stream, userName) {
  console.log('addRemoteVideo called for', userName);
  
  let videoWrapper = document.getElementById(`video-wrapper-${userId}`);
  
  if (!videoWrapper) {
    // Create placeholder first if it doesn't exist
    addRemoteVideoPlaceholder(userId, userName);
    videoWrapper = document.getElementById(`video-wrapper-${userId}`);
  }
  
  const video = document.getElementById(`video-${userId}`);
  const placeholder = document.getElementById(`placeholder-${userId}`);
  
  const videoTracks = stream ? stream.getVideoTracks() : [];
  const hasEnabledVideoTracks = videoTracks.length > 0 && videoTracks.some(t => t.enabled);
  
  if (hasEnabledVideoTracks) {
    video.srcObject = stream;
    
    if (placeholder) {
      video.onloadedmetadata = () => {
        placeholder.style.display = 'none';
      };
      
      setTimeout(() => {
        if (placeholder && placeholder.style.display !== 'none') {
          placeholder.style.display = 'none';
        }
      }, 2000);
    }
  } else {
    video.srcObject = null;
    if (placeholder) {
      placeholder.style.display = 'block';
    }
  }
}

export function updateRemoteVideoDisplay(userId, userName) {
  const video = document.getElementById(`video-${userId}`);
  const placeholder = document.getElementById(`placeholder-${userId}`);
  
  if (video && video.srcObject) {
    const videoTracks = video.srcObject.getVideoTracks();
    const hasEnabledVideoTracks = videoTracks.some(track => track.enabled && track.readyState === 'live');
    
    if (videoTracks.length === 0 || !hasEnabledVideoTracks) {
      video.srcObject = null;
      if (placeholder) {
        placeholder.style.display = 'block';
      }
    } else {
      if (placeholder) {
        placeholder.style.display = 'none';
      }
    }
  }
}

function addRemoteVideoPlaceholder(userId, userName) {
  let videoWrapper = document.getElementById(`video-wrapper-${userId}`);
  
  if (!videoWrapper) {
    videoWrapper = document.createElement('div');
    videoWrapper.id = `video-wrapper-${userId}`;
    videoWrapper.className = 'video-wrapper remote-video-placeholder';
    
    const video = document.createElement('video');
    video.id = `video-${userId}`;
    video.autoplay = true;
    video.playsinline = true;
    
    const label = document.createElement('div');
    label.className = 'video-label';
    label.textContent = userName;
    
    const placeholder = document.createElement('div');
    placeholder.id = `placeholder-${userId}`;
    placeholder.className = 'video-placeholder-overlay';
    placeholder.innerHTML = `<div class="placeholder-content"><span>${userName}</span></div>`;
    
    videoWrapper.appendChild(video);
    videoWrapper.appendChild(placeholder);
    videoWrapper.appendChild(label);
    document.getElementById('videosGrid').appendChild(videoWrapper);
  }
}
