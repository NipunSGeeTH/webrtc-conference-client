// Utility functions for media handling

// Check if mediaDevices API is available
export function checkMediaDevicesSupport() {
  if (!navigator.mediaDevices) {
    console.error('mediaDevices API not available. This is required for camera/screen sharing.');
    console.log('Possible causes:');
    console.log('1. Page is loaded over HTTP (not HTTPS)');
    console.log('2. Page is not on localhost');
    console.log('3. Browser does not support mediaDevices API');
    throw new Error(
      'Camera/Screen sharing requires HTTPS or localhost.\n\n' +
      'You are accessing from: ' + window.location.origin + '\n\n' +
      'Solutions:\n' +
      '1. Access via https:// instead of http://\n' +
      '2. Access via localhost:8002 instead of IP address\n' +
      '3. Use a tool like ngrok for secure tunneling'
    );
  }
}
