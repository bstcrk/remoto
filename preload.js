const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    getDesktopSources: () => ipcRenderer.invoke('get-desktop-sources'),
    sendMouseEvent: (data) => ipcRenderer.send('mouse-event', data),
    sendKeyboardEvent: (data) => ipcRenderer.send('keyboard-event', data),
});
