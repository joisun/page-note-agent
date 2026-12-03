import { createRoot } from 'react-dom/client';
import '../../extension/theme.js';
import { App } from './App';
import './styles.css';
createRoot(document.getElementById('root')!).render(<App />);
