import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { setIconPath } from '@awesome.me/webawesome/dist/utilities/base-path.js';

setIconPath('/icons');
const darkMode = window.matchMedia('(prefers-color-scheme: dark)');
const updateColorScheme = () => document.documentElement.classList.toggle('wa-dark', darkMode.matches);
updateColorScheme();
darkMode.addEventListener('change', updateColorScheme);

bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));
