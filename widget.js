// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: yellow; icon-glyph: cloud-sun-rain;

/* Rosnička: widget predpovede počasia pre Scriptable. Verzia 2027-01-02.
   Nič tu netreba meniť. Miesto a farby sa vyberú po spustení skriptu v appke Scriptable.
   Zložené príkazom `node skript/widget.mjs` z tých istých výpočtov, aké má https://rykardosj.github.io/pocasie/ */

const WEB='https://rykardosj.github.io/pocasie/';

const ok=v=>typeof v==='number'&&isFinite(v);
const HR=3600, DAY=86400, hod=t=>Math.floor(t/HR)%24;

/* vzdialenosť stanice v „ekvivalentných“ km: 15 m výšky sa ráta ako 1 km */
function dist(a,b){const r=Math.PI/180,x=(b.lon-a.lon)*r*Math.cos((a.lat+b.lat)/2*r),y=(b.lat-a.lat)*r;return 6371*Math.hypot(x,y)}
function near(p,stations,max=3){
  return stations.map(s=>{const km=dist(p,s);return{...s,km,eq:km+(ok(p.el)&&ok(s.el)?Math.abs(p.el-s.el)/15:5)}}).filter(s=>s.eq<60).sort((a,b)=>a.eq-b.eq).slice(0,max);
}

/* chyba a odchýlka každého modelu z meraní pred časom `te`; novšie dni vážia viac */
function learn(t,obs,F,te,{win=30,tau=7,blk=2,shr=3}={}){
  const out={};
  for(const m in F){
    const f=F[m],H=Array(24).fill(0),W=Array(24).fill(0),q=[];let S=0,N=0,Z=0;
    t.forEach((x,i)=>{if(x>=te||x<te-win*DAY||!ok(f[i])||!ok(obs[i]))return;
      const w=Math.exp(-(te-x)/DAY/tau),e=f[i]-obs[i],h=hod(x);H[h]+=w*e;W[h]+=w;S+=w*e;Z+=w*Math.abs(e);N+=w;q.push([h,w,e])});
    if(q.length<72)continue;
    const all=S/N,n=N/24;
    const b=H.map((_,h)=>{let a=0,w=0;for(let k=-blk;k<=blk;k++){const j=(h+k+24)%24;a+=H[j];w+=W[j]}const c=2*blk+1;return(a/c+shr*all)/(w/c+shr)*n/(n+shr)});
    let e2=0;q.forEach(([h,w,e])=>{const r=e-.5*b[h];e2+=w*r*r});
    out[m]={b,e:e2/N,mae:Z/N};
  }
  return out;
}
/* model bez starších predpovedí: chyba z najkratších predpovedí, zväčšená tak, ako rastie s časom ostatným modelom, najviac však rovnaká dôvera ako v najlepší overený model */
function proxy(A,Q,m){
  if(A[m]||!Q[m])return A;
  const r=Object.keys(A).filter(x=>Q[x]).map(x=>A[x].e/Q[x].e).sort((a,b)=>a-b);if(!r.length)return A;
  return{...A,[m]:{...Q[m],e:Math.max(Math.min(...Object.values(A).map(x=>x.e)),Q[m].e*Math.max(1,r[r.length>>1]))}};
}
/* spojí výsledky z viacerých staníc: [{eq, L}] */
function merge(list){
  const o={};let far=1;
  for(const {eq,L} of list){const w=1/(5+eq);for(const m in L){const x=o[m]??={b:Array(24).fill(0),e:0,mae:0,w:0};x.w+=w;x.e+=w*L[m].e;x.mae+=w*L[m].mae;const g=.5*Math.exp(-eq/8);L[m].b.forEach((v,h)=>x.b[h]+=w*g*v)}}
  for(const m in o){o[m].e/=o[m].w;o[m].mae/=o[m].w;o[m].b=o[m].b.map(v=>v/o[m].w)}
  return o;
}
/* vážený priemer modelov. A: naučené z predpovedí deň vopred, B: tri dni vopred */
function blend(t,F,A={},B={},now=t[0]){
  const ms=Object.keys(F),end={};ms.forEach(m=>{end[m]=-1;F[m].forEach((v,i)=>{if(ok(v))end[m]=i})});
  const last=Math.max(...Object.values(end));
  const med=X=>{const v=ms.map(m=>X[m]?.e).filter(ok).sort((a,b)=>a-b);return v.length?v[v.length>>1]:1};
  const da=med(A),db=med(B);
  const w=(m,i)=>{
    const L=(t[i]-now)/HR,mix=Math.min(1,Math.max(0,(L-30)/36)),p=L>120?1:2;
    const a=((A[m]?.e??da)+.15)**-3,b=((B[m]?.e??db)+.15)**-p;
    return(a*(1-mix)+b*mix)*(end[m]===last?1:Math.min(1,(end[m]-i+1)/6))};
  const val=t.map((x,i)=>{let s=0,n=0;const L=(x-now)/HR,k=L>120?.5:1;
    for(const m of ms)if(ok(F[m][i])){const g=w(m,i),c=(L>48?B[m]:A[m])||A[m]||B[m];s+=g*(F[m][i]-k*(c?.b[hod(x)]||0));n+=g}return n?s/n:null});
  return{val,w};
}
/* oprava najbližších hodín podľa práve nameranej odchýlky */
function nudge(t,val,res,at,eq){
  const g=Math.exp(-eq/8),a=(.4+.3*g)*Math.exp(-Math.max(0,eq-15)/20),tau=3+3*g;
  return val.map((v,i)=>{const L=(t[i]-at)/HR;return ok(v)&&L>=0&&L<24?v+a*Math.exp(-L/tau)*res:v});
}

