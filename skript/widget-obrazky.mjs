// Nakreslí obrázky počasia a žabku pre widget (widget/*.jpg, widget/*.png) z tej istej scény, akú má appka. Potrebuje Playwright.
import {createRequire} from 'module';import fs from 'fs';
const {chromium}=createRequire(process.env.PW||'/opt/node-tools/node_modules/')('playwright');
const s=fs.readFileSync('index.html','utf8'),cut=(a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
const code=("let sc,$=q=>document.querySelector(q);const ok=v=>typeof v==='number';"+cut('const kind=','const WORD')+cut('const SKY=','const SAY=')).replace('382-r*58','382-r*40').replace(/(304|348|302|346) 106/g,'$1 178').replace('/306*14','/234*14').replace('dn=430-vis','dn=Math.max(0,430-vis-(vis<300?75:0))');
const html=`<style>*{margin:0}:root{--bg:#0a0907}body{background:var(--bg)}#hero{position:relative;overflow:hidden;background:linear-gradient(var(--s1),var(--s2))}svg{position:absolute;inset:0;width:100%;height:100%}#dim{position:absolute;inset:0}.top{padding-top:8px}</style><div id="hero"><div class="top"></div><svg id="scene" viewBox="0 0 390 430" preserveAspectRatio="xMaxYMax slice"></svg><div id="dim"></div></div><script>${code};window.go=scene</script>`;
const b=await chromium.launch(),K={slnko:0,sun:0,part:2,cloud:3,fog:45,rain:61,snow:71,storm:95};delete K.slnko;
const p=await b.newPage({deviceScaleFactor:2});await p.setContent(html);
for(const[fam,w,h,hh]of[['small',170,170,170],['medium',364,170,170],['large',364,382,170]]){
  await p.setViewportSize({width:w,height:h});
  for(const day of[1,0])for(const k in K){
    await p.evaluate(([w,hh,c,day,fam])=>{hero.style.width=w+'px';hero.style.height=hh+'px';go(c,day,2);const l=document.querySelector('#scene').lastElementChild;l.remove();
      dim.style.background=fam==='medium'?'linear-gradient(#0000 34%,#0a0907c0 56%,#0a0907e6)':fam==='small'?'linear-gradient(90deg,#0a090766,#0a090700 75%),linear-gradient(#0000 60%,#0a0907a0)':'linear-gradient(90deg,#0a090755,#0a090700 75%)'},[w,hh,K[k],day,fam]);
    await p.screenshot({path:`widget/${fam}-${day?'den':'noc'}-${k}.jpg`,quality:86,type:'jpeg',animations:'disabled'})}}
await p.setViewportSize({width:180,height:552});
for(let r=0;r<5;r++){await p.evaluate(r=>{document.body.style.background='transparent';hero.style.cssText='width:390px;height:430px';go(0,1,r);const g=document.querySelector('#scene').lastElementChild.outerHTML;let f=document.querySelector('#f');if(!f){f=document.createElement('div');f.id='f';f.style.cssText='position:fixed;inset:0;z-index:9';document.body.append(f)}f.innerHTML=`<svg viewBox="280 144 90 276">${g}</svg>`;hero.style.visibility='hidden'},r);
  await p.screenshot({path:`widget/zaba-${r}.png`,omitBackground:true})}
await b.close();
