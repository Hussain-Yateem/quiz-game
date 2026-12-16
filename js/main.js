import { hostApp } from './host.js';
import { teamApp } from './team.js';
import { displayApp } from './display.js';

const q = new URLSearchParams(location.search);
const root = document.getElementById('root');

if (q.get('d')) displayApp(root, q.get('d'));
else if (q.get('t') && q.get('k')) teamApp(root, q.get('t'), q.get('k'));
else hostApp(root, q);
