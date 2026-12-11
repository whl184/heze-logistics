import { createSSRApp } from 'vue';
import App from './App.vue';
// #ifdef H5
const previousOrigin = import.meta.env.VITE_PREVIOUS_H5_ORIGIN;
const currentOrigin = import.meta.env.VITE_CURRENT_H5_ORIGIN;
if (previousOrigin === window.location.origin && currentOrigin && currentOrigin !== previousOrigin) {
  window.location.replace(currentOrigin + '/' + window.location.hash);
}
// #endif
export function createApp() {
  return { app: createSSRApp(App) };
}
