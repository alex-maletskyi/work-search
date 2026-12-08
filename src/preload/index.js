import { contextBridge, ipcRenderer } from 'electron'

const call = (channel) => (arg) => ipcRenderer.invoke(channel, arg)

contextBridge.exposeInMainWorld('api', {
  getProfile: call('profile:get'),
  saveProfile: call('profile:save'),
  listSources: call('sources:list'),
  getResults: call('jobs:results'),
  scan: call('jobs:scan'),
  setStatus: call('status:set'),
  setNote: call('status:note'),
  listTracker: call('tracker:list'),
  openExternal: call('open:external')
})
