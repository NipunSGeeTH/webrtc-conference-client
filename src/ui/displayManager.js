/**
 * Video Display Manager
 * Handles different view modes: grid, spotlight, fullscreen
 */

let currentFullscreenVideoId = null;
let currentViewMode = 'grid'; // 'grid', 'spotlight', 'fullscreen'

export function setupVideoDisplayControls() {
  console.log('🎬 Setting up video display controls');
  
  // Listen for right-click on video elements to show context menu
  document.addEventListener('contextmenu', (e) => {
    if (e.target.tagName === 'VIDEO' || e.target.closest('.video-wrapper')) {
      e.preventDefault();
      const videoWrapper = e.target.closest('.video-wrapper');
      if (videoWrapper) {
        showVideoContextMenu(videoWrapper, e.clientX, e.clientY);
      }
    }
  });
  
  // Listen for double-click to fullscreen
  document.addEventListener('dblclick', (e) => {
    if (e.target.tagName === 'VIDEO' || e.target.closest('.video-wrapper')) {
      const videoWrapper = e.target.closest('.video-wrapper');
      if (videoWrapper) {
        toggleFullscreen(videoWrapper);
      }
    }
  });
  
  // Listen for Escape key to exit fullscreen
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && currentFullscreenVideoId) {
      exitFullscreen();
    }
  });
}

/**
 * Show context menu for video display options
 */
function showVideoContextMenu(videoWrapper, x, y) {
  console.log('📺 Showing video context menu');
  
  // Remove existing menu
  const existingMenu = document.getElementById('videoContextMenu');
  if (existingMenu) {
    existingMenu.remove();
  }
  
  const videoId = videoWrapper.id;
  const videoLabel = videoWrapper.querySelector('.video-label')?.textContent || 'Video';
  
  // Create menu
  const menu = document.createElement('div');
  menu.id = 'videoContextMenu';
  menu.style.cssText = `
    position: fixed;
    top: ${y}px;
    left: ${x}px;
    background-color: #222;
    border: 1px solid #444;
    border-radius: 4px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.8);
    z-index: 10000;
    min-width: 200px;
  `;
  
  // Menu items
  const items = [
    { label: '🖥️ Fullscreen', action: () => toggleFullscreen(videoWrapper) },
    { label: '📍 Spotlight', action: () => setSpotlightMode(videoWrapper) },
    { label: '📱 Grid View', action: () => setGridMode() },
  ];
  
  items.forEach(item => {
    const menuItem = document.createElement('div');
    menuItem.style.cssText = `
      padding: 10px 15px;
      cursor: pointer;
      color: #fff;
      font-size: 13px;
      border-bottom: 1px solid #333;
      transition: background-color 0.2s;
    `;
    menuItem.textContent = item.label;
    
    menuItem.addEventListener('mouseover', () => {
      menuItem.style.backgroundColor = '#333';
    });
    
    menuItem.addEventListener('mouseout', () => {
      menuItem.style.backgroundColor = 'transparent';
    });
    
    menuItem.addEventListener('click', () => {
      item.action();
      menu.remove();
    });
    
    menu.appendChild(menuItem);
  });
  
  // Remove menu when clicking outside
  document.addEventListener('click', () => {
    menu.remove();
  }, { once: true });
  
  document.body.appendChild(menu);
}

/**
 * Toggle fullscreen mode for a video
 */
export function toggleFullscreen(videoWrapper) {
  if (currentFullscreenVideoId === videoWrapper.id) {
    exitFullscreen();
  } else {
    enterFullscreen(videoWrapper);
  }
}

/**
 * Enter fullscreen mode
 */
