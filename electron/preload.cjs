'use strict';
// The only bridge between the UI and the operating system. Everything is a narrow, validated call;
// the UI never gets Node.js, the file system or a generic IPC channel.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('holdsight', {
  store: {
    load: () => ipcRenderer.invoke('store:load'),
    save: (data) => ipcRenderer.invoke('store:save', String(data)),
  },
  fetch: (url, init) => ipcRenderer.invoke('net:fetch', String(url), init && typeof init === 'object' ? { method: init.method, headers: init.headers, body: init.body } : {}),
  openExternal: (url) => ipcRenderer.invoke('shell:open', String(url)),
  copy: (text) => ipcRenderer.invoke('clipboard:copy', String(text)),
  info: () => ipcRenderer.invoke('app:info'),
  notify: (title, body) => ipcRenderer.invoke('notify:show', String(title), String(body)),
  saveFile: (name, content) => ipcRenderer.invoke('file:save', String(name), String(content)),
  update: {
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    // returns a function that stops listening
    onProgress: (callback) => {
      const handler = (_event, percent) => callback(Number(percent));
      ipcRenderer.on('update:progress', handler);
      return () => ipcRenderer.removeListener('update:progress', handler);
    },
  },
  setPrefs: (prefs) => ipcRenderer.invoke('app:setPrefs', { background: prefs && prefs.background === true, launchAtLogin: prefs && prefs.launchAtLogin === true }),
});
