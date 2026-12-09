const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('femida', {
  call: (name, arg) => ipcRenderer.invoke('call', name, arg),
  drag: (id) => ipcRenderer.send('drag', id),
  on: (name, fn) => { if (['jobs', 'open', 'update', 'rules'].includes(name)) ipcRenderer.on(name, (_e, arg) => fn(arg)); },
  flush: (draft) => ipcRenderer.sendSync('flush', draft),
});