function enterFullscreen(videoWrapper) {
  console.log('🖥️ Entering fullscreen for:', videoWrapper.id);
  
  // Exit previous fullscreen if any
  if (currentFullscreenVideoId) {
    exitFullscreen();
  }
  
  currentFullscreenVideoId = videoWrapper.id;
  currentViewMode = 'fullscreen';
  
  // Hide main container
  const mainContent = document.querySelector('.main-content');
  mainContent.style.display = 'none';
  
  // Create fullscreen container
  const fullscreenContainer = document.createElement('div');
  fullscreenContainer.id = 'fullscreenContainer';
  fullscreenContainer.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100vw;
    height: 100vh;
    background-color: #000;
    z-index: 10000;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
  `;
  
  // Clone the video wrapper
  const clonedWrapper = videoWrapper.cloneNode(true);
  clonedWrapper.style.cssText = `
    width: 100%;
    height: 100%;
    border-radius: 0;
  `;
  
  // Create exit button
  const exitBtn = document.createElement('button');
  exitBtn.innerHTML = '✕ Exit Fullscreen';
  exitBtn.style.cssText = `
    position: absolute;
    top: 20px;
    right: 20px;
    padding: 10px 20px;
    background-color: rgba(0, 0, 0, 0.7);
    color: white;
    border: 1px solid #666;
    border-radius: 4px;
    cursor: pointer;
    font-size: 14px;
    z-index: 10001;
    transition: background-color 0.2s;
  `;
  
  exitBtn.addEventListener('mouseover', () => {
    exitBtn.style.backgroundColor = 'rgba(0, 0, 0, 0.9)';
  });
  
  exitBtn.addEventListener('mouseout', () => {
    exitBtn.style.backgroundColor = 'rgba(0, 0, 0, 0.7)';
  });
  
  exitBtn.addEventListener('click', exitFullscreen);
  
  fullscreenContainer.appendChild(clonedWrapper);
  fullscreenContainer.appendChild(exitBtn);
  
  document.body.appendChild(fullscreenContainer);
  
  // Add keyboard hint
  const hint = document.createElement('div');
  hint.style.cssText = `
    position: absolute;
    bottom: 20px;
    left: 50%;
    transform: translateX(-50%);
    background-color: rgba(0, 0, 0, 0.7);
    color: #aaa;
    padding: 8px 15px;
    border-radius: 4px;
    font-size: 12px;
    z-index: 10001;
  `;
  hint.textContent = 'Press ESC to exit fullscreen • Double-click to exit';
  fullscreenContainer.appendChild(hint);
  
  // Double-click to exit
  clonedWrapper.addEventListener('dblclick', exitFullscreen);
  
  console.log('✓ Entered fullscreen mode');
}

/**
 * Exit fullscreen mode
 */
export function exitFullscreen() {
  console.log('🖥️ Exiting fullscreen');
  
  const fullscreenContainer = document.getElementById('fullscreenContainer');
  if (fullscreenContainer) {
    fullscreenContainer.remove();
  }
  
  // Show main content
  const mainContent = document.querySelector('.main-content');
  mainContent.style.display = 'flex';
  
  currentFullscreenVideoId = null;
  currentViewMode = 'grid';
  
  console.log('✓ Exited fullscreen mode');
}

/**
 * Set spotlight mode (one large video + grid of others)
 */
function setSpotlightMode(videoWrapper) {
  console.log('📍 Setting spotlight mode for:', videoWrapper.id);
  
  currentViewMode = 'spotlight';
  
  const videosGrid = document.getElementById('videosGrid');
  
  // Remove existing spotlight if any
  const existingSpotlight = document.querySelector('.spotlight-container');
  if (existingSpotlight) {
    existingSpotlight.remove();
  }
  
  // Create spotlight container
  const spotlightContainer = document.createElement('div');
  spotlightContainer.className = 'spotlight-container';
  spotlightContainer.style.cssText = `
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    padding: 15px;
    height: 100%;
    overflow: auto;
  `;
  
  // Create spotlight area
  const spotlightArea = document.createElement('div');
  spotlightArea.style.cssText = `
    grid-column: 1 / -1;
    background-color: #111;
    border-radius: 4px;
    overflow: hidden;
    min-height: 400px;
    position: relative;
  `;
  
  // Clone selected video to spotlight
  const clonedWrapper = videoWrapper.cloneNode(true);
  clonedWrapper.style.cssText = `
    width: 100%;
    height: 100%;
    min-height: 400px;
  `;
  
  spotlightArea.appendChild(clonedWrapper);
  spotlightContainer.appendChild(spotlightArea);
  
  // Replace grid with spotlight
  videosGrid.parentElement.style.display = 'grid';
  videosGrid.parentElement.style.gridTemplateColumns = '1fr';
  videosGrid.parentElement.innerHTML = '';
  videosGrid.parentElement.appendChild(spotlightContainer);
  
  console.log('✓ Spotlight mode activated');
}

/**
 * Return to grid view
 */
function setGridMode() {
  console.log('📱 Returning to grid view');
  
  currentViewMode = 'grid';
  
  const spotlightContainer = document.querySelector('.spotlight-container');
  if (spotlightContainer) {
    spotlightContainer.remove();
  }
  
  // Recreate normal grid
  const videosContainer = document.querySelector('.videos-container');
  videosContainer.innerHTML = '<div id="videosGrid" class="videos-grid"></div>';
  
  // Re-add all video elements
  document.querySelectorAll('[id^="video-"]').forEach(video => {
    const wrapper = video.closest('.video-wrapper');
    if (wrapper && !wrapper.closest('.spotlight-container')) {
      const videosGrid = document.getElementById('videosGrid');
      if (videosGrid && !videosGrid.contains(wrapper)) {
        videosGrid.appendChild(wrapper.cloneNode(true));
      }
    }
  });
  
  console.log('✓ Returned to grid view');
}

/**
 * Get current view mode
 */
export function getCurrentViewMode() {
  return currentViewMode;
}
