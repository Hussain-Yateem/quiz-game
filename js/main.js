import { hostApp } from './host.js';
import { teamApp } from './team.js';
import { displayApp } from './display.js';
import { soloApp } from './solo.js';
import { voterApp } from './voter.js';
import { certApp } from './cert.js';
import { applyTheme, getTheme } from './fx.js';

const q = new URLSearchParams(location.search);
const root = document.getElementById('root');
applyTheme(getTheme());

if (q.get('d')) displayApp(root, q.get('d'));
else if (q.get('t') && q.get('k')) teamApp(root, q.get('t'), q.get('k'));
else if (q.get('v')) voterApp(root, q.get('v'));
else if (q.get('cert')) certApp(root, q.get('cert'), Number(q.get('p') || 1));
else if (q.get('solo') != null) soloApp(root);
else hostApp(root, q);
