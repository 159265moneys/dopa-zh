import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import {build} from 'esbuild';
await fs.rm('dist',{recursive:true,force:true});
await fs.mkdir('dist',{recursive:true});
for (const file of ['index.html','style.css','pinyin.css','manifest.webmanifest','src','assets']) await fs.cp(file,`dist/${file}`,{recursive:true});
await build({entryPoints:['src/app.js'],bundle:true,format:'esm',platform:'browser',target:'es2022',outfile:'dist/src/app.js',minify:true});
const files = [];
async function walk(dir) {
  for (const e of await fs.readdir(dir,{withFileTypes:true})) {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) await walk(p); else files.push(p.replace('dist/','./'));
  }
}
await walk('dist');
const hash = crypto.createHash('sha256');
for (const file of files.sort()) hash.update(await fs.readFile(file.replace('./','dist/')));
const version = hash.digest('hex').slice(0,12);
// Version every module so Safari cannot mix old screens/word banks with a new deployment.
for(const file of files.filter(f=>f.endsWith('.js'))) {
  const path=file.replace('./','dist/');
  const source=await fs.readFile(path,'utf8');
  await fs.writeFile(path,source.replace(/(from\s+['"])(\.\/[^'"]+\.js)(['"])/g,`$1$2?v=${version}$3`));
}
const html=await fs.readFile('dist/index.html','utf8');
await fs.writeFile('dist/index.html',html.replace('./style.css"',`./style.css?v=${version}"`).replace('./pinyin.css"',`./pinyin.css?v=${version}"`).replace('./src/app.js"',`./src/app.js?v=${version}"`));
// Native bundles contain every voice. Web installs the shell immediately and caches voices on use.
const shellFiles=files.filter(f=>!f.startsWith('./assets/speech/')&&!f.startsWith('./assets/pinyin-speech/'));
const precache=['./',...shellFiles,...shellFiles.filter(f=>/\.(js|css)$/.test(f)).map(f=>`${f}?v=${version}`)];
await fs.writeFile('dist/sw.js', `const CACHE='zh-rush-${version}';\nconst FILES=${JSON.stringify(precache)};\nself.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(url=>new Request(url,{cache:'reload'})))).then(()=>self.skipWaiting())));\nself.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('zh-rush-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));\nself.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));}return r;}).catch(()=>caches.match(e.request).then(r=>r||(e.request.mode==='navigate'?caches.match('./index.html'):Response.error()))));});`);
await fs.writeFile('dist/.nojekyll','');
console.log(`Built ${files.length} files · ${version}`);
