import './ui.js';
import { start } from './world.js';
start().catch(e => { console.warn('3D view unavailable, showing the simple page.', e); document.documentElement.classList.remove('gl'); });
