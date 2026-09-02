import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import './styles/global.scss'

const app = createApp(App)
app.use(createPinia())

// 全局错误处理器：组件渲染时抛错会在浏览器 console + electron 主进程同步输出
// 这样下次「只看到渐变背景」时能立刻知道是哪个组件抛了错
app.config.errorHandler = (err, vm, info) => {
  // eslint-disable-next-line no-console
  console.error('[Vue ERR]', info, '\n', err && err.stack ? err.stack : err, vm && vm.$options && vm.$options.__file ? `\nat ${vm.$options.__file}` : '')
  // 尝试在 DOM 上显眼标记一处错误条（仅开发期使用）
  try {
    let el = document.getElementById('__vue_err_banner')
    if (!el) {
      el = document.createElement('div')
      el.id = '__vue_err_banner'
      el.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:99999;background:#c0392b;color:#fff;padding:10px 14px;border-radius:8px;font:12px/1.5 monospace;max-height:40vh;overflow:auto;box-shadow:0 8px 24px rgba(0,0,0,.4);white-space:pre-wrap;'
      document.body.appendChild(el)
    }
    const src = vm && vm.$options
      ? (vm.$options.__file || vm.$options.name || vm.$options._componentTag || '(unknown)')
      : '(no-vm)'
    const stack = err && err.stack ? err.stack.split('\n').slice(0, 4).join('\n') : String(err)
    el.textContent = `[Vue ${info}] ${err && err.message ? err.message : err}\nat ${src}\n${stack}`
  } catch {}
}

app.mount('#app')