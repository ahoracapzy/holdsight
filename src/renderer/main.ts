import { boot } from './ui/app.js';

const root = document.getElementById('app');
if (root) {
  boot(root).catch((err) => {
    // Last-resort screen so a startup bug never leaves a blank window.
    const box = document.createElement('pre');
    box.className = 'fatal';
    box.textContent = `Holdsight could not start.\n\n${err instanceof Error ? err.message : String(err)}`;
    root.replaceChildren(box);
  });
}
