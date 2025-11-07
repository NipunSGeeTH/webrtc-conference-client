import { STATE } from '../core/config.js';

export function addUserToList(userId, userName) {
  const usersList = document.getElementById('usersList');
  
  if (!document.getElementById(`user-item-${userId}`)) {
    const userItem = document.createElement('div');
    userItem.id = `user-item-${userId}`;
    userItem.className = 'user-item remote';
    userItem.innerHTML = `
      <span class="user-status"></span>
      <span>${userName}</span>
    `;
    usersList.appendChild(userItem);
  }
}

export function removeUserFromList(userId) {
  const userItem = document.getElementById(`user-item-${userId}`);
  if (userItem) {
    userItem.remove();
  }
}

export function updateUserCount(count) {
  document.getElementById('userCount').textContent = `Users: ${count}`;
}

export function addRemoteVideoPlaceholder(userId, userName) {
  console.log('addRemoteVideoPlaceholder called for', userName);
  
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
    label.textContent = userName || 'Remote User';
    
    const placeholder = document.createElement('div');
    placeholder.id = `placeholder-${userId}`;
    placeholder.className = 'video-placeholder-overlay';
    placeholder.innerHTML = `<div class="placeholder-content"><span>${userName}</span><div class="placeholder-spinner"></div></div>`;
    
    videoWrapper.appendChild(video);
    videoWrapper.appendChild(placeholder);
    videoWrapper.appendChild(label);
    document.getElementById('videosGrid').appendChild(videoWrapper);
    
    videoWrapper.addEventListener('click', () => enterFullscreen(videoWrapper));
  }
}

export function removeRemoteVideo(userId) {
  const videoWrapper = document.getElementById(`video-wrapper-${userId}`);
  if (videoWrapper) {
    videoWrapper.remove();
  }
}

function enterFullscreen(videoWrapper) {
  const overlay = document.createElement('div');
  overlay.className = 'fullscreen-overlay';
  overlay.id = 'fullscreen-overlay';
  
  const exitBtn = document.createElement('button');
  exitBtn.className = 'fullscreen-exit-btn';
  exitBtn.textContent = '✕ Exit Fullscreen';
  exitBtn.onclick = () => exitFullscreen();
  
  const handleKeyPress = (e) => {
    if (e.key === 'Escape') {
      exitFullscreen();
    }
  };
  document.addEventListener('keydown', handleKeyPress);
  
  document.body.appendChild(overlay);
  document.body.appendChild(exitBtn);
  
  const originalParent = videoWrapper.parentElement;
  videoWrapper.classList.add('fullscreen');
  document.body.appendChild(videoWrapper);
  
  videoWrapper.dataset.originalParent = originalParent.id;
  
  overlay.addEventListener('click', () => exitFullscreen());
  
  console.log('Entered fullscreen mode for video');
}

function exitFullscreen() {
  const videoWrapper = document.querySelector('.video-wrapper.fullscreen');
  
  if (!videoWrapper) return;
  
  const originalParentId = videoWrapper.dataset.originalParent;
  const originalParent = document.getElementById(originalParentId);
  
  videoWrapper.classList.remove('fullscreen');
  
  if (originalParent) {
    originalParent.appendChild(videoWrapper);
  }
  
  const overlay = document.getElementById('fullscreen-overlay');
  const exitBtn = document.querySelector('.fullscreen-exit-btn');
  
  if (overlay) {
    overlay.remove();
  }
  if (exitBtn) {
    exitBtn.remove();
  }
  
  console.log('Exited fullscreen mode');
}
