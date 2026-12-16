const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('workbenchDesktop', {
  isDesktop: true,
  getNovelRoot: () => ipcRenderer.invoke('desktop:get-novel-root'),
  chooseNovelRoot: () => ipcRenderer.invoke('desktop:choose-novel-root'),
  openNovelFolder: () => ipcRenderer.invoke('desktop:open-novel-folder'),
});
