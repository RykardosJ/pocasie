// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: yellow; icon-glyph: cloud-sun-rain;

/* Rosnička: widget predpovede počasia pre Scriptable. Verzia __VERZIA__.
   Nič tu netreba meniť. Miesto a farby sa vyberú po spustení skriptu v appke Scriptable.
   Zložené príkazom `node skript/widget.mjs` z tých istých výpočtov, aké má https://rykardosj.github.io/pocasie/ */

const WEB='https://rykardosj.github.io/pocasie/';
__CALC__
const H=36e5,mean=a=>{a=a.filter(ok);return a.length?a.reduce((x,y)=>x+y,0)/a.length:null};
const deg=v=>ok(v)?String(Math.round(v)||0).replace('-','−')+'°':'–',num=(v,d=1)=>ok(v)?v.toFixed(d).replace('.',','):'–';
__ZDIEL__

/* ---------- súbory a sieť ---------- */
const fm=FileManager.local(),DIR=fm.joinPath(fm.documentsDirectory(),'rosnicka-widget');
if(!fm.fileExists(DIR))fm.createDirectory(DIR,true);
const file=k=>fm.joinPath(DIR,k.replace(/[^\w.-]/g,'_'));
const load=(k,d)=>{try{const f=file(k+'.json');return fm.fileExists(f)?JSON.parse(fm.readString(f))??d:d}catch(e){return d}};
const save=(k,v)=>{try{fm.writeString(file(k+'.json'),JSON.stringify(v))}catch(e){}};
async function get(url){
  const r=new Request(url.startsWith('http')?encodeURI(url):WEB+url);r.timeoutInterval=12;const j=await r.loadJSON();
  if(!j||j.error||(r.response&&r.response.statusCode>=400))throw new Error(j&&j.reason||'chyba servera');return j;
}
__UCENIE__

