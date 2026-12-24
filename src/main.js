import './ui.js';
import { start, plain } from './world.js';
start().catch(e => { console.warn('3D view unavailable, showing the simple page.', e); plain(); });