/* Pravdepodobnosť, že zrážky padajú ako sneh.
   a: podiel snehu v zrážkach podľa modelov, ktoré ho počítajú (hodina a jej susedia), T: predpovedaná teplota, mm: zrážky za hodinu,
   seen: {snow 0..1, h hodín od merania, eq km} druh zrážok nameraný na blízkej stanici.
   Koeficienty: logistická regresia na 27 staniciach SHMÚ, december 2026. Silnejšie zrážky vzduch ochladia k nule a dážď prejde do snehu. */
function snow(a,T,mm,seen=null){
  if(!ok(T)||T>4)return 0;
  if(!ok(a))a=Math.min(1,Math.max(0,.5-(T-1)*.4));
  let x=-.65+3.75*a-.8*Math.max(-2,T)+1.4*Math.log(Math.min(3,Math.max(.1,mm||0))+.05);
  if(seen&&seen.h>-2&&seen.h<24)x+=(2*seen.snow-1)*3*Math.exp(-Math.max(0,seen.h)/9-seen.eq/15);
  return 1/(1+Math.exp(-x));
}
const K={ok,near,learn,proxy,merge,blend,nudge,snow};
const H=36e5,mean=a=>{a=a.filter(ok);return a.length?a.reduce((x,y)=>x+y,0)/a.length:null};
const deg=v=>ok(v)?String(Math.round(v)||0).replace('-','−')+'°':'–',num=(v,d=1)=>ok(v)?v.toFixed(d).replace('.',','):'–';
const M={ald:'chmi_aladin_central_europe_2km',d2:'dwd_icon_d2',eu:'dwd_icon_eu',ifs:'ecmwf_ifs',ai:'ecmwf_aifs025_single',wn3:'google_weathernext3_ensemble_mean'}, MS=Object.keys(M);
const NM={ald:'ALADIN',d2:'ICON-D2',eu:'ICON-EU',ifs:'ECMWF IFS',ai:'ECMWF AIFS',wn3:'Google WeatherNext 3'};
const VARS='temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,precipitation_probability,weather_code,wind_speed_10m,wind_gusts_10m,is_day,snowfall';
function build(raw,cal,obs){
  const tz=raw.timezone||'Europe/Bratislava', h=raw.hourly, ts=h.time, t=ts.map(x=>x*1000);
  const kf=new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'}), hf=new Intl.DateTimeFormat('en-GB',{timeZone:tz,hour:'2-digit',hourCycle:'h23'});
  const key=x=>kf.format(x), hour=x=>+hf.format(x);
  const col=(v,m)=>h[v+'_'+M[m]]||[];
  const dk=t.map(key), dkp=t.map(x=>key(x-1));       // zrážky sú súčet za predošlú hodinu
  const series=v=>{const o={};for(const m of MS){const c=col(v,m);if(c.some(ok))o[m]=t.map((_,i)=>c[i]??null)}return o};
  const T=series('temperature_2m'),R=series('precipitation'),W=series('wind_speed_10m'),now=Date.now()/1000;
  const avg=o=>t.map((_,i)=>mean(MS.map(m=>o[m]?.[i])));
  // model, ktorý sedí s pozorovaním, má 6 hodín väčšiu váhu pri zrážkach; prednosť postupne slabne
  let hit=null;
  if(obs){const i=ts.findIndex(x=>x>=obs.at/1000),y=[],n=[];if(i>0)for(const m of Object.keys(R))if(ok(R[m][i]))((R[m][i]>=.1)===obs.wet?y:n).push(m);hit={y,n}}
  const mix=!!(hit&&hit.y.length&&hit.n.length),trust=(m,i)=>{if(!mix||!hit.n.includes(m))return 1;const L=(t[i]-obs.at)/H,g=obs.sure?.3:.6;return L<0?1:Math.min(1,g+(1-g)*L/6)};
  const wavg=o=>t.map((_,i)=>{let a=0,b=0;for(const m in o)if(ok(o[m][i])){const w=trust(m,i);a+=w*o[m][i];b+=w}return b?a/b:null});
  const PR=series('precipitation_probability');
  const pick=v=>t.map((_,i)=>{const order=['d2','eu','ifs','ald'];if(mix&&t[i]<obs.at+6*H)order.sort((a,b)=>trust(b,i)-trust(a,i));for(const m of order)if(ok(col(v,m)[i]))return col(v,m)[i];return null});
  const B=K.blend(ts,T,cal?.A,cal?.B,now);let temp=B.val;
  if(cal?.res&&now-cal.res.at<9000)temp=K.nudge(ts,temp,cal.res.v,cal.res.at,cal.res.eq);
  const f={tz,t,dk,hour,T,R,PR,temp,w:B.w,rain:wavg(R),hit,wind:avg(W),gust:avg(series('wind_gusts_10m')),prob:wavg(PR),prob0:avg(PR),day:pick('is_day'),hum:pick('relative_humidity_2m')};
  f.code=pick('weather_code').map((c,i)=>{const p=f.prob[i],r=f.rain[i];
    if(c>=51&&c<95&&ok(p)&&p<25&&r<.1)return 3;
    if(c<51&&p>=60&&r>=.2)return f.temp[i]<.8?71:61;
    return c});
  // druh zrážok: 0 dážď, 1 sneh, .5 oboje. Google a AIFS sneh od dažďa nerozlišujú, preto rozhodujú len modely, ktoré sneženie počítajú
  const SN=['ald','d2','eu','ifs'].map(m=>[col('precipitation',m),col('snowfall',m)]),d0=cal?.druh;
  f.wt=t.map((_,i)=>{const a=mean(SN.map(([p,s])=>{let P=0,Q=0;for(let j=Math.max(0,i-1);j<=i+1;j++)if(ok(p[j])&&ok(s[j])){P+=p[j];Q+=s[j]/.7}return P>=.1?Math.min(1,Q/P):null})),
    q=K.snow(a,f.temp[i],f.rain[i],d0?{snow:d0.v,h:(ts[i]-d0.at)/3600,eq:d0.eq}:null);return q>.6?1:q<.2?0:.5});
  f.code=f.code.map((c,i)=>{const k=c>=51&&c<95&&![56,57,66,67].includes(c)?kind(c):'';if(!k)return c;const w=f.wt[i],r=f.rain[i];return w===.5?68:w===1&&k==='rain'?(r>=2?75:r>=1?73:71):w===0&&k==='snow'?(r>=4?65:r>=1.5?63:61):c});
  // pocitová teplota: rozdiel oproti skutočnej z modelu, pripočítaný k predpovedi
  f.feel=t.map((_,i)=>{const d=mean(MS.map(m=>{const a=col('apparent_temperature',m)[i],b=col('temperature_2m',m)[i];return ok(a)&&ok(b)?a-b:null}));return ok(f.temp[i])&&d!==null?f.temp[i]+d:null});
  const AT=series('apparent_temperature');
  const dd=raw.daily||{}, sun=v=>{const k=Object.keys(dd).find(k=>k.startsWith(v)&&dd[k]?.some(ok));const o={};(k?dd[k]:[]).forEach(x=>{if(x)o[key(x*1000)]=x*1000});return o};
  f.rise=sun('sunrise');f.set=sun('sunset');
  f.days=[...new Set(dk)].map(k=>{
    const I=[],J=[];dk.forEach((d,i)=>{if(d===k)I.push(i)});dkp.forEach((d,i)=>{if(d===k)J.push(i)});
    if(I.length<20||I.filter(i=>ok(f.temp[i])).length<20)return null;
    const mm=(a,x)=>{const v=x.map(i=>a[i]).filter(ok);return v.length>=I.length*.9?[Math.min(...v),Math.max(...v)]:null};
    const sum=(a,x)=>{const v=x.map(i=>a[i]).filter(ok);return v.length>=x.length*.9?v.reduce((p,q)=>p+q,0):null};
    const mod=MS.filter(m=>T[m]).map(m=>({m,r:mm(T[m],I),p:R[m]?sum(R[m],J):null,c:PR[m]?mm(PR[m],J)?.[1]??null:null,w:W[m]?mm(W[m],I)?.[1]??null:null,a:AT[m]?mm(AT[m],I):null,g:B.w(m,I[12])}));
    const use=mod.filter(x=>x.r), [min,max]=mm(f.temp,I)||[null,null];
    let agree=null;
    if(use.length>1){
      const G=use.reduce((a,x)=>a+x.g,0),sd=j=>{const m=use.reduce((a,x)=>a+x.g*x.r[j],0)/G;return Math.sqrt(use.reduce((a,x)=>a+x.g*(x.r[j]-m)**2,0)/G)},d=2*Math.max(sd(0),sd(1));
      const ps=use.map(x=>x.p).filter(ok), wet=ps.length>1&&Math.min(...ps)<.5&&Math.max(...ps)>=3;
      agree=Math.max(1,(d<=1.5?3:d<=3.5?2:1)-(wet?1:0));
    }
    const p=J.map(i=>f.rain[i]).filter(ok).reduce((a,b)=>a+b,0), pr=J.map(i=>f.prob[i]).filter(ok);
    const all=mod.map(x=>x.p).filter(ok);
    return {k,I,min,max,a:mm(f.feel,I),w:mm(f.wind,I)?.[1]??null,gust:mm(f.gust,I)?.[1]??null,rain:p,lo:all.length?Math.min(...all):null,hi:all.length?Math.max(...all):null,prob:pr.length?Math.max(...pr):null,code:summary(f,I.filter(i=>{const x=hour(t[i]);return x>=7&&x<=20}),p),mod,agree,noon:t[I[12]]};
  }).filter(Boolean);
  return f;
}
function summary(f,I,rain){
  const c=I.map(i=>f.code[i]).filter(ok); if(!c.length)return null;
  const wet=c.filter(x=>x>=51);
  if(wet.some(x=>x>=95))return 95;
  if(wet.length&&(rain>=1||wet.length>=4)){const n={};wet.forEach(x=>n[x]=(n[x]||0)+1);return +Object.keys(n).sort((a,b)=>n[b]-n[a]||b-a)[0]}
  if(c.filter(x=>x===45||x===48).length>c.length/2)return 45;
  return Math.round(mean(c.map(x=>x<=3?x:3)));
}
const kind=c=>!ok(c)?'cloud':c<=1?'sun':c===2?'part':c===3?'cloud':c<=48?'fog':c>=95?'storm':(c>=71&&c<=77)||c===85||c===86?'snow':'rain';
const WORD={0:'Jasno',1:'Prevažne jasno',2:'Polooblačno',3:'Zamračené',45:'Hmla',48:'Mrznúca hmla',51:'Slabé mrholenie',53:'Mrholenie',55:'Husté mrholenie',56:'Mrznúce mrholenie',57:'Mrznúce mrholenie',61:'Slabý dážď',63:'Dážď',65:'Silný dážď',66:'Mrznúci dážď',67:'Silný mrznúci dážď',68:'Dážď so snehom',71:'Slabé sneženie',73:'Sneženie',75:'Husté sneženie',77:'Snehové zrná',80:'Slabé prehánky',81:'Prehánky',82:'Prudké prehánky',85:'Snehové prehánky',86:'Silné snehové prehánky',95:'Búrky',96:'Búrky s krúpami',99:'Silné búrky s krúpami'};
function rungOf(f,i){
  const I=[];for(let j=i;j<Math.min(i+12,f.t.length);j++)I.push(j);
  const r=I.slice(1).map(j=>f.rain[j]).filter(ok).reduce((a,b)=>a+b,0),c=summary(f,I,r),k=kind(c),g=Math.max(0,...I.map(j=>f.gust[j]).filter(ok));
  let v={sun:4,part:3,cloud:2,fog:1,rain:r>=5?0:1,snow:r>=5?0:1,storm:0}[k];
  if(g>=75)v=0;else if(g>=55)v=Math.min(v,1);
  return v;
}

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
let idx=null;
async function calibrate(p,raw){
  try{
    if(!idx||Date.now()-idx.got>10*6e4){const j=await get('data/stanice.json');idx={got:Date.now(),s:j.s.map(([id,n,lat,lon,el,at,v,rain,druh])=>({id,n,lat,lon,el,at,v,rain,druh}))}}
    const st=K.near({lat:p.lat,lon:p.lon,el:raw.elevation},idx.s);if(!st.length)return false;
    const done=[];
    for(const s of st)try{done.push({s,c:await learnStation(s)})}catch(e){console.error(e)}
    if(!done.length)return false;
    const A=K.merge(done.map(({s,c})=>({eq:s.eq,L:c.A}))),B=K.merge(done.map(({s,c})=>({eq:s.eq,L:c.B})));
    let res=null;const now=Date.now()/1000,d=done.find(({s})=>ok(s.v)&&now-s.at<9000);
    if(d){ // odchýlka: meranie mínus predpoveď pre samotnú stanicu
      const {s,c}=d,v=K.blend(c.t,c.F,A,B,s.at).val,i=c.t.findIndex((x,i)=>x<=s.at&&c.t[i+1]>s.at);
      if(i>=0&&ok(v[i])&&ok(v[i+1])){const w=(s.at-c.t[i])/3600;res={v:Math.max(-8,Math.min(8,s.v-v[i]*(1-w)-v[i+1]*w)),at:s.at,eq:s.eq,n:s.n,km:s.km,t:s.v}}}
    const g=st.find(s=>ok(s.rain)&&s.eq<15&&now-s.at<3600);
    const e=st.find(s=>ok(s.druh)&&s.eq<30&&now-s.at<12*3600);
    save('rosnicka-cal-'+p.id,{A,B,res,druh:e?{v:e.druh,at:e.at,eq:e.eq,n:e.n}:null,wet:g?{n:g.n,at:g.at,mm:g.rain,eq:g.eq}:null,st:done.map(({s})=>[s.n,Math.round(s.km)])});return true;
  }catch(e){console.error(e);return false}
}
async function learnStation(s){
  const k='rosnicka-st-'+s.id,old=load(k,null);if(old&&Date.now()-old.got<6*H&&(old.v===2||navigator.onLine===false))return old;
  const obs=await get(`data/h/${s.id}.json`);
  const v='temperature_2m,temperature_2m_previous_day1,temperature_2m_previous_day3';
  const h=(await get(`https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${s.lat}&longitude=${s.lon}${ok(s.el)?'&elevation='+s.el:''}&hourly=${v}&models=${Object.values(M)}&past_days=30&forecast_days=2&timeformat=unixtime`)).hourly;
  const F=x=>{const o={};for(const m of MS){const c=h[x+'_'+M[m]];if(c?.some(ok))o[m]=c}return o},y=h.time.map(x=>obs.T[(x-obs.t0)/3600]??null),te=Date.now()/1000;
  const i0=h.time.findIndex(x=>x>te-4*3600),F0=F('temperature_2m');for(const m in F0)F0[m]=F0[m].slice(i0,i0+14);
  const Q=K.learn(h.time,y,F('temperature_2m'),te),c={v:2,got:Date.now(),A:K.proxy(K.learn(h.time,y,F('temperature_2m_previous_day1'),te),Q,'wn3'),B:K.proxy(K.learn(h.time,y,F('temperature_2m_previous_day3'),te),Q,'wn3'),t:h.time.slice(i0,i0+14),F:F0};
  save(k,c);return c;
}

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
