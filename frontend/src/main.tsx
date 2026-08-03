import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

const root = document.getElementById('root');
// A missing #root is a silent white screen otherwise — the single most
// confusing five minutes in a fresh checkout.
if (!root) throw new Error('index.html is missing <div id="root"></div>');

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
