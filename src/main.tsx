import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { Stadium3DSDK, registerGlobalStadiumSDK } from './embed/Stadium3DSDK.tsx';
import './index.css';

registerGlobalStadiumSDK();

export { Stadium3DSDK };

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<App />);
}
