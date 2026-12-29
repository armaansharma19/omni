import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
/** Writes a small service worker that stores every app file, so Omni opens with no signal. */
const offline = (): Plugin => ({
  name: 'omni-offline', apply: 'build',
  generateBundle(_, bundle) {
    const pub = readdirSync('public').filter(f => f !== 'sw.js')
    const files = ['./', ...Object.keys(bundle).filter(f => f !== 'index.html' && !f.endsWith('.map')).map(f => './' + f), ...pub.map(f => './' + f)]
    const hash = createHash('sha256').update(Object.values(bundle).map(b => b.type === 'chunk' ? b.code : String(b.source)).join('')).update(pub.map(f => readFileSync('public/' + f)).join('')).digest('hex').slice(0, 12)
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const V='omni-${hash}',F=${JSON.stringify(files)};
addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(F.map(u=>new Request(u,{cache:'reload'}))))));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('omni-')&&x!==V).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('message',e=>{if(e.data==='update')skipWaiting()});
addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
if(e.request.mode==='navigate')return e.respondWith(caches.match('./',{ignoreSearch:true}).then(r=>r||fetch(e.request)));
e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request)))});` })
  },
})
export default defineConfig({ base: './', plugins: [react(), offline()], build: { target: 'es2022', chunkSizeWarningLimit: 1600 } })
