import { chromium } from 'playwright';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const ROOT='/home/user/shopping-list/shopping-list-site';
const server=http.createServer((req,res)=>{const p=path.join(ROOT,decodeURIComponent(new URL(req.url,'http://x').pathname).replace(/^\/+/,'')||'index.html');if(!fs.existsSync(p)||fs.statSync(p).isDirectory()){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html; charset=utf-8'});fs.createReadStream(p).pipe(res);});
await new Promise(r=>server.listen(0,r));
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
for (const vp of [{width:390,height:844},{width:1400,height:900}]){
const ctx=await b.newContext({viewport:vp,locale:'he-IL'});
await ctx.route(/supabase\.(co|js)|fonts\.|\/api\/prices/,r=>r.abort());
await ctx.addInitScript(()=>{localStorage.setItem('yamh_app_v1',JSON.stringify({user:{name:'בודק',email:'',offline:true}}));localStorage.setItem('yam_tour165','1');});
const page=await ctx.newPage();
await page.goto('http://localhost:'+server.address().port+'/index.html');await page.waitForTimeout(2500);
await page.evaluate(()=>{curList().items=[{n:'חלב',q:1,done:true},{n:'לחם',q:1,done:false}];render();});
const out={};
for(const t of ['list','home','prices','hist','receipt','stores']){
 out[t]=await page.evaluate(async(t)=>{try{setTab(t);}catch(e){return 'ERR '+e.message;}await new Promise(r=>setTimeout(r,500));
  const vis=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!='hidden'&&!e.closest('#hMenu,#meOverlay')};
  return [...new Set([...document.querySelectorAll('button,a,[role=button],.tab')].filter(vis).map(e=>((e.id?'#'+e.id+' ':'')+(e.textContent.trim().replace(/\s+/g,' ')||e.getAttribute('aria-label')||e.title||'')).slice(0,50)).filter(x=>x.trim()))];},t);}
console.log(JSON.stringify(vp.width),JSON.stringify(out));
await ctx.close();}
await b.close();server.close();
