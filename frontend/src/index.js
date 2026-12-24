import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import reportWebVitals from './reportWebVitals';

// Recrify's look. "a" is used unless the address asks for another one (?look=b), which is only
// for comparing the two looks before one is chosen.
const look = new URLSearchParams(window.location.search).get('look');
document.documentElement.dataset.look = look === 'b' ? 'b' : 'a';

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
