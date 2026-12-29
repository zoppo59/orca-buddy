'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ob', {
  call: async (name, ...args) => { const r = await ipcRenderer.invoke('ob', name, args); if (!r.ok) throw new Error(r.error); return r.value; },
  on: (fn) => { ipcRenderer.on('ob-event', (_e, m) => fn(m)); },
});
