// Zloží widget.js pre Scriptable z výpočtov appky (index.html, calc.js) a šablóny. Spusti po každej zmene výpočtov: node skript/widget.mjs
import fs from 'fs';
const s=fs.readFileSync('index.html','utf8'),c=fs.readFileSync('calc.js','utf8'),t=fs.readFileSync('skript/widget-sablona.js','utf8');
const cut=(src,a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);if(i<0||j<0)throw Error('nenašiel som: '+a);return src.slice(i,j).trimEnd()};
const calc=cut(c,'const K=(()=>{','/* ---- radar ---- */').replace('const K=(()=>{','')+'\nconst K={ok,near,learn,proxy,merge,blend,nudge,snow};';
const conf=cut(s,'const M={ald:','let S=load');
const rung=cut(s,'function rungOf','\n}\n')+'\n}';
const zdiel=conf+'\n'+cut(s,'function build(raw,cal,obs){','/* ---------- ikony a scéna')+'\n'+rung;
const uc=cut(s,'let idx=null;','/* ---------- radar ---------- */');
const out={VERZIA:process.argv[2]||new Date().toISOString().slice(0,10),CALC:calc,ZDIEL:zdiel,UCENIE:uc};
const w=t.replace(/__([A-Z]+)__/g,(_,k)=>out[k]);fs.writeFileSync('widget.js',w);console.log(w.length);
