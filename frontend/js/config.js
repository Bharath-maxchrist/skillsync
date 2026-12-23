// If you open the frontend with VS Code "Live Server" (port 5500) instead of the
// FastAPI server, API calls still go to the backend on port 8000.
export const API_BASE =
  ['5500', '5501', '3000'].includes(location.port) || location.protocol === 'file:'
    ? 'http://localhost:8000'
    : '';
