import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css'; // Assuming your css file is here
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import { renameStoredKeys } from './lib/oldNames';
import { pagePlugins } from './plugins/page';

renameStoredKeys(); // before anything reads what is stored

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Could not find root element to mount to');
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <App plugins={pagePlugins} />
    </ErrorBoundary>
  </React.StrictMode>,
);
