import { readFile, writeFile, readdir, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const source=path.join(root,'web');
const types={
  '.html':'text/html;charset=utf-8','.css':'text/css;charset=utf-8','.js':'text/javascript;charset=utf-8',
  '.mjs':'text/javascript;charset=utf-8','.webmanifest':'application/manifest+json;charset=utf-8',
  '.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.wasm':'application/wasm',
  '.txt':'text/plain;charset=utf-8','.LICENSE':'text/plain;charset=utf-8'
};
const assets={};
async function collect(directory,prefix) {
  const entries=await readdir(directory,{withFileTypes:true});
  for(const entry of entries.sort((a,b)=>a.name.localeCompare(b.name))){
    const file=path.join(directory,entry.name);
    const route=prefix+'/'+entry.name;
    if(entry.isDirectory()){await collect(file,route);continue;}
    const type=types[path.extname(entry.name)];
    if(!type)throw new Error('Missing asset type for '+entry.name);
    const encoding=/^(text|application\/manifest)/.test(type)?'utf8':'base64';
    assets[route]=[type,encoding,await readFile(file,encoding)];
  }
}
await collect(source,'');
const releaseHash=createHash('sha256').update(JSON.stringify(assets)).digest('hex').slice(0,12);
const releasePrefix='/release/'+releaseHash;
const versioned=['/workspace-app.mjs','/workspace-ui.mjs','/workspace-screens.mjs','/ps03.mjs','/lab.mjs','/workspace-data.css'];
for(const asset of versioned) assets[releasePrefix+asset]=assets[asset];
assets['/index.html'][2]=assets['/index.html'][2].replace('/workspace-app.mjs',releasePrefix+'/workspace-app.mjs')
  .replace('/workspace-data.css',releasePrefix+'/workspace-data.css');
assets['/sw.js'][2]=assets['/sw.js'][2].replace('proofline-workspace-v3','proofline-'+releaseHash);
for(const asset of versioned) assets['/sw.js'][2]=assets['/sw.js'][2].replace("'"+asset+"'","'"+releasePrefix+asset+"'");
assets['/']=assets['/index.html'];
const manifest=JSON.parse(await readFile(path.join(root,'.openai/hosting.json'),'utf8'));
const components=['assessment','intelligence','operations','providers','core','storage'];
const core=(await Promise.all(components.map(async file=>
  (await readFile(path.join(root,'worker',file+'.mjs'),'utf8')).replace(/^import .*\n/gm,'').replace(/^export /gm,'')
))).join('\n');
const entry=(await readFile(path.join(root,'worker/index.mjs'),'utf8')).replace(/^import .*\n/gm,'');
const dist=path.join(root,'dist');
await rm(dist,{recursive:true,force:true});
await mkdir(path.join(dist,'server'),{recursive:true});
await mkdir(path.join(dist,'.openai'),{recursive:true});
await writeFile(path.join(dist,'server/index.js'),`const assets = ${JSON.stringify(assets)};\n${core}\n${entry}`);
await writeFile(path.join(dist,'.openai/hosting.json'),JSON.stringify(manifest,null,2)+'\n');
await writeFile(path.join(dist,'server/wrangler.json'),JSON.stringify({
  name:'proofline',main:'index.js',compatibility_date:'2026-05-01',
  d1_databases:[{binding:manifest.d1,database_name:'proofline',database_id:'00000000-0000-0000-0000-000000000000',migrations_dir:'../../drizzle'}]
},null,2)+'\n');
console.log(`Built ${Object.keys(assets).length} routes and the placement API.`);
