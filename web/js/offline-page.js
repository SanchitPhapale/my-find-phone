// Offline fallback page: when the connection returns, go back to the app automatically.
window.addEventListener('online', () => { location.href = 'dashboard.html'; });
