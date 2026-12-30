import '@fontsource-variable/inter-tight'
import '@fontsource-variable/hanken-grotesk'
import './app.css'
import { mount } from 'svelte'
import App from './App.svelte'
import { pointing } from './lib/motion.js'

pointing()
export default mount(App, { target: document.getElementById('app') })
