// Bundle the native files into a local, dependency-free browser test harness.
// Neither the renderer nor its HTML output is included in the WeChat package.
import {readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,relative} from 'node:path'
const root=fileURLToPath(new URL('../',import.meta.url))
const src=join(root,'miniprogram')
const files={}
for(const entry of readdirSync(src,{recursive:true,withFileTypes:true})) {
  if(!entry.isFile())continue
  const path=join(entry.parentPath,entry.name)
  const name='/'+relative(src,path).replaceAll('\\','/')
  const content=readFileSync(path)
  files[name]=name.startsWith('/assets/')
    ? 'data:image/'+(name.endsWith('png')?'png':'svg+xml')+';base64,'+content.toString('base64')
    : content.toString('utf8')
}
const shell=readFileSync(join(root,'scripts/preview-shell.html'),'utf8')
const runtime=readFileSync(join(root,'scripts/preview-runtime.js'),'utf8')
const bundle=JSON.stringify(files).replaceAll('<','\\u003c')
writeFileSync(join(root,'preview.html'),shell.replace('/*PREVIEW*/',()=> 'const files='+bundle+'\n'+runtime))
console.log('预览已生成 '+join(root,'preview.html'))