/* ---------- nastavenia ---------- */
const FARBY={zlata:{n:'Zlatá',a:'#ffe08a',r:'#ffd36b'},prirodzena:{n:'Prirodzená',a:'#ffffff',r:'#9bcdf7'},ruzova:{n:'Ružová',a:'#ffc3da',r:'#ffabca'}};
let nast=load('nastavenie',{miesto:null,farba:'zlata'});
const C=(h,a=1)=>new Color(h,a);
async function predpoved(p){
  let c=load('raw-'+p.id,null);
  if(!c||Date.now()-c.at>10*6e4)try{
    const raw=await get(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&hourly=${VARS}&daily=sunrise,sunset&models=${Object.values(M)}&forecast_days=7&timezone=auto&timeformat=unixtime`);
    if(!build(raw).days.length)throw new Error('prázdna odpoveď');c={at:Date.now(),raw};save('raw-'+p.id,c);
  }catch(e){console.log('Predpoveď: '+e.message);if(!c)throw e}
  await calibrate(p,c.raw);
  const cal=load('rosnicka-cal-'+p.id,null),g=cal&&cal.wet,obs=g&&Date.now()/1000-g.at<3600?{wet:g.mm>=.02,at:g.at*1000}:null;
  const f=build(c.raw,cal,obs),now=Date.now();if(now>f.t[f.t.length-1]-3*H)throw new Error('staré údaje');
  let i=0;while(i<f.t.length-2&&f.t[i+1]<=now)i++;
  const w=Math.min(1,Math.max(0,(now-f.t[i])/H)),ip=a=>ok(a[i])&&ok(a[i+1])?a[i]*(1-w)+a[i+1]*w:a[i],n=w>.5?i+1:i;
  // kód dažďa platí za predošlú hodinu, preto sa berie z ďalšieho kroku
  const kod=j=>f.code[j+1]>=51?f.code[j+1]:f.code[j]>=51?3:f.code[j];
  const hod=[0,1,2,3,4,5,6,7].map(k=>i+k).filter(j=>j<f.t.length-1).map((j,k)=>({t:k?f.hour(f.t[j])+':00':'Teraz',code:k?kod(j):f.code[n],day:f.day[j]??1,temp:k?f.temp[j]:ip(f.temp),prob:f.prob[j+1],mm:f.rain[j+1]}));
  const tri=[1,2,3].map(k=>i+k).filter(j=>j<f.t.length);
  return{f,i,at:c.at,temp:ip(f.temp),feel:ip(f.feel),wind:ip(f.wind),code:f.code[n],day:f.day[n]??1,rung:rungOf(f,i),dnes:f.days.find(d=>d.k===f.dk[i]),dni:f.days.filter(d=>d.k>f.dk[i]),hod,p3:Math.max(...tri.map(j=>f.prob[j]).filter(ok),0),mm3:tri.map(j=>f.rain[j]).filter(ok).reduce((a,b)=>a+b,0)};
}

/* ---------- kreslenie ---------- */
async function obrazok(n){
  const f=file(n);if(fm.fileExists(f))return fm.readImage(f);
  const r=new Request(WEB+'widget/'+n);r.timeoutInterval=12;const im=await r.loadImage();if(r.response&&r.response.statusCode>=400)throw new Error('obrázok '+n);fm.writeImage(f,im);return im;
}
/* pozadie s počasím a žabka na priečke podľa toho, aké bude najbližších 12 hodín */
async function pozadie(w,fam,x){
  try{
    const S={small:[170,170,56,158,6],medium:[364,170,60,158,10],large:[364,382,58,152,214]}[fam];
    const bg=await obrazok(`${fam}-${x.day?'den':'noc'}-${kind(x.code)}.jpg`),zaba=await obrazok(`zaba-${x.rung}.png`);
    const d=new DrawContext();d.size=new Size(S[0],S[1]);d.opaque=true;d.respectScreenScale=true;
    d.drawImageInRect(bg,new Rect(0,0,S[0],S[1]));const h=S[3]-12,z=h*zaba.size.width/zaba.size.height;
    d.drawImageInRect(zaba,new Rect(S[0]-z-8,S[1]-h-S[4],z,h));w.backgroundImage=d.getImage();
  }catch(e){console.log('Pozadie: '+e.message);const g=new LinearGradient();g.colors=[C('#1c2739'),C('#0a0907')];g.locations=[0,1];w.backgroundGradient=g}
}
const IK={sun:['sun.max.fill','moon.stars.fill','#ffd257'],part:['cloud.sun.fill','cloud.moon.fill','#e6e2d2'],cloud:['cloud.fill','cloud.fill','#c4cad2'],fog:['cloud.fog.fill','cloud.fog.fill','#c4cad2'],rain:['cloud.rain.fill','cloud.rain.fill','#9bcdf7'],snow:['cloud.snow.fill','cloud.snow.fill','#ffffff'],storm:['cloud.bolt.rain.fill','cloud.bolt.rain.fill','#ffd257']};
function ikona(s,code,day,v,farba=true){const k=IK[kind(code)],q=SFSymbol.named(day?k[0]:k[1]);q.applyFont(Font.systemFont(v));const m=s.addImage(q.image);m.imageSize=new Size(v*1.25,v*1.1);if(farba)m.tintColor=C(k[2]);return m}
function text(s,t,v,farba,o={}){
  const x=s.addText(t);x.font=o.b===0?Font.mediumRoundedSystemFont(v):Font.boldRoundedSystemFont(v);x.textColor=C(farba,o.a??1);x.lineLimit=o.l||1;x.minimumScaleFactor=.65;
  if(o.s){x.shadowColor=C('#000000',.55);x.shadowRadius=2;x.shadowOffset=new Point(0,1)}return x;
}
function stlpce(s,A,F,n){
  const r=s.addStack();A.slice(0,n).forEach((h,k)=>{if(k)r.addSpacer();const c=r.addStack();c.layoutVertically();c.size=new Size(44,0);
    const row=fn=>{const q=c.addStack();q.addSpacer();fn(q);q.addSpacer()};
    row(q=>text(q,h.t,11,'#d9d6cc',{b:0}));c.addSpacer(2);row(q=>ikona(q,h.code,h.day,16));c.addSpacer(2);row(q=>text(q,deg(h.temp),15,'#ffffff'));row(q=>text(q,ok(h.prob)?Math.round(h.prob/5)*5+' %':'–',11,F.r))});
}
const zr=x=>x.p3<10?'Zrážky nečakám':`${Math.round(x.p3/5)*5} %, ${num(x.mm3)} mm`;
const stare=x=>Date.now()-x.at>2*H?`Údaje z ${new Date(x.at).toLocaleTimeString('sk',{hour:'numeric',minute:'2-digit'})}`:null;
function vrch(s,p,x,F,v){
  text(s,p.n,14,F.a,{s:1});const r=s.addStack();r.centerAlignContent();text(r,deg(x.temp),v,F.a,{s:1});r.addSpacer(8);
  const c=r.addStack();c.layoutVertically();text(c,WORD[x.code]||'',15,'#ffffff',{s:1});
  text(c,`${x.dnes?`${deg(x.dnes.min)} až ${deg(x.dnes.max)}, `:''}pocitovo ${deg(x.feel)}`,12,'#f1efe8',{b:0,s:1});text(c,stare(x)||`Vietor ${num(x.wind,0)} km/h`,12,'#f1efe8',{b:0,s:1});
}
async function widget(fam){
  const w=new ListWidget();w.url=WEB;w.refreshAfterDate=new Date(Date.now()+20*6e4);
  const p=nast.miesto,F=FARBY[nast.farba]||FARBY.zlata,lock=fam.startsWith('accessory');let x;
  if(!p){w.backgroundColor=C('#0a0907');text(w,'Rosnička',lock?13:18,F.a);text(w,'Spusti skript v appke Scriptable a vyber miesto.',lock?11:13,'#ffffff',{b:0,l:4});w.url='scriptable:///run/'+encodeURIComponent(Script.name());return w}
  try{x=await predpoved(p)}catch(e){console.log(e.message);w.backgroundColor=C('#0a0907');text(w,'Rosnička',lock?13:18,F.a);text(w,'Predpoveď sa nepodarilo stiahnuť. O chvíľu to skúsim znova.',lock?11:13,'#ffffff',{b:0,l:4});w.refreshAfterDate=new Date(Date.now()+5*6e4);return w}
  if(fam==='accessoryInline'){w.addText(`${deg(x.temp)} ${WORD[x.code]||''}${x.p3>=10?` ${Math.round(x.p3/5)*5} %`:''}`);return w}
  if(fam==='accessoryCircular'){w.addAccessoryWidgetBackground=true;const a=w.addStack();a.addSpacer();ikona(a,x.code,x.day,16,false);a.addSpacer();const b=w.addStack();b.addSpacer();text(b,deg(x.temp),20,'#ffffff');b.addSpacer();return w}
  if(fam==='accessoryRectangular'){const a=w.addStack();a.centerAlignContent();ikona(a,x.code,x.day,15,false);a.addSpacer(4);text(a,`${deg(x.temp)} ${WORD[x.code]||''}`,15,'#ffffff');text(w,x.dnes?`Dnes ${deg(x.dnes.min)} až ${deg(x.dnes.max)}`:p.n,13,'#ffffff',{b:0});text(w,x.p3<10?'Zrážky nečakám':`Zrážky do 3 h: ${Math.round(x.p3/5)*5} %`,13,'#ffffff',{b:0});return w}
  await pozadie(w,fam==='extraLarge'?'large':fam,x);w.setPadding(fam==='medium'?9:12,14,fam==='medium'?8:10,14);
  if(fam==='small'){
    const r=w.addStack(),a=r.addStack();r.addSpacer();a.layoutVertically();a.size=new Size(98,0);
    text(a,p.n,13,F.a,{s:1});text(a,deg(x.temp),44,F.a,{s:1});text(a,WORD[x.code]||'',14,'#ffffff',{s:1,l:2});if(x.dnes)text(a,`${deg(x.dnes.min)} až ${deg(x.dnes.max)}`,13,'#f1efe8',{b:0,s:1});
    a.addSpacer();text(a,stare(x)||'Zrážky do 3 h',11,'#d9d6cc',{b:0,s:1});text(a,zr(x),13,F.r,{s:1});
  }else if(fam==='medium'){
    const r=w.addStack(),a=r.addStack();r.addSpacer();a.layoutVertically();a.size=new Size(Math.min(284,Math.round(Device.screenSize().width*.866)-78),0);vrch(a,p,x,F,38);a.addSpacer();stlpce(a,x.hod,F,5);
  }else{
    const r=w.addStack(),a=r.addStack();r.addSpacer();a.layoutVertically();a.size=new Size(250,0);vrch(a,p,x,F,52);a.addSpacer(6);text(a,'Zrážky do 3 hodín',12,'#d9d6cc',{b:0,s:1});text(a,zr(x),16,F.r,{s:1});
    w.addSpacer();stlpce(w,x.hod,F,6);w.addSpacer(8);
    x.dni.slice(0,4).forEach(d=>{const q=w.addStack();q.centerAlignContent();q.size=new Size(0,23);
      const cell=(b,t,f,o,right=true)=>{const c=q.addStack();c.size=new Size(b,20);c.centerAlignContent();if(right)c.addSpacer();text(c,t,14,f,o);if(!right)c.addSpacer()};
      cell(34,new Date(d.noon).toLocaleDateString('sk',{weekday:'short'}).replace(/^./,z=>z.toUpperCase()),'#ffffff',{},false);ikona(q,d.code,1,15);q.addSpacer();
      cell(84,`${deg(d.min)} až ${deg(d.max)}`,'#ffffff',{});q.addSpacer();cell(60,`${num(d.rain,d.rain<10?1:0)} mm`,F.r,{});q.addSpacer(6);cell(48,ok(d.prob)?Math.round(d.prob)+' %':'–',F.r,{})});
  }
  return w;
}

/* ---------- spustenie v appke: ponuka ---------- */
async function vyber(title,msg,A,cancel='Zavrieť'){const a=new Alert();a.title=title;if(msg)a.message=msg;A.forEach(x=>a.addAction(x));a.addCancelAction(cancel);return a.presentSheet()}
async function oznam(t){const a=new Alert();a.title='Rosnička';a.message=t;a.addAction('Dobre');await a.present()}
async function miesto(){
  const k=await vyber('Pre ktoré miesto?','',['Napísať obec alebo mesto','Použiť moju polohu'],'Späť');if(k<0)return;
  try{
    if(k===1){Location.setAccuracyToHundredMeters();const g=await Location.current();nast.miesto={id:'geo'+g.latitude.toFixed(2)+'_'+g.longitude.toFixed(2),n:'Moja poloha',lat:+g.latitude.toFixed(3),lon:+g.longitude.toFixed(3)};
      try{const r=await Location.reverseGeocode(g.latitude,g.longitude,'sk');if(r[0]&&(r[0].locality||r[0].subLocality))nast.miesto.n=r[0].locality||r[0].subLocality}catch(e){}}
    else{const a=new Alert();a.title='Obec alebo mesto';a.addTextField('napríklad Banská Bystrica');a.addAction('Hľadať');a.addCancelAction('Späť');if(await a.present()<0)return;const q=a.textFieldValue(0).trim();if(q.length<2)return;
      const r=(await get('https://geocoding-api.open-meteo.com/v1/search?count=6&language=sk&name='+q)).results||[];if(!r.length)return oznam('Také miesto som nenašiel.');
      const i=await vyber('Ktoré to je?','',r.map(z=>[z.name,z.admin2||z.admin1,z.country].filter(Boolean).join(', ')),'Späť');if(i<0)return;nast.miesto={id:'g'+r[i].id,n:r[i].name,lat:r[i].latitude,lon:r[i].longitude}}
    save('nastavenie',nast);
  }catch(e){await oznam(k===1?'Polohu sa nepodarilo zistiť. Povoľ ju pre Scriptable v Nastaveniach iPhonu alebo miesto napíš.':'Hľadanie nefunguje. Skontroluj internet.')}
}
async function ponuka(){
  if(!nast.miesto)await miesto();
  for(;;){
    const F=FARBY[nast.farba]||FARBY.zlata,i=await vyber('Rosnička',`Miesto: ${nast.miesto?nast.miesto.n:'nevybrané'}\nFarby: ${F.n}`,['Ukážka malého widgetu','Ukážka stredného widgetu','Ukážka veľkého widgetu','Zmeniť miesto','Zmeniť farby']);
    if(i<0)return;if(i===3){await miesto();continue}
    if(i===4){const k=Object.keys(FARBY),j=await vyber('Farby','',k.map(z=>FARBY[z].n),'Späť');if(j>=0){nast.farba=k[j];save('nastavenie',nast)}continue}
    const w=await widget(['small','medium','large'][i]);await[()=>w.presentSmall(),()=>w.presentMedium(),()=>w.presentLarge()][i]();
  }
}
if(config.runsInWidget||config.runsInAccessoryWidget)Script.setWidget(await widget(config.widgetFamily||'small'));
else await ponuka();
Script.complete();
