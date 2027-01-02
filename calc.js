/* Výpočty Rosničky: váženie modelov podľa meraní a posun dažďa podľa radaru. Bez prístupu k stránke, aby sa dali testovať. */
const K=(()=>{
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

/* ---- radar ---- */
/* paleta RainViewer „Universal Blue“ → dBZ. Slabé odrazy (−10 až 14 dBZ) sú polopriehľadné a spozná ich priehľadnosť. V snímke je uložené dBZ+20, 0 = nič. */
const WEAK=[20,25,30,36,41,46,52,57,62,68,73,78,84,89,94,100,110,120,130,140,150,160,170,180,190];
const PAL=(()=>{const o=[],add=(d,l)=>l.forEach((c,i)=>o.push([...c.split(',').map(Number),d+i]));
  add(15,['136,221,238','108,209,235','81,197,232','54,186,229','27,174,226','0,163,224','0,154,213','0,145,202','0,136,191','0,127,180','0,119,170','0,112,163','0,105,156','0,98,149','0,91,142','0,85,136','0,81,128','0,78,120','0,74,112','0,71,104']);
  add(35,['255,238,0','255,224,0','255,210,0','255,197,0','255,183,0','255,170,0','255,159,0','255,149,0','255,139,0','255,129,0','255,54,0']);return o})();
const seen=new Map();
function near1(r,g,b){const k=r<<16|g<<8|b;let v=seen.get(k);if(v===undefined){let q=1e9;for(const[R,G,B,d]of PAL){const e=(R-r)**2+(G-g)**2+(B-b)**2;if(e<q){q=e;v=d}}seen.set(k,v)}return v}
function dbz(rgba){
  const n=rgba.length/4,o=new Uint8Array(n);
  for(let i=0;i<n;i++){const j=i*4,a=rgba[j+3];if(a<10)continue;
    if(a<230){let k=0;while(k<24&&a>(WEAK[k]+WEAK[k+1])/2)k++;o[i]=10+k}else o[i]=20+near1(rgba[j],rgba[j+1],rgba[j+2])}
  return o;
}
function half(a,n){const m=n>>1,o=new Float32Array(m*m);for(let y=0;y<m;y++)for(let x=0;x<m;x++){const i=2*y*n+2*x;o[y*m+x]=(a[i]+a[i+1]+a[i+n]+a[i+n+1])/4}return o}
/* pohyb zrážok: posun, pri ktorom sa snímky najlepšie prekrývajú. frames od najstaršej, krok v minútach. Výsledok v bodoch za minútu. */
function motion(frames,n,step,kmpx){
  const m=n>>2,small=frames.map(f=>half(half(f,n),n>>1)),gap=Math.min(2,small.length-1);if(gap<1)return null;
  const R=Math.min(m>>2,Math.ceil(130/60*step*gap/(kmpx*4))),pairs=[];for(let i=small.length-1;i-gap>=0&&pairs.length<4;i--)pairs.push([small[i-gap],small[i]]);
  let wet=0;for(const v of small[small.length-1])if(v>=20)wet++;if(wet<20)return null;
  const S=[];let best=-2,bx=0,by=0;
  for(let dy=-R;dy<=R;dy++)for(let dx=-R;dx<=R;dx++){
    let c=0;for(const[a,b]of pairs){let ab=0,aa=0,bb=0,sa=0,sb=0,k=0;
      for(let y=R;y<m-R;y+=2)for(let x=R;x<m-R;x+=2){const u=a[(y-dy)*m+x-dx],v=b[y*m+x];ab+=u*v;aa+=u*u;bb+=v*v;sa+=u;sb+=v;k++}
      const va=aa-sa*sa/k,vb=bb-sb*sb/k;c+=va>1&&vb>1?(ab-sa*sb/k)/Math.sqrt(va*vb):0}
    c/=pairs.length;S.push(c);if(c>best){best=c;bx=dx;by=dy}}
  const at=(x,y)=>Math.abs(x)>R||Math.abs(y)>R?null:S[(y+R)*(2*R+1)+x+R];
  const sub=(l,c,r)=>l===null||r===null||l+r-2*c===0?0:Math.max(-.5,Math.min(.5,.5*(l-r)/(l-2*c+r)));
  if(best<.3)return null;
  const q=4/(step*gap);
  return{x:(bx+sub(at(bx-1,by),best,at(bx+1,by)))*q,y:(by+sub(at(bx,by-1),best,at(bx,by+1)))*q,c:best};
}
/* dážď v bode (px,py) o L minút: pozrie sa proti smeru pohybu, okolie rastie s časom */
function ahead(f,n,v,px,py,L,kmpx){
  const x0=px-v.x*L,y0=py-v.y*L,r=Math.max(1.5,(1.5+.1*L)/kmpx),R=Math.ceil(r);let k=0,sum=0;
  if(x0-R<0||y0-R<0||x0+R>=n||y0+R>=n)return null;
  for(let y=-R;y<=R;y++)for(let x=-R;x<=R;x++)if(x*x+y*y<=r*r){const z=f[Math.round(y0+y)*n+Math.round(x0+x)];k++;sum+=z?z-20:-33}
  return Math.max(-15,sum/k);
}
/* Šanca na zrážky o L minút z odrazu (dBZ), šance modelov (%) a pozorovania.
   Koeficienty: logistická regresia na 16 staniciach SHMÚ, december 2026 (súčasnosť, +30 a +60 min).
   Radar sám v horách a v zime veľa dažďa nevidí. `seen`: {wet, age v min, eq vzdialenosť v km} alebo {sure:true} od človeka na mieste. */
function chance(z,prob,L=0,seen=null){
  if(seen?.sure&&seen.wet){z=Math.max(z,8);prob=Math.max(prob,40)} // človek vidí dážď: radar alebo modely ho zjavne podcenili
  const k=Math.min(1,Math.max(0,(L-30)/30));
  let x=-3.35+.6*k+(.73-.38*k)*(z+15)/10+(.66+.09*k)*Math.log((prob+3)/(103-prob));
  if(seen){
    const a=L+seen.age, own=a<30?1.8+(30-a)*.05:Math.max(.3,1.8-(a-30)*.027), nb=a<30?.75:Math.max(.2,.75-(a-30)*.008), g=seen.sure?1:Math.exp(-seen.eq/6);
    x+=seen.wet?own*g+nb*(1-g):-.3*g;
    if(seen.sure)x+=(seen.wet?3:-5)*Math.exp(-a/20);
  }
  return 1/(1+Math.exp(-x));
}
return{ok,dist,near,learn,proxy,merge,blend,nudge,snow,dbz,motion,ahead,chance};
})();
if(typeof module!=='undefined')module.exports=K;
