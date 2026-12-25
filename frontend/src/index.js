import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import reportWebVitals from './reportWebVitals';
import { reportClientError } from './lib/api';

// Recrify's look: "b" (ink and saffron). The colours for each look are at the end of App.css.
document.documentElement.dataset.look = 'b';

// Errors people hit on the site are sent to the server (a few per page), so the owner can be alerted.
window.addEventListener('error', (e) => { if (e && e.message && !/ResizeObserver loop/.test(e.message)) reportClientError(`${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno || 0})`); });
window.addEventListener('unhandledrejection', (e) => { const r = e && e.reason; const m = (r && (r.message || String(r))) || ''; if (m && !/Failed to fetch|NetworkError|Load failed|couldn't reach/i.test(m)) reportClientError(`Unhandled: ${m}`); });

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
