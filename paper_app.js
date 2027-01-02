(function(){
'use strict';
/* ========== 定数 ========== */
const START=500000, KEY='challenge.v1', RATE=0.028/250, RUIN=0.3, DEFAULT_LEAGUE='2026-10-26';
const DATA_BASE='https://hiroakiimanishi-boop.github.io/market-data/';
const LIQ_MC=1e10, LIQ_TV=1e8;
const BOTS=[
  {id:'value',name:'バリュー',ini:'値',col:'var(--b1)',dark:false,motto:'安く買って、待つ',kind:'pick',pick:'value'},
  {id:'momentum',name:'モメンタム',ini:'勢',col:'var(--b2)',dark:false,motto:'強いものはもっと強い',kind:'pick',pick:'momentum'},
  {id:'contra',name:'逆張り',ini:'逆',col:'var(--b3)',dark:true,motto:'下がったものを拾う',kind:'pick',pick:'contra'},
  {id:'hv',name:'高ボラ×利確損切',ini:'波',col:'var(--b4)',dark:true,motto:'＋10%で売り、−5%で逃げる',kind:'pick',pick:'highvol',tp:0.10,sl:0.05},
  {id:'ma',name:'大型MAクロス',ini:'交',col:'var(--b5)',dark:false,motto:'5日線が上の間だけ',kind:'ma',pick:'large'},
  {id:'large',name:'大型ホールド',ini:'大',col:'var(--b6)',dark:false,motto:'大きい会社を持ち続ける',kind:'pick',pick:'large'},
  {id:'lev',name:'レバ3.3倍',ini:'倍',col:'var(--b7)',dark:true,motto:'一発で3倍を狙う',kind:'lev',pick:'highvol',L:3.3},
];
const GROUPS={value:'バリュー',momentum:'モメンタム',highvol:'高ボラ',large:'大型'};
const JW=['日','月','火','水','木','金','土'];
const $=id=>document.getElementById(id);
const jstNow=()=>new Date(Date.now()+9*3600e3);
const isoJa=(iso,y)=>{const [a,b,c]=iso.split('-').map(Number);return (y?a+'/':'')+b+'/'+c+'（'+JW[new Date(a,b-1,c).getDay()]+'）';};
const isoShort=iso=>{const [,b,c]=iso.split('-').map(Number);return b+'/'+c;};
const yen=x=>(x<0?'−':'')+Math.round(Math.abs(x)).toLocaleString('ja-JP')+'円';
const syen=x=>(x>0?'+':x<0?'−':'±')+Math.round(Math.abs(x)).toLocaleString('ja-JP')+'円';
const pct=(x,d)=>x==null?'—':(x>0?'+':x<0?'−':'')+(Math.abs(x)*100).toFixed(d==null?1:d)+'%';
const man=x=>{const v=x/10000;return (Math.abs(v-Math.round(v))<0.05?Math.round(v).toLocaleString('ja-JP'):v.toLocaleString('ja-JP',{maximumFractionDigits:1,minimumFractionDigits:1}))+'万';};
const oku=x=>x==null?'—':x>=1e12?(x/1e12).toFixed(1)+'兆円':Math.round(x/1e8).toLocaleString('ja-JP')+'億円';
const cls=x=>x>0?'pos':x<0?'neg':'';
const fmtPx=x=>x==null?'—':x.toLocaleString('ja-JP',{maximumFractionDigits:1});
const sdOf=a=>{if(!a.length)return 0;const m=a.reduce((p,q)=>p+q,0)/a.length;return Math.sqrt(a.reduce((p,q)=>p+(q-m)*(q-m),0)/a.length);};
const maAt=(c,k,t)=>{if(t<k-1)return null;let s=0;for(let j=t-k+1;j<=t;j++)s+=c[j];return s/k;};
const normText=s=>(s||'').replace(/[Ａ-Ｚａ-ｚ０-９]/g,ch=>String.fromCharCode(ch.charCodeAt(0)-0xFEE0)).replace(/[ぁ-ん]/g,ch=>String.fromCharCode(ch.charCodeAt(0)+0x60)).replace(/[　\s・\-－]/g,'').toLowerCase();

/* ========== 保存 ========== */
const store={orders:[],settings:{lot:100,fill:'open',com:0,goal:1500000,margin:0,league:DEFAULT_LEAGUE},seq:1};
function load(){try{const s=JSON.parse(localStorage.getItem(KEY)||'null');if(s){store.orders=s.orders||[];Object.assign(store.settings,s.settings||{});store.seq=s.seq||(store.orders.length+1);}}catch(e){}}
function save(){try{localStorage.setItem(KEY,JSON.stringify({orders:store.orders,settings:store.settings,seq:store.seq}));}catch(e){}}

/* ========== データ ========== */
let D=null, IND={}, ACC=null, LEAGUE=null;
const ui={focus:'me',group:'cand',mkt:'',sec:'',liq:'1',more:0,drawer:null,side:'buy'};
const NAMES={};  // 検索用 {code:{n,norm}}

function alignRows(rows,dates){
  const m={};rows.forEach(r=>{m[r[0]]=r;});const o=[],h=[],l=[],c=[],v=[];let last=null;let first=-1;
  dates.forEach((d,i)=>{let r=m[d];if(r){if(first<0)first=i;last=r;}else if(last){r=[d,last[4],last[4],last[4],last[4],0];}else{r=null;}o.push(r?r[1]:null);h.push(r?r[2]:null);l.push(r?r[3]:null);c.push(r?r[4]:null);v.push(r?r[5]:0);});
  if(first>0){const f=m[dates[first]][4];for(let i=0;i<first;i++){o[i]=h[i]=l[i]=c[i]=f;}}
  return {o,h,l,c,v,first};
}
function addHist(code,name,rows,extra){
  const a=alignRows(rows,D.dates);const A=D.all[code]||{};
  D.stocks[code]=Object.assign({code,name:name||A.n||code,group:extra&&extra.group||null,sector:extra&&extra.sector||A.sec||'',market:A.m||(extra&&extra.market)||'',meta:Object.assign({score:A.score,pbr:A.pbr,per:A.per,div:A.div,mc:A.mc},extra&&extra.meta||{}),hist:true,first:a.first},a);
  computeIndFor(code);
}
function synthHist(code){
  const A=D.all[code];if(!A||D.stocks[code])return;const s=A.s||[A.c];const n=D.dates.length;const c=new Array(n).fill(s[0]);
  for(let k=0;k<s.length;k++){const i=n-s.length+k;if(i>=0)c[i]=s[k];}
  const last=n-1;const o=c.slice(),h=c.slice(),l=c.slice();o[last]=A.o;h[last]=A.h;l[last]=A.l;const v=new Array(n).fill(0);v[last]=A.v;
  D.stocks[code]={code,name:A.n,group:null,sector:A.sec,market:A.m,meta:{score:A.score,pbr:A.pbr,per:A.per,div:A.div,mc:A.mc},hist:false,first:Math.max(0,n-s.length),o,h,l,c,v};
  computeIndFor(code);
}
function buildD(pp,dj,L){
  const dateSet=new Set(L&&L.dates?L.dates:[]);Object.values(pp.stocks).forEach(v=>v.rows.forEach(r=>dateSet.add(r[0])));
  const dates=[...dateSet].sort();
  const nm={};(dj&&dj.series&&dj.series.n225?dj.series.n225.rows:[]).forEach(r=>{nm[r[0]]=r[1];});let ln=null;const n225=dates.map(d=>{if(nm[d]!=null)ln=nm[d];return ln;});const fn=n225.find(x=>x!=null)||1;for(let i=0;i<n225.length;i++)if(n225[i]==null)n225[i]=fn;
  D={updated:(L&&L.updated)||pp.updated,date:(L&&L.date)||dates[dates.length-1],dates,n225,stocks:{},all:(L&&L.stocks)||{},cand:Object.keys(pp.stocks),hasAll:!!(L&&L.stocks)};
  D.cand.forEach(code=>{const v=pp.stocks[code];addHist(code,v.name,v.rows,{group:v.group,sector:v.sector,meta:v.meta||{}});});
  D.cand.forEach(code=>{if(!D.all[code])D.all[code]=allFromHist(code);});
  Object.keys(D.all).forEach(code=>{NAMES[code]={n:D.all[code].n,norm:normText(D.all[code].n)};});
}
function allFromHist(code){const s=D.stocks[code],I=IND[code],n=D.dates.length-1;return {n:s.name,m:s.market,sec:s.sector,d:D.dates[n],o:s.o[n],h:s.h[n],l:s.l[n],c:s.c[n],v:s.v[n],r1:I.ret1,r5:I.ret5,r20:I.ret20,r60:I.ret60,hi:I.pctHi,rsi:I.rsi,vr:I.volr,ma:I.aboveMa==null?null:(I.aboveMa?1:0),x:I.cross?[I.cross.type,I.cross.days]:null,sd:I.sd,tv:I.tv,s:s.c.slice(-20),score:s.meta.score,pbr:s.meta.pbr,per:s.meta.per,div:s.meta.div,mc:s.meta.mc};}
function computeIndFor(code){
  const s=D.stocks[code];const n=D.dates.length-1;const c=s.c;const ma5=[],ma25=[];for(let t=0;t<=n;t++){ma5.push(maAt(c,5,t));ma25.push(maAt(c,25,t));}
  let cross=null;for(let t=n;t>=25;t--){const a=ma5[t]-ma25[t],b=ma5[t-1]-ma25[t-1];if(a>0&&b<=0){cross={type:'GC',days:n-t};break;}if(a<0&&b>=0){cross={type:'DC',days:n-t};break;}}
  const r=k=>n-k>=0?c[n]/c[n-k]-1:null;const a=Math.max(0,n-59);let hi=0;for(let t=a;t<=n;t++)hi=Math.max(hi,s.h[t]);
  let g=0,ls=0;for(let t=Math.max(1,n-13);t<=n;t++){const d=c[t]-c[t-1];if(d>0)g+=d;else ls-=d;}const rsi=ls===0?100:100-100/(1+g/ls);
  let vs=0,cnt=0;for(let t=n-20;t<n;t++){if(t>=0){vs+=s.v[t];cnt++;}}const volr=cnt&&vs?s.v[n]/(vs/cnt):null;
  const rets=[];for(let t=Math.max(1,n-59);t<=n;t++)rets.push(c[t]/c[t-1]-1);
  let tv=0,tc=0;for(let t=Math.max(0,n-19);t<=n;t++){tv+=s.c[t]*s.v[t];tc++;}
  IND[code]={ret1:r(1),ret5:r(5),ret20:r(20),ret60:r(60),ma5,ma25,cross,hi60:hi,pctHi:c[n]/hi,rsi,volr,sd:sdOf(rets),aboveMa:ma5[n]!=null&&ma25[n]!=null?ma5[n]>ma25[n]:null,tv:tc?tv/tc:0};
  if(!s.hist&&D.all[code]){const A=D.all[code];Object.assign(IND[code],{ret1:A.r1,ret5:A.r5,ret20:A.r20,ret60:A.r60,cross:A.x?{type:A.x[0],days:A.x[1]}:null,pctHi:A.hi,rsi:A.rsi,volr:A.vr,sd:A.sd,aboveMa:A.ma==null?null:!!A.ma,tv:A.tv});}
}
function indOf(code){
  if(IND[code])return IND[code];const A=D.all[code];if(!A)return null;
  return {ret1:A.r1,ret5:A.r5,ret20:A.r20,ret60:A.r60,cross:A.x?{type:A.x[0],days:A.x[1]}:null,pctHi:A.hi,rsi:A.rsi,volr:A.vr,sd:A.sd,aboveMa:A.ma==null?null:!!A.ma,tv:A.tv,ma5:null,ma25:null};
}
function info(code){const s=D.stocks[code];if(s)return s;const A=D.all[code];if(!A)return null;return {code,name:A.n,sector:A.sec,market:A.m,group:null,meta:{score:A.score,pbr:A.pbr,per:A.per,div:A.div,mc:A.mc},hist:false};}
function lastPx(code){const s=D.stocks[code];if(s)return s.c[s.c.length-1];const A=D.all[code];return A?A.c:null;}
function isLiquid(code){const A=D.all[code];return !!A&&(A.mc||0)>=LIQ_MC&&(A.tv||0)>=LIQ_TV;}
const pendingFetch={};
function ensureHist(codes){
  const need=codes.filter(c=>c&&!D.stocks[c]&&D.all[c]);if(!need.length)return Promise.resolve(false);
  if(D.snapshot){need.forEach(synthHist);return Promise.resolve(true);}
  return Promise.all(need.map(code=>{if(pendingFetch[code])return pendingFetch[code];const p=fetch(DATA_BASE+'prices/'+code+'.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw new Error(r.status);return r.json();}).then(h=>{if(!D.stocks[code])addHist(code,h.name,h.rows);}).catch(()=>{synthHist(code);}).finally(()=>{delete pendingFetch[code];});pendingFetch[code]=p;return p;})).then(()=>true);
}

/* ========== ボットの銘柄選び ========== */
function picksAt(kind,t){
  const codes=D.cand.slice();const a=Math.max(0,t-60);const meta=c=>D.stocks[c].meta||{};
  if(kind==='value'){const v=codes.filter(c=>D.stocks[c].group==='value');return (v.length?v:codes).sort((x,y)=>(meta(y).score||0)-(meta(x).score||0)).slice(0,5);}
  if(kind==='momentum'){const l=codes.map(c=>{const p=D.stocks[c].c;let hi=0;for(let j=a;j<=t;j++)hi=Math.max(hi,p[j]);return {c,ret:p[t]/p[a]-1,near:p[t]/hi};});return l.filter(x=>x.near>=0.95).sort((x,y)=>y.ret-x.ret).concat(l.filter(x=>x.near<0.95).sort((x,y)=>y.ret-x.ret)).slice(0,5).map(x=>x.c);}
  if(kind==='contra')return codes.map(c=>({c,ret:D.stocks[c].c[t]/D.stocks[c].c[a]-1})).sort((x,y)=>x.ret-y.ret).slice(0,5).map(x=>x.c);
  if(kind==='highvol')return codes.map(c=>{const p=D.stocks[c].c;const r=[];for(let j=Math.max(1,a);j<=t;j++)r.push(p[j]/p[j-1]-1);return {c,sd:sdOf(r)};}).sort((x,y)=>y.sd-x.sd).slice(0,5).map(x=>x.c);
  if(kind==='large'){const withMc=codes.filter(c=>meta(c).mc);if(withMc.length>=5)return withMc.sort((x,y)=>meta(y).mc-meta(x).mc).slice(0,5);return codes.filter(c=>D.stocks[c].group==='large').slice(0,5);}
  return codes.slice(0,5);
}

/* ========== ボットの売買 ========== */
function runBot(bot,s,e){
  const COM=store.settings.com/100;let cash=START;const pos={};const eq=[];let trades=0;const rebal=t=>t===s||D.dates[t].slice(0,7)!==D.dates[t-1].slice(0,7);
  const buy=(code,amt,px)=>{const q=Math.floor(amt/(px*(1+COM)));if(q<=0)return;cash-=q*px*(1+COM);pos[code]={qty:q,px,stop:bot.sl?px*(1-bot.sl):null,tp:bot.tp?px*(1+bot.tp):null};trades++;};
  const sell=(code,px)=>{cash+=pos[code].qty*px*(1-COM);delete pos[code];trades++;};
  let lev=1,done=false,set=null;
  for(let t=s;t<=e;t++){
    if(bot.kind==='lev'){
      if(t===s||rebal(t))set=picksAt(bot.pick,t);
      if(t>s&&!done){let r=0;set.forEach(c=>{r+=D.stocks[c].c[t]/D.stocks[c].c[t-1]-1;});r/=set.length;lev=lev*Math.max(0,1+bot.L*r);lev-=lev*(bot.L-1)*RATE;if(lev<=RUIN)done=true;}
      eq.push(START*lev);continue;
    }
    if(bot.kind==='ma'){
      if(!set)set=picksAt(bot.pick,s);
      set.forEach(code=>{const st=D.stocks[code];const m5=maAt(st.c,5,t),m25=maAt(st.c,25,t);if(m5==null||m25==null)return;if(pos[code]&&m5<m25)sell(code,st.c[t]);else if(!pos[code]&&m5>m25){const empty=set.filter(c=>!pos[c]).length;buy(code,cash/empty,st.c[t]);}});
    } else {
      if(rebal(t)){const picks=picksAt(bot.pick,t);Object.keys(pos).forEach(code=>{if(!picks.includes(code))sell(code,D.stocks[code].c[t]);});const fresh=picks.filter(code=>!pos[code]);if(fresh.length){const amt=cash/fresh.length;fresh.forEach(code=>buy(code,amt,D.stocks[code].c[t]));}}
      else if(bot.tp||bot.sl){Object.keys(pos).forEach(code=>{const p=pos[code],st=D.stocks[code];if(p.stop&&st.l[t]<=p.stop)sell(code,Math.min(st.o[t],p.stop));else if(p.tp&&st.h[t]>=p.tp)sell(code,Math.max(st.o[t],p.tp));});}
    }
    let v=cash;for(const code in pos)v+=pos[code].qty*D.stocks[code].c[t];eq.push(v);
  }
  const holding=bot.kind==='lev'?(done?[]:set):Object.keys(pos);
  return {eq,holding,trades,ruined:bot.kind==='lev'&&done};
}

/* ========== あなたの口座 ========== */
function idxOf(date){return D.dates.indexOf(date);}
function runAccount(){
  const S=store.settings,COM=S.com/100,lot=S.lot;
  const orders=store.orders.slice().sort((a,b)=>a.ts.localeCompare(b.ts)||a.id-b.id);
  let cash=START;const pos={};let realized=0,changed=false,ruinAt=null,trades=0;
  const byDate={},pre=[];const pend=[];
  orders.forEach(o=>{delete o.status;
    if(!D.stocks[o.code]){o.status='nodata';return;}
    if(o.fill){if(o.fill.date<D.dates[0])pre.push(o);else (byDate[o.fill.date]=byDate[o.fill.date]||[]).push(o);return;}
    if(o.rejected){return;}
    const d=o.ts.slice(0,10);let i=-1;
    if(o.mode==='close'){for(let k=D.dates.length-1;k>=0;k--)if(D.dates[k]<=o.priceDate){i=k;break;}}
    else{i=D.dates.findIndex(x=>x>d);}
    if(i<0){o.status='pending';pend.push(o);}else (byDate[D.dates[i]]=byDate[D.dates[i]]||[]).push(o);
  });
  const equityAt=t=>{let v=cash;for(const c in pos)v+=pos[c].qty*D.stocks[c].c[t];return v;};
  function apply(o,px,t,date){
    const p=pos[o.code]||{qty:0,cost:0,stop:null,tp:null};
    if(o.side==='rule'){if(p.qty>0){p.stop=o.stop;p.tp=o.tp;pos[o.code]=p;}o.fill=o.fill||{date,px:null,qty:0};o.status='filled';return;}
    if(ruinAt!=null&&o.side==='buy'){o.rejected='退場後のため注文できません';return;}
    if(o.side==='buy'){
      let q=o.fill?o.fill.qty:o.qty;
      if(!o.fill){const power=cash+(S.margin?2.3*Math.max(0,equityAt(Math.max(0,t))):0);const maxQ=Math.floor(power/(px*(1+COM))/lot)*lot;if(q>maxQ){q=maxQ;o.note='資金不足のため'+q+'株に減らして約定';}if(q<=0){o.rejected='資金不足で約定できませんでした';delete o.note;changed=true;return;}}
      cash-=q*px*(1+COM);p.cost+=q*px;p.qty+=q;if(o.stop!=null)p.stop=o.stop;if(o.tp!=null)p.tp=o.tp;pos[o.code]=p;
      if(!o.fill){o.fill={date,px,qty:q};if(!D.stocks[o.code].hist)o.fill.approx=true;changed=true;}o.status='filled';trades++;
    } else {
      let q=o.fill?o.fill.qty:Math.min(o.qty,p.qty);
      if(q<=0){if(!o.fill){o.rejected='持っていない銘柄のため売れませんでした';changed=true;}return;}
      const avg=p.cost/p.qty;const pnl=q*(px-avg)-q*px*COM;cash+=q*px*(1-COM);realized+=pnl;p.cost-=q*avg;p.qty-=q;if(p.qty<=0)delete pos[o.code];else pos[o.code]=p;
      if(!o.fill){o.fill={date,px,qty:q,pnl};if(!D.stocks[o.code].hist)o.fill.approx=true;changed=true;}else if(o.fill.pnl==null){o.fill.pnl=pnl;}o.status='filled';trades++;
    }
  }
  pre.sort((a,b)=>a.fill.date.localeCompare(b.fill.date)).forEach(o=>apply(o,o.fill.px,0,o.fill.date));
  const eq=new Array(D.dates.length);
  for(let t=0;t<D.dates.length;t++){
    const date=D.dates[t];const todays=byDate[date]||[];
    todays.filter(o=>o.mode!=='close'&&o.side!=='rule').forEach(o=>apply(o,o.fill?o.fill.px:D.stocks[o.code].o[t],t,date));
    todays.filter(o=>o.side==='rule').forEach(o=>apply(o,null,t,date));
    for(const code in pos){const p=pos[code];if(p.qty<=0)continue;const st=D.stocks[code];const avg=p.cost/p.qty;
      const already=todays.some(o=>o.auto&&o.code===code);if(already)continue;
      if(p.stop!=null&&st.l[t]<=avg*(1-p.stop/100)){const px=Math.min(st.o[t],avg*(1-p.stop/100));const o={id:store.seq++,ts:date+'T15:00',code,side:'sell',qty:p.qty,mode:'open',auto:'損切り'};store.orders.push(o);apply(o,px,t,date);}
      else if(p.tp!=null&&st.h[t]>=avg*(1+p.tp/100)){const px=Math.max(st.o[t],avg*(1+p.tp/100));const o={id:store.seq++,ts:date+'T15:00',code,side:'sell',qty:p.qty,mode:'open',auto:'利確'};store.orders.push(o);apply(o,px,t,date);}
    }
    todays.filter(o=>o.mode==='close'&&o.side!=='rule').forEach(o=>apply(o,o.fill?o.fill.px:D.stocks[o.code].c[t],t,date));
    if(cash<0)cash-=(-cash)*RATE;
    let v=equityAt(t);
    if(ruinAt==null&&v<=START*RUIN&&Object.keys(pos).length){ruinAt=t;for(const code in Object.assign({},pos)){const st=D.stocks[code];const already=todays.some(o=>o.auto==='退場'&&o.code===code);if(!already){const o={id:store.seq++,ts:date+'T15:00',code,side:'sell',qty:pos[code].qty,mode:'close',auto:'退場'};store.orders.push(o);apply(o,st.c[t],t,date);}}v=equityAt(t);}
    eq[t]=v;
  }
  if(changed)save();
  const n=D.dates.length-1;const positions=Object.keys(pos).map(code=>{const p=pos[code];const st=D.stocks[code];const avg=p.cost/p.qty;return {code,name:st.name,qty:p.qty,avg,px:st.c[n],pnl:p.qty*(st.c[n]-avg),stop:p.stop,tp:p.tp,today:p.qty*(st.c[n]-st.c[n-1]),approx:!st.hist};});
  let peak=0,mdd=0;eq.forEach(v=>{peak=Math.max(peak,v);mdd=Math.max(mdd,1-v/peak);});
  const firstTrade=orders.find(o=>o.fill&&o.side==='buy');
  return {eq,cash,positions,realized,pending:pend,ruinAt,trades,mdd,firstDate:firstTrade?firstTrade.fill.date:null,final:eq[n]};
}

/* ========== リーグ ========== */
function runLeague(){
  let s=D.dates.findIndex(d=>d>=store.settings.league);if(s<0)s=0;const e=D.dates.length-1;if(e-s<1)s=Math.max(0,e-1);
  const rows=BOTS.map(b=>{const r=runBot(b,s,e);return Object.assign({bot:b},r,{final:r.eq[r.eq.length-1]});});
  const nk=[];for(let t=s;t<=e;t++)nk.push(START*D.n225[t]/D.n225[s]);
  rows.push({bot:{id:'n225',name:'日経225',ini:'日',col:'var(--muted)',dark:false,motto:'指数に置いただけ'},eq:nk,holding:[],final:nk[nk.length-1],trades:0});
  const meEq=ACC.eq.slice(s,e+1);
  rows.push({bot:{id:'me',name:'あなた',ini:'私',col:'var(--ink)',dark:false,motto:''},eq:meEq,holding:ACC.positions.map(p=>p.code),final:meEq[meEq.length-1],trades:ACC.trades});
  rows.forEach(r=>{let peak=0,mdd=0;r.eq.forEach(v=>{peak=Math.max(peak,v);mdd=Math.max(mdd,1-v/peak);});r.mdd=mdd;});
  rows.sort((a,b)=>b.final-a.final);rows.forEach((r,i)=>{r.rank=i+1;});
  return {s,e,rows,dates:D.dates.slice(s,e+1)};
}

/* ========== SVG 部品 ========== */
function svgEl(tag,attrs,text){const el=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const k in attrs)el.setAttribute(k,attrs[k]);if(text!=null)el.textContent=text;return el;}
function niceStep(range,n){const raw=range/n;const p=Math.pow(10,Math.floor(Math.log10(raw)));const m=raw/p;return (m<1.5?1:m<3.5?2.5:m<7.5?5:10)*p;}
function sparkSvg(arr,color,base){
  const w=100,h=28;const lo=Math.min(...arr,base==null?Infinity:base),hi=Math.max(...arr,base==null?-Infinity:base);const rng=hi-lo||1;
  const x=i=>i/(arr.length-1||1)*w,y=v=>h-2-(v-lo)/rng*(h-4);
  let d='';arr.forEach((v,i)=>{d+=(i?'L':'M')+x(i).toFixed(1)+','+y(v).toFixed(1)+' ';});
  const svg=svgEl('svg',{viewBox:'0 0 '+w+' '+h,class:'spark',preserveAspectRatio:'none','aria-hidden':'true'});
  svg.appendChild(svgEl('path',{d:d+'L'+w+','+h+' L0,'+h+' Z',fill:color,opacity:.12}));
  if(base!=null)svg.appendChild(svgEl('line',{x1:0,x2:w,y1:y(base),y2:y(base),stroke:'var(--line)','stroke-dasharray':'2 2','vector-effect':'non-scaling-stroke'}));
  svg.appendChild(svgEl('path',{d:d.trim(),fill:'none',stroke:color,'stroke-width':1.6,'vector-effect':'non-scaling-stroke','stroke-linejoin':'round'}));
  const last=arr.length-1;svg.appendChild(svgEl('circle',{cx:x(last),cy:y(arr[last]),r:2.2,fill:color}));
  return svg;
}
function sparkOf(code){const s=D.stocks[code];if(s&&s.hist)return s.c.slice(-20);const A=D.all[code];return A&&A.s&&A.s.length>1?A.s:null;}

/* ========== 検索 ========== */
function searchCodes(q){
  const t=normText(q);if(!t)return [];const out=[];const isNum=/^\d+$/.test(t);
  for(const code in NAMES){const e=NAMES[code];let score=0;if(isNum){if(code.startsWith(t))score=code===t?3:2;}else{if(e.norm.startsWith(t))score=2;else if(e.norm.includes(t))score=1;}if(score){out.push({code,score,liq:isLiquid(code)?1:0});if(out.length>400)break;}}
  out.sort((a,b)=>b.score-a.score||b.liq-a.liq||((D.all[b.code].mc||0)-(D.all[a.code].mc||0)));return out.slice(0,30).map(x=>x.code);
}
function attachSearch(inp,list,onPick){
  let active=-1,items=[];
  const render=()=>{items=searchCodes(inp.value);list.innerHTML='';if(!inp.value.trim()){list.classList.remove('open');return;}if(!items.length){list.innerHTML='<div class="none">見つかりません（コードは4桁、社名は一部でも可）</div>';list.classList.add('open');return;}
    items.forEach((code,i)=>{const A=D.all[code];const b=document.createElement('button');b.type='button';b.className=i===active?'active':'';b.innerHTML='<span class="nm">'+A.n+'</span><span class="px num '+cls(A.r1)+'">'+fmtPx(A.c)+' '+pct(A.r1)+'</span><span class="cd">'+code+'・'+A.m+'・'+A.sec+'</span><span class="cd" style="text-align:right">'+oku(A.mc)+'</span>';b.addEventListener('mousedown',e=>e.preventDefault());b.addEventListener('click',()=>{pick(code);});list.appendChild(b);});list.classList.add('open');};
  const pick=code=>{inp.value='';list.classList.remove('open');active=-1;onPick(code);};
  inp.addEventListener('input',()=>{active=-1;render();});inp.addEventListener('focus',render);inp.addEventListener('blur',()=>setTimeout(()=>list.classList.remove('open'),150));
  inp.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){active=Math.min(items.length-1,active+1);render();e.preventDefault();}else if(e.key==='ArrowUp'){active=Math.max(0,active-1);render();e.preventDefault();}else if(e.key==='Enter'){if(items.length){pick(items[active<0?0:active]);}e.preventDefault();}else if(e.key==='Escape'){list.classList.remove('open');}});
}

/* ========== 描画: ティッカー・見出し ========== */
function renderTape(){
  const held=new Set(ACC?ACC.positions.map(p=>p.code):[]);const codes=Object.keys(D.all).filter(c=>!held.has(c)).sort((a,b)=>(D.all[b].mc||0)-(D.all[a].mc||0)).slice(0,30);
  const list=[...held].concat(codes);
  const items=list.map(code=>{const A=D.all[code];if(!A)return '';return '<span>'+A.n+'<b>'+fmtPx(A.c)+'</b><b class="'+(A.r1>0?'u':A.r1<0?'d':'')+'">'+pct(A.r1)+'</b></span>';}).join('');
  $('tapeInner').innerHTML=items+items;
}
function renderHeader(){
  $('metaDate').textContent=isoJa(D.date,true);$('metaUpd').textContent=(D.updated||'').replace('T',' ').slice(0,16);$('metaGoal').textContent=man(store.settings.goal)+'円';$('metaCount').textContent=Object.keys(D.all).length.toLocaleString('ja-JP');
  if(D.snapshot){$('snapBanner').hidden=false;$('snapDate').textContent=isoJa(D.date,true)+'終値';}
}

/* ========== 描画: 口座 ========== */
let shownBal=null;
function countUp(el,to,fmt){const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;const from=shownBal==null||reduce?to:shownBal;shownBal=to;if(from===to){el.textContent=fmt(to);return;}const t0=performance.now();const dur=700;const step=now=>{const k=Math.min(1,(now-t0)/dur);const v=from+(to-from)*(1-Math.pow(1-k,3));el.textContent=fmt(v);if(k<1)requestAnimationFrame(step);};requestAnimationFrame(step);}
function renderAccount(){
  const A=ACC,n=D.dates.length-1,S=store.settings;const bal=A.final;const pnl=bal-START;const hold=A.positions.reduce((s,p)=>s+p.qty*p.px,0);
  countUp($('aBal'),bal,v=>yen(v));
  const pe=$('aPnl');pe.textContent=syen(pnl)+'（'+pct(pnl/START)+'）';pe.className='pnl num '+cls(pnl);
  $('aCash').textContent=yen(A.cash);$('aHold').textContent=yen(hold);const re=$('aReal');re.textContent=syen(A.realized);re.className='num '+cls(A.realized);$('aTrades').textContent=A.trades;
  const goal=S.goal;const tr=$('track');tr.innerHTML='';const range=goal-START;const frac=Math.max(0,Math.min(1,(bal-START)/range));
  const bar=document.createElement('div');bar.className='bar';const fill=document.createElement('div');fill.className='fill'+(pnl<0?' neg':'');fill.style.width=(pnl<0?Math.min(100,(-pnl)/START*100*0.3):frac*100)+'%';bar.appendChild(fill);tr.appendChild(bar);
  const steps=5;for(let i=0;i<=steps;i++){const v=START+range*i/steps;const x=i/steps*100;const tk=document.createElement('div');tk.className='tick'+(bal>=v&&i>0?' done':'');tk.style.left=x+'%';tr.appendChild(tk);const tl=document.createElement('div');tl.className='tl';tl.style.left=x+'%';if(i===steps)tl.style.transform='translateX(-100%)';tl.textContent=man(v);tr.appendChild(tl);}
  const me=document.createElement('div');me.className='me';me.style.left=(frac*100)+'%';me.textContent=man(bal);if(frac<0.06)me.style.transform='translateX(0)';if(frac>0.94)me.style.transform='translateX(-100%)';tr.appendChild(me);
  $('aGoalText').textContent=bal>=goal?'目標達成！':'目標まで '+syen(goal-bal)+'（あと'+pct(goal/bal-1)+'）';
  $('aSince').textContent=A.ruinAt!=null?'退場（'+isoJa(D.dates[A.ruinAt],false)+'に残高が15万円を割った）':A.firstDate?'最初の買い '+isoJa(A.firstDate,true):'最初の注文を待っています';
  const me2=LEAGUE.rows.find(r=>r.bot.id==='me');$('aRank').innerHTML=me2.rank+'<span class="u">位 / '+LEAGUE.rows.length+'</span>';const top=LEAGUE.rows[0];$('aRankSub').textContent=me2.rank===1?'首位！ 2位は'+LEAGUE.rows[1].bot.name+'（'+man(LEAGUE.rows[1].final)+'）':'首位は'+top.bot.name+'（'+man(top.final)+'）';
  const nk=LEAGUE.rows.find(r=>r.bot.id==='n225');const ne=$('aN225');ne.textContent=yen(nk.final);ne.className='val num';$('aN225Sub').textContent='指数なら '+pct(nk.final/START-1)+'（あなたとの差 '+syen(bal-nk.final)+'）';
  const today=A.eq[n]-A.eq[n-1];const te=$('aToday');te.textContent=syen(today);te.className='val num '+cls(today);$('aTodaySub').textContent=isoJa(D.dates[n],false)+'の終値ベース';
  $('aDd').textContent=(A.mdd>0.0005?'−':'')+(A.mdd*100).toFixed(1)+'%';
}

/* ========== 描画: 保有 ========== */
function renderPositions(){
  const tb=$('posTbl').querySelector('tbody');tb.innerHTML='';const A=ACC;
  $('posEmpty').hidden=A.positions.length>0;$('posTbl').hidden=A.positions.length===0;
  A.positions.sort((a,b)=>b.qty*b.px-a.qty*a.px).forEach(p=>{const tr=document.createElement('tr');const r=p.pnl/(p.qty*p.avg);const s=info(p.code);
    tr.innerHTML='<td class="name"><b>'+p.name+'</b><span class="sub">'+p.code+'・'+(s?s.sector:'')+(p.approx?'・概算':'')+'</span></td><td class="num">'+p.qty.toLocaleString('ja-JP')+'</td><td class="num">'+fmtPx(p.avg)+'</td><td class="num">'+fmtPx(p.px)+'</td><td class="num '+cls(p.today)+'">'+syen(p.today)+'</td><td class="num '+cls(p.pnl)+'">'+syen(p.pnl)+'<span class="sub">'+pct(r)+'</span></td><td class="num">'+(p.stop!=null?'−'+p.stop+'%':'—')+' ／ '+(p.tp!=null?'+'+p.tp+'%':'—')+'</td><td><span class="rowbtns"><button type="button" class="btn sm" data-sell="'+p.code+'">売る</button><button type="button" class="btn sm" data-rule="'+p.code+'">ルール</button></span></td>';
    tb.appendChild(tr);});
  tb.querySelectorAll('[data-sell]').forEach(b=>b.addEventListener('click',()=>openDrawer(b.dataset.sell,'sell')));
  tb.querySelectorAll('[data-rule]').forEach(b=>b.addEventListener('click',()=>openDrawer(b.dataset.rule,'rule')));
  const pl=$('pendList');pl.innerHTML='';A.pending.forEach(o=>{const d=document.createElement('div');d.className='pend';const s=info(o.code);d.innerHTML='<span class="mark gold">約定待ち</span><b>'+(s?s.name:o.code)+'</b><span>'+(o.side==='buy'?'買い':o.side==='sell'?'売り':'ルール変更')+(o.side==='rule'?'':' '+o.qty+'株')+'</span><span class="muted small">'+isoJa(o.ts.slice(0,10),false)+'注文 → 次の営業日の始値で約定</span><button type="button" class="btn sm x" data-cancel="'+o.id+'">取り消す</button>';pl.appendChild(d);});
  pl.querySelectorAll('[data-cancel]').forEach(b=>b.addEventListener('click',()=>{store.orders=store.orders.filter(o=>o.id!==+b.dataset.cancel);save();toast('注文を取り消しました');recalc();}));
}

/* ========== 描画: リーグ ========== */
function avatarHtml(bot){return '<span class="avatar'+(bot.dark?' dark':'')+'" style="background:'+bot.col+'">'+bot.ini+'</span>';}
function renderLeague(){
  const L=LEAGUE;const tb=$('lbTbl').querySelector('tbody');tb.innerHTML='';
  $('leagueStart').value=D.dates[L.s];$('leagueStart').min=D.dates[0];$('leagueStart').max=D.dates[Math.max(0,D.dates.length-2)];
  $('leagueNote').textContent=isoJa(D.dates[L.s],true)+'〜'+isoJa(D.dates[L.e],false)+'・'+(L.e-L.s)+'営業日';
  const medal=['1位','2位','3位'];const nameOf=c=>{const s=info(c);return s?s.name:c;};
  L.rows.forEach(r=>{const tr=document.createElement('tr');if(r.bot.id==='me')tr.className='me';tr.dataset.id=r.bot.id;const pnl=r.final-START;
    const holdTxt=r.bot.id==='me'?(r.holding.length?r.holding.map(nameOf).join('・'):'現金のまま'):r.ruined?'退場':(r.holding.length?r.holding.map(nameOf).join('・'):'現金');
    tr.innerHTML='<td class="medal">'+(r.rank<=3?medal[r.rank-1]:r.rank+'位')+'</td><td class="who"><span class="who-in">'+avatarHtml(r.bot)+'<span><span class="nm">'+r.bot.name+'</span><span class="mt">'+r.bot.motto+'</span></span></span></td><td class="num">'+yen(r.final)+'</td><td class="num '+cls(pnl)+'">'+pct(pnl/START)+'</td><td class="num">'+(r.mdd>0.0005?'−':'')+(r.mdd*100).toFixed(1)+'%</td><td class="sp"><div></div></td><td class="hold">'+holdTxt+'</td>';
    tr.querySelector('.sp div').appendChild(sparkSvg(r.eq.slice(-30),r.bot.col,START));
    tr.addEventListener('click',()=>{ui.focus=ui.focus===r.bot.id?'me':r.bot.id;renderRace();});tb.appendChild(tr);});
  $('raceLegend').innerHTML=L.rows.slice().sort((a,b)=>a.bot.id==='me'?-1:b.bot.id==='me'?1:0).map(r=>'<span>'+avatarHtml(r.bot)+r.bot.name+'</span>').join('');
  renderRace();
}
function renderRace(){
  const L=LEAGUE;const box=$('race'),tip=$('raceTip');box.querySelectorAll('svg').forEach(s=>s.remove());
  const W=Math.max(300,box.clientWidth),H=W<500?280:360,m={l:50,r:60,t:14,b:26};const n=L.dates.length-1;
  let lo=Infinity,hi=-Infinity;L.rows.forEach(r=>r.eq.forEach(v=>{lo=Math.min(lo,v);hi=Math.max(hi,v);}));lo=Math.min(lo,START);hi=Math.max(hi,START);const pad=(hi-lo)*0.08||START*0.05;lo=Math.max(0,lo-pad);hi+=pad;
  const x=i=>m.l+(W-m.l-m.r)*(n?i/n:0),y=v=>m.t+(H-m.t-m.b)*(1-(v-lo)/(hi-lo));
  const svg=svgEl('svg',{viewBox:'0 0 '+W+' '+H,width:W,height:H,role:'img','aria-label':'戦略リーグの資産推移'});
  const step=niceStep((hi-lo)/10000,5);for(let v=Math.ceil(lo/10000/step)*step;v*10000<=hi;v+=step){const yy=y(v*10000);svg.appendChild(svgEl('line',{x1:m.l,x2:W-m.r,y1:yy,y2:yy,stroke:'var(--grid)'}));svg.appendChild(svgEl('text',{x:m.l-6,y:yy+4,'text-anchor':'end'},v+'万'));}
  const xt=n<=12?2:n<=30?5:n<=70?10:n<=140?20:40;for(let i=0;i<=n;i+=xt)svg.appendChild(svgEl('text',{x:x(i),y:H-8,'text-anchor':i===0?'start':'middle'},isoShort(L.dates[i])));
  const g=y(store.settings.goal);if(store.settings.goal<=hi){svg.appendChild(svgEl('line',{x1:m.l,x2:W-m.r,y1:g,y2:g,stroke:'var(--gold)','stroke-dasharray':'6 4','stroke-width':1.5}));const t=svgEl('text',{x:W-m.r,y:g-5,'text-anchor':'end','class':'lab-ja'},'目標 '+man(store.settings.goal));t.style.fill='var(--gold)';svg.appendChild(t);}
  const y0=y(START);svg.appendChild(svgEl('line',{x1:m.l,x2:W-m.r,y1:y0,y2:y0,stroke:'var(--muted)','stroke-dasharray':'2 3'}));
  const ordered=L.rows.slice().sort((a,b)=>(a.bot.id===ui.focus?1:0)-(b.bot.id===ui.focus?1:0));
  ordered.forEach(r=>{let d='';r.eq.forEach((v,i)=>{d+=(i?'L':'M')+x(i).toFixed(1)+','+y(v).toFixed(1)+' ';});const foc=r.bot.id===ui.focus;const isMe=r.bot.id==='me';
    svg.appendChild(svgEl('path',{d:d.trim(),fill:'none',stroke:r.bot.col,'stroke-width':foc?3:isMe?2.4:1.4,opacity:foc||isMe?1:(ui.focus==='me'?0.75:0.35),'stroke-linejoin':'round','stroke-dasharray':r.bot.id==='n225'?'5 4':'none'}));
    const cx=x(n),cy=y(r.eq[n]);const gr=svgEl('g',{});gr.appendChild(svgEl('circle',{cx:cx+12,cy,r:10,fill:r.bot.col,stroke:'var(--surface)','stroke-width':1.5}));const tx=svgEl('text',{x:cx+12,y:cy+4,'text-anchor':'middle','class':'lab-ja'},r.bot.ini);tx.style.fill=r.bot.dark?'#141A26':'#fff';tx.style.fontWeight='700';gr.appendChild(tx);svg.appendChild(gr);});
  const fr=L.rows.find(r=>r.bot.id===ui.focus);if(fr){const t=svgEl('text',{x:x(n)+26,y:y(fr.eq[n])+4,'class':'lab-ja'},man(fr.final));t.style.fill='var(--fg)';t.style.fontWeight='700';svg.appendChild(t);}
  const cross=svgEl('line',{x1:0,x2:0,y1:m.t,y2:H-m.b,stroke:'var(--fg)',opacity:0});svg.appendChild(cross);
  svg.appendChild(svgEl('rect',{x:m.l,y:m.t,width:W-m.l-m.r,height:H-m.t-m.b,fill:'transparent',style:'cursor:crosshair'}));
  box.appendChild(svg);
  const show=ev=>{const rect=svg.getBoundingClientRect();const px=(ev.touches?ev.touches[0].clientX:ev.clientX)-rect.left;const i=Math.max(0,Math.min(n,Math.round((px-m.l)/(W-m.l-m.r)*n)));cross.setAttribute('x1',x(i));cross.setAttribute('x2',x(i));cross.setAttribute('opacity',.35);tip.style.display='block';
    tip.innerHTML='<span class="d">'+isoJa(L.dates[i],true)+'</span>'+L.rows.slice().sort((a,b)=>b.eq[i]-a.eq[i]).map(r=>'<div class="r"><span><span class="avatar'+(r.bot.dark?' dark':'')+'" style="background:'+r.bot.col+';width:16px;height:16px;font-size:9px">'+r.bot.ini+'</span> '+r.bot.name+'</span><span class="num">'+man(r.eq[i])+'</span></div>').join('');
    const tw=tip.offsetWidth;let left=x(i)+14;if(left+tw>W-4)left=x(i)-tw-14;tip.style.left=left+'px';tip.style.top=(m.t+4)+'px';if(ev.cancelable&&ev.touches)ev.preventDefault();};
  const hide=()=>{tip.style.display='none';cross.setAttribute('opacity',0);};
  svg.addEventListener('mousemove',show);svg.addEventListener('mouseleave',hide);svg.addEventListener('touchstart',show,{passive:false});svg.addEventListener('touchmove',show,{passive:false});svg.addEventListener('touchend',hide);
}

/* ========== 描画: きょうの注目 ========== */
function stockBtn(code,extra){const A=D.all[code];const b=document.createElement('button');b.type='button';b.innerHTML=A.n+(extra!=null?'<b>'+extra+'</b>':'');b.addEventListener('click',()=>openDrawer(code,'buy'));return b;}
function renderToday(){
  const liquid=Object.keys(D.all).filter(isLiquid);const pool=liquid.length>=30?liquid:Object.keys(D.all);
  $('todayHint').textContent=isoJa(D.date,true)+'の終値で';
  $('todayScope').textContent=liquid.length>=30?'時価総額100億円以上・売買代金1億円/日以上の'+liquid.length.toLocaleString('ja-JP')+'銘柄から。小型株は銘柄ボードの「規模」で切り替え':'';
  const A=c=>D.all[c];
  const byRet=pool.filter(c=>A(c).r1!=null).sort((a,b)=>A(b).r1-A(a).r1);const mv=$('movers');mv.innerHTML='';
  byRet.slice(0,3).concat(byRet.slice(-3)).forEach(code=>{const s=A(code),r=s.r1;const b=document.createElement('button');b.type='button';b.className='mv';b.innerHTML='<div class="nm">'+s.n+'</div><div class="pc num '+cls(r)+'">'+pct(r)+'</div><div class="cd num">'+code+'・'+fmtPx(s.c)+'円</div><div class="sp"></div>';const sp=sparkOf(code);if(sp)b.querySelector('.sp').appendChild(sparkSvg(sp,r>=0?'var(--up)':'var(--down)'));b.addEventListener('click',()=>openDrawer(code,'buy'));mv.appendChild(b);});
  const sig=$('sigs');sig.innerHTML='';
  const xd=c=>A(c).x?A(c).x[1]:null;
  const groups=[
    {h:'ゴールデンクロス（3日以内）',why:'5日線が25日線を上抜けた。上向きに転じたサイン',list:pool.filter(c=>A(c).x&&A(c).x[0]==='GC'&&A(c).x[1]<=3).sort((a,b)=>xd(a)-xd(b)||(A(b).mc||0)-(A(a).mc||0)),ex:c=>xd(c)===0?'きょう':xd(c)+'日前'},
    {h:'デッドクロス（3日以内）',why:'5日線が25日線を下抜けた。勢いが切れたサイン',list:pool.filter(c=>A(c).x&&A(c).x[0]==='DC'&&A(c).x[1]<=3).sort((a,b)=>xd(a)-xd(b)||(A(b).mc||0)-(A(a).mc||0)),ex:c=>xd(c)===0?'きょう':xd(c)+'日前'},
    {h:'60日高値を更新',why:'過去3か月で最も高い値で引けた',list:pool.filter(c=>A(c).hi!=null&&A(c).hi>=0.999).sort((a,b)=>(A(b).r60||0)-(A(a).r60||0)),ex:c=>pct(A(c).r60)+'/3か月'},
    {h:'出来高が急増（平均の2倍超）',why:'何かが起きている。材料を確かめたい',list:pool.filter(c=>A(c).vr!=null&&A(c).vr>=2).sort((a,b)=>A(b).vr-A(a).vr),ex:c=>'×'+A(c).vr.toFixed(1)},
    {h:'売られすぎ（RSI 30以下）',why:'短期的に下げすぎ。逆張りの候補',list:pool.filter(c=>A(c).rsi!=null&&A(c).rsi<=30).sort((a,b)=>A(a).rsi-A(b).rsi),ex:c=>'RSI '+A(c).rsi.toFixed(0)},
    {h:'買われすぎ（RSI 70以上）',why:'短期的に上げすぎ。利確や見送りの目安',list:pool.filter(c=>A(c).rsi!=null&&A(c).rsi>=70).sort((a,b)=>A(b).rsi-A(a).rsi),ex:c=>'RSI '+A(c).rsi.toFixed(0)},
  ];
  groups.forEach(g=>{const d=document.createElement('div');d.className='sig';d.innerHTML='<h3>'+g.h+' <span class="cnt">'+g.list.length.toLocaleString('ja-JP')+'銘柄</span></h3><div class="why">'+g.why+'</div><div class="list"></div>';const l=d.querySelector('.list');if(!g.list.length){l.innerHTML='<span class="none">きょうは該当なし</span>';}g.list.slice(0,8).forEach(c=>l.appendChild(stockBtn(c,g.ex(c))));if(g.list.length>8){const more=document.createElement('button');more.type='button';more.textContent='ボードで全部見る';more.addEventListener('click',()=>{ui.group=g.board;ui.more=0;renderBoard();$('h-board').scrollIntoView({behavior:'smooth'});});l.appendChild(more);}sig.appendChild(d);});
  groups[0].board='gc';groups[1].board='dc';groups[2].board='hi';groups[3].board='vol';groups[4].board='rsiLo';groups[5].board='rsiHi';
}

/* ========== 描画: 銘柄ボード ========== */
const BOARDS=[['cand','候補40'],['held','保有中'],['up','上昇率'],['down','下落率'],['vol','出来高急増'],['hi','60日高値'],['gc','ゴールデンクロス'],['dc','デッドクロス'],['rsiLo','売られすぎ'],['rsiHi','買われすぎ'],['score','バリュー'],['mc','時価総額']];
function renderBoard(){
  const held=new Set(ACC.positions.map(p=>p.code));const A=c=>D.all[c];
  document.querySelectorAll('#groupChips .chip').forEach(c=>c.setAttribute('aria-pressed',c.dataset.g===ui.group));
  $('mktSel').value=ui.mkt;$('secSel').value=ui.sec;$('liqSel').value=ui.liq;
  let codes=Object.keys(D.all);
  if(ui.group==='cand')codes=D.cand.filter(c=>D.all[c]);else if(ui.group==='held')codes=codes.filter(c=>held.has(c));
  else{if(ui.liq==='1'&&D.hasAll)codes=codes.filter(isLiquid);}
  if(ui.mkt)codes=codes.filter(c=>A(c).m===ui.mkt);if(ui.sec)codes=codes.filter(c=>A(c).sec===ui.sec);
  const g=ui.group;const v=(c,k)=>A(c)[k]==null?-Infinity:A(c)[k];
  if(g==='up')codes=codes.filter(c=>A(c).r1!=null).sort((a,b)=>v(b,'r1')-v(a,'r1'));
  else if(g==='down')codes=codes.filter(c=>A(c).r1!=null).sort((a,b)=>v(a,'r1')-v(b,'r1'));
  else if(g==='vol')codes=codes.filter(c=>A(c).vr!=null&&A(c).vr>=1.5).sort((a,b)=>v(b,'vr')-v(a,'vr'));
  else if(g==='hi')codes=codes.filter(c=>A(c).hi!=null&&A(c).hi>=0.999).sort((a,b)=>v(b,'r60')-v(a,'r60'));
  else if(g==='gc')codes=codes.filter(c=>A(c).x&&A(c).x[0]==='GC'&&A(c).x[1]<=5).sort((a,b)=>A(a).x[1]-A(b).x[1]||v(b,'mc')-v(a,'mc'));
  else if(g==='dc')codes=codes.filter(c=>A(c).x&&A(c).x[0]==='DC'&&A(c).x[1]<=5).sort((a,b)=>A(a).x[1]-A(b).x[1]||v(b,'mc')-v(a,'mc'));
  else if(g==='rsiLo')codes=codes.filter(c=>A(c).rsi!=null&&A(c).rsi<=35).sort((a,b)=>v(a,'rsi')-v(b,'rsi'));
  else if(g==='rsiHi')codes=codes.filter(c=>A(c).rsi!=null&&A(c).rsi>=65).sort((a,b)=>v(b,'rsi')-v(a,'rsi'));
  else if(g==='score')codes=codes.filter(c=>A(c).score!=null).sort((a,b)=>v(b,'score')-v(a,'score'));
  else if(g==='mc')codes=codes.sort((a,b)=>v(b,'mc')-v(a,'mc'));
  else if(g==='cand'){const order={value:0,momentum:1,highvol:2,large:3};codes.sort((a,b)=>order[D.stocks[a].group]-order[D.stocks[b].group]||a.localeCompare(b));}
  else codes.sort((a,b)=>v(b,'mc')-v(a,'mc'));
  const total=codes.length;const show=codes.slice(0,40+ui.more*40);
  $('boardHint').textContent=total.toLocaleString('ja-JP')+'銘柄'+(show.length<total?'（'+show.length+'件を表示）':'')+'・押すと値動きと注文画面が開く';
  $('boardMore').hidden=show.length>=total;
  const bd=$('board');bd.innerHTML='';
  if(!show.length){bd.innerHTML='<p class="empty">該当する銘柄がありません。</p>';return;}
  show.forEach(code=>{const s=A(code);const I=indOf(code);const b=document.createElement('button');b.type='button';b.className='stock'+(held.has(code)?' held':'');
    const tags=[];if(held.has(code))tags.push('<span class="mark hold">保有</span>');if(D.stocks[code]&&D.stocks[code].group)tags.push('<span class="mark hold">'+GROUPS[D.stocks[code].group]+'</span>');if(I.cross&&I.cross.days<=3)tags.push('<span class="mark '+(I.cross.type==='GC'?'up':'dn')+'">'+I.cross.type+'</span>');if(s.hi!=null&&s.hi>=0.999)tags.push('<span class="mark up">高値</span>');if(s.vr>=2)tags.push('<span class="mark gold">出来高</span>');if(s.rsi!=null&&s.rsi<=30)tags.push('<span class="mark dn">RSI'+s.rsi.toFixed(0)+'</span>');if(s.rsi!=null&&s.rsi>=70)tags.push('<span class="mark up">RSI'+s.rsi.toFixed(0)+'</span>');
    const sub=g==='score'?'スコア '+s.score:g==='mc'?oku(s.mc):g==='vol'?'出来高×'+(s.vr||0).toFixed(1):g==='hi'?'3か月 '+pct(s.r60):s.m;
    b.innerHTML='<div class="nm">'+s.n+'</div><div class="cd">'+code+'・'+sub+'</div><div class="px num">'+fmtPx(s.c)+'</div><div></div><div class="pc num '+cls(s.r1)+'">'+pct(s.r1)+'</div><div class="sp"></div><div class="tags">'+tags.join('')+'</div>';
    const sp=sparkOf(code);if(sp)b.querySelector('.sp').appendChild(sparkSvg(sp,(s.r20==null?s.r1:s.r20)>=0?'var(--up)':'var(--down)'));b.addEventListener('click',()=>openDrawer(code,'buy'));bd.appendChild(b);});
}

/* ========== 描画: 取引履歴 ========== */
function renderLog(){
  const tb=$('logTbl').querySelector('tbody');tb.innerHTML='';const list=store.orders.slice().sort((a,b)=>b.ts.localeCompare(a.ts)||b.id-a.id);
  $('logEmpty').hidden=list.length>0;$('logTbl').hidden=list.length===0;$('logHint').textContent=list.length?list.length+'件':'';
  list.forEach(o=>{const st=info(o.code);const tr=document.createElement('tr');const side=o.side==='buy'?'<span class="mark up">買い</span>':o.side==='sell'?'<span class="mark dn">'+(o.auto?o.auto:'売り')+'</span>':'<span class="mark hold">ルール</span>';
    let fillTxt,amt='',pnl='';
    if(o.rejected){fillTxt='<span class="mark hold">不成立</span><span class="sub">'+o.rejected+'</span>';}
    else if(o.status==='nodata'){fillTxt='<span class="mark hold">データ待ち</span>';}
    else if(o.fill){fillTxt=o.side==='rule'?isoShort(o.fill.date)+'から':'<span class="num">'+fmtPx(o.fill.px)+'</span><span class="sub">'+isoShort(o.fill.date)+(o.mode==='close'?'終値':o.auto?'':'始値')+(o.fill.approx?'・概算':'')+(o.note?'・'+o.note:'')+'</span>';amt=o.side==='rule'?'':yen(o.fill.px*o.fill.qty);if(o.fill.pnl!=null)pnl='<span class="'+cls(o.fill.pnl)+'">'+syen(o.fill.pnl)+'</span>';}
    else fillTxt='<span class="mark gold">約定待ち</span>';
    const ruleTxt=o.side==='rule'?'損切り '+(o.stop!=null?'−'+o.stop+'%':'無し')+' ／ 利確 '+(o.tp!=null?'+'+o.tp+'%':'無し'):(o.stop!=null||o.tp!=null?'損切り'+(o.stop!=null?'−'+o.stop+'%':'無し')+'・利確'+(o.tp!=null?'+'+o.tp+'%':'無し'):'');
    tr.innerHTML='<td class="num">'+isoJa(o.ts.slice(0,10),true)+'</td><td>'+(st?st.name:o.code)+'<span class="sub">'+o.code+'</span></td><td>'+side+(ruleTxt?'<span class="sub">'+ruleTxt+'</span>':'')+'</td><td class="num">'+(o.side==='rule'?'—':(o.fill?o.fill.qty:o.qty).toLocaleString('ja-JP'))+'</td><td class="num">'+fillTxt+'</td><td class="num">'+amt+'</td><td class="num">'+pnl+'</td><td>'+(!o.fill&&!o.rejected?'<button type="button" class="btn sm" data-cancel="'+o.id+'">取消</button>':'')+'</td>';
    tb.appendChild(tr);});
  tb.querySelectorAll('[data-cancel]').forEach(b=>b.addEventListener('click',()=>{store.orders=store.orders.filter(o=>o.id!==+b.dataset.cancel);save();toast('注文を取り消しました');recalc();}));
}

/* ========== 引き出し（詳細と注文） ========== */
function openDrawer(code,mode){
  if(!D.all[code]&&!D.stocks[code]){toast('この銘柄のデータがありません');return;}
  ui.drawer=code;ui.side=mode==='sell'?'sell':mode==='rule'?'rule':'buy';$('oQty').dataset.touched='';
  renderDrawer();$('drawer').classList.add('open');$('drawer').setAttribute('aria-hidden','false');$('scrim').classList.add('open');document.body.style.overflow='hidden';$('drawer').scrollTop=0;
  if(!D.stocks[code]){ensureHist([code]).then(()=>{if(ui.drawer===code)renderDrawer();});}
}
function closeDrawer(){$('drawer').classList.remove('open');$('drawer').setAttribute('aria-hidden','true');$('scrim').classList.remove('open');document.body.style.overflow='';ui.drawer=null;}
function renderDrawer(){
  const code=ui.drawer;if(!code)return;const s=info(code),I=indOf(code),A=D.all[code]||allFromHist(code);const p=ACC.positions.find(q=>q.code===code);const px=A.c;
  $('dName').textContent=s.name;$('dCode').textContent=code+'・'+(s.sector||'')+(s.group?'・'+GROUPS[s.group]:'')+(s.market?'・'+s.market:'');
  $('dPx').textContent=fmtPx(px)+'円';const pc=$('dPc');pc.textContent=pct(A.r1)+'（'+syen(px-px/(1+(A.r1||0)))+'）';pc.className='pc num '+cls(A.r1);$('dDate').textContent=isoJa(A.d||D.date,false)+'終値';
  const kv=[['5日',pct(A.r5)],['1か月',pct(A.r20)],['3か月',pct(A.r60)],['60日高値まで',A.hi!=null?pct(A.hi-1):'—'],['RSI(14)',A.rsi!=null?A.rsi.toFixed(0):'—'],['出来高/20日平均',A.vr!=null?'×'+A.vr.toFixed(1):'—'],['PBR',A.pbr!=null?A.pbr.toFixed(2)+'倍':'—'],['PER',A.per?A.per.toFixed(1)+'倍':'—'],['配当利回り',A.div!=null?(A.div*100).toFixed(1)+'%':'—'],['バリュースコア',A.score!=null?A.score:'—'],['時価総額',oku(A.mc)],['売買代金/日',A.tv?oku(A.tv):'—']];
  $('dKv').innerHTML=kv.map(([k,v])=>'<div><span class="k">'+k+'</span><span class="v num">'+v+'</span></div>').join('');
  renderDrawerChart(code,p);
  $('sideBuy').setAttribute('aria-pressed',ui.side==='buy');$('sideSell').setAttribute('aria-pressed',ui.side==='sell');$('sideBuy').textContent='買う';$('sideSell').textContent=p?'売る（'+p.qty+'株保有）':'売る';
  const isRule=ui.side==='rule';$('oQty').parentElement.parentElement.hidden=isRule;$('oFill').parentElement.hidden=isRule;
  $('oQty').step=store.settings.lot;$('oQty').min=store.settings.lot;
  if(!$('oQty').dataset.touched||$('oQty').dataset.code!==code){$('oQty').value=ui.side==='sell'&&p?p.qty:store.settings.lot;$('oQty').dataset.code=code;$('oQty').dataset.touched='';}
  $('oFill').value=store.settings.fill;
  if(isRule&&p){$('oStop').value=p.stop!=null?p.stop:'';$('oTp').value=p.tp!=null?p.tp:'';}
  $('oSubmit').textContent=isRule?'ルールを更新する':ui.side==='buy'?'買い注文を出す':'売り注文を出す';
  updateEstimate();
}
function renderDrawerChart(code,p){
  const box=$('dChart');box.querySelectorAll('svg,.loading').forEach(x=>x.remove());const s=D.stocks[code];
  const W=Math.max(280,box.clientWidth),H=200,m={l:44,r:14,t:10,b:22};
  let c,o,h,l,dates,I,approx=false;
  if(s){const n=s.c.length-1;const a=Math.max(s.first||0,n-59);c=s.c.slice(a,n+1);dates=D.dates.slice(a,n+1);I=IND[code];I={ma5:I.ma5.slice(a,n+1),ma25:I.ma25.slice(a,n+1)};approx=!s.hist;}
  else{const A=D.all[code];c=A.s||[A.c];dates=D.dates.slice(-c.length);I={ma5:c.map(()=>null),ma25:c.map(()=>null)};approx=true;const note=document.createElement('p');note.className='loading small muted';note.textContent='日足を読み込み中…';box.appendChild(note);}
  const k=c.length-1;if(k<1)return;
  const vals=c.slice();I.ma25.forEach(v=>{if(v!=null)vals.push(v);});if(p){vals.push(p.avg);if(p.stop!=null)vals.push(p.avg*(1-p.stop/100));if(p.tp!=null)vals.push(p.avg*(1+p.tp/100));}
  let lo=Math.min(...vals),hi=Math.max(...vals);const pad=(hi-lo)*0.08||1;lo-=pad;hi+=pad;
  const x=i=>m.l+(W-m.l-m.r)*i/k,y=v=>m.t+(H-m.t-m.b)*(1-(v-lo)/(hi-lo));
  const svg=svgEl('svg',{viewBox:'0 0 '+W+' '+H,width:W,height:H,role:'img','aria-label':'60日チャート'});
  const step=niceStep(hi-lo,4);for(let v=Math.ceil(lo/step)*step;v<=hi;v+=step){const yy=y(v);svg.appendChild(svgEl('line',{x1:m.l,x2:W-m.r,y1:yy,y2:yy,stroke:'var(--grid)'}));svg.appendChild(svgEl('text',{x:m.l-5,y:yy+4,'text-anchor':'end'},fmtPx(v)));}
  const xt=k<=25?5:20;for(let i=0;i<=k;i+=xt)svg.appendChild(svgEl('text',{x:x(i),y:H-6,'text-anchor':i===0?'start':'middle'},isoShort(dates[i])));
  const line=(arr,attrs)=>{let d='',started=false;for(let i=0;i<=k;i++){const v=arr[i];if(v==null)continue;d+=(started?'L':'M')+x(i).toFixed(1)+','+y(v).toFixed(1)+' ';started=true;}if(started)svg.appendChild(svgEl('path',Object.assign({d:d.trim(),fill:'none','stroke-linejoin':'round'},attrs)));};
  let area='';for(let i=0;i<=k;i++)area+=(i?'L':'M')+x(i).toFixed(1)+','+y(c[i]).toFixed(1)+' ';area+='L'+x(k)+','+(H-m.b)+' L'+x(0)+','+(H-m.b)+' Z';svg.appendChild(svgEl('path',{d:area,fill:'var(--ink)',opacity:.07}));
  line(I.ma25,{stroke:'var(--b6)','stroke-width':1.2});line(I.ma5,{stroke:'var(--b7)','stroke-width':1.2});line(c,{stroke:'var(--ink)','stroke-width':2});
  const hl=(v,label,color)=>{if(v<lo||v>hi)return;const yy=y(v);svg.appendChild(svgEl('line',{x1:m.l,x2:W-m.r,y1:yy,y2:yy,stroke:color,'stroke-dasharray':'4 3'}));const t=svgEl('text',{x:W-m.r,y:yy-4,'text-anchor':'end','class':'lab-ja'},label);t.style.fill=color;svg.appendChild(t);};
  if(p){hl(p.avg,'平均 '+fmtPx(p.avg),'var(--fg)');if(p.stop!=null)hl(p.avg*(1-p.stop/100),'損切り','var(--down)');if(p.tp!=null)hl(p.avg*(1+p.tp/100),'利確','var(--up)');}
  store.orders.filter(q=>q.code===code&&q.fill&&q.fill.px&&q.fill.date>=dates[0]).forEach(q=>{const i=dates.indexOf(q.fill.date);if(i<0)return;svg.appendChild(svgEl('circle',{cx:x(i),cy:y(q.fill.px),r:4,fill:q.side==='buy'?'var(--up)':'var(--down)',stroke:'var(--surface)','stroke-width':1.5}));});
  svg.appendChild(svgEl('circle',{cx:x(k),cy:y(c[k]),r:3,fill:'var(--ink)'}));
  if(approx&&s){const t=svgEl('text',{x:m.l+4,y:m.t+12,'class':'lab-ja'},'直近'+(k+1)+'日の終値のみ（概算）');t.style.fill='var(--muted)';svg.appendChild(t);}
  box.appendChild(svg);
}
function orderPrice(code){return lastPx(code);}
function pendingBuy(){return ACC.pending.filter(o=>o.side==='buy').reduce((a,o)=>a+o.qty*(orderPrice(o.code)||0),0);}
function buyingPower(){const S=store.settings;return ACC.cash+(S.margin?2.3*Math.max(0,ACC.final):0)-pendingBuy();}
function maxQty(code){const S=store.settings;const px=orderPrice(code);if(!px)return 0;return Math.max(0,Math.floor(buyingPower()/(px*(1+S.com/100)*1.01)/S.lot)*S.lot);}
function updateEstimate(){
  const code=ui.drawer;if(!code)return;const S=store.settings;const px=orderPrice(code);const q=parseInt($('oQty').value,10)||0;const p=ACC.positions.find(x=>x.code===code);
  const est=$('oEst'),err=$('oErr');err.textContent='';
  if(ui.side==='rule'){est.innerHTML='<span>平均取得 <b class="num">'+(p?fmtPx(p.avg):'—')+'</b></span><span>損切りライン <b class="num">'+(p&&$('oStop').value?fmtPx(p.avg*(1-$('oStop').value/100)):'無し')+'</b></span><span>利確ライン <b class="num">'+(p&&$('oTp').value?fmtPx(p.avg*(1+$('oTp').value/100)):'無し')+'</b></span>';if(!p)err.textContent='この銘柄は持っていないのでルールを付けられません。';return;}
  const amt=q*px;const mq=maxQty(code);
  if(ui.side==='buy'){est.innerHTML='<span>概算 <b class="num">'+yen(amt)+'</b>（'+fmtPx(px)+'円×'+q+'）</span><span>買付余力 <b class="num">'+yen(buyingPower())+'</b>'+(pendingBuy()?'（約定待ち分を除く）':'')+'</span><span>最大 <b class="num">'+mq.toLocaleString('ja-JP')+'株</b></span>';if(q<=0)err.textContent='株数を入れてください。';else if(q%S.lot)err.textContent=S.lot+'株単位で入れてください（設定で1株単位にもできます）。';else if(q>mq)err.textContent='買付余力が足りません。最大 '+mq+'株。';else if(ACC.ruinAt!=null)err.textContent='退場後は新しく買えません。設定からリセットできます。';}
  else{est.innerHTML='<span>概算 <b class="num">'+yen(amt)+'</b></span><span>保有 <b class="num">'+(p?p.qty:0)+'株</b></span>'+(p?'<span>損益見込み <b class="num '+cls(q*(px-p.avg))+'">'+syen(q*(px-p.avg))+'</b></span>':'');if(!p)err.textContent='この銘柄は持っていません。';else if(q<=0)err.textContent='株数を入れてください。';else if(q>p.qty)err.textContent='保有は '+p.qty+'株です。';}
}
function submitOrder(){
  const code=ui.drawer;if(!code)return;const p=ACC.positions.find(x=>x.code===code);const stop=$('oStop').value===''?null:parseFloat($('oStop').value);const tp=$('oTp').value===''?null:parseFloat($('oTp').value);
  const ts=jstNow().toISOString().slice(0,19);const A=D.all[code];const priceDate=(A&&A.d)||D.date;
  if(ui.side==='rule'){if(!p)return;store.orders.push({id:store.seq++,ts,code,side:'rule',stop,tp,mode:'close',priceDate});save();toast(info(code).name+'のルールを更新しました');closeDrawer();recalc();return;}
  const q=parseInt($('oQty').value,10)||0;updateEstimate();if($('oErr').textContent)return;
  const mode=$('oFill').value;const o={id:store.seq++,ts,code,side:ui.side,qty:q,mode,priceDate};if(ui.side==='buy'){o.stop=stop;o.tp=tp;}
  store.orders.push(o);save();$('oQty').dataset.touched='';
  toast(info(code).name+' '+q+'株の'+(ui.side==='buy'?'買い':'売り')+'注文'+(mode==='close'?'を約定しました':'を受け付けました（次の営業日の始値で約定）'));
  closeDrawer();ensureHist([code]).then(()=>recalc());
}
let toastT=null;function toast(msg){const t=$('toast');t.textContent=msg;t.classList.add('show');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('show'),2800);}

/* ========== 設定 ========== */
function renderSettings(){const S=store.settings;$('setLot').value=S.lot;$('setFill').value=S.fill;$('setCom').value=S.com;$('setGoal').value=S.goal;$('setMargin').value=S.margin?'1':'0';}
function bindSettings(){
  $('setLot').addEventListener('change',()=>{store.settings.lot=parseInt($('setLot').value,10);save();recalc();});
  $('setFill').addEventListener('change',()=>{store.settings.fill=$('setFill').value;save();});
  $('setCom').addEventListener('change',()=>{store.settings.com=Math.max(0,parseFloat($('setCom').value)||0);save();recalc();});
  $('setGoal').addEventListener('change',()=>{store.settings.goal=Math.max(510000,parseInt($('setGoal').value,10)||1500000);save();recalc();});
  $('setMargin').addEventListener('change',()=>{store.settings.margin=$('setMargin').value==='1'?1:0;save();recalc();});
  $('btnCopy').addEventListener('click',()=>{const txt=JSON.stringify({orders:store.orders,settings:store.settings,seq:store.seq});$('backupBox').value=txt;const done=()=>toast('バックアップをコピーしました');if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(txt).then(done).catch(()=>{$('backupBox').select();toast('下の枠の内容を手でコピーしてください');});else{$('backupBox').select();toast('下の枠の内容を手でコピーしてください');}});
  $('btnImport').addEventListener('click',()=>{try{const s=JSON.parse($('backupBox').value);if(!s||!Array.isArray(s.orders))throw 0;store.orders=s.orders;Object.assign(store.settings,s.settings||{});store.seq=s.seq||(s.orders.length+1);save();toast('復元しました（'+s.orders.length+'件）');renderSettings();ensureHist(store.orders.map(o=>o.code)).then(()=>recalc());}catch(e){toast('復元できませんでした。バックアップの文字列を貼り付けてください');}});
  $('btnReset').addEventListener('click',()=>{$('resetConfirm').hidden=false;});
  $('btnResetNo').addEventListener('click',()=>{$('resetConfirm').hidden=true;});
  $('btnResetYes').addEventListener('click',()=>{store.orders=[];store.seq=1;save();$('resetConfirm').hidden=true;shownBal=null;toast('50万円からやり直します');recalc();});
}

/* ========== 再計算 ========== */
function recalc(){
  ACC=runAccount();LEAGUE=runLeague();
  renderHeader();renderTape();renderAccount();renderPositions();renderLeague();renderBoard();renderLog();
  if(ui.drawer)renderDrawer();
  window.claude&&window.claude.hot&&window.claude.hot.snapshot&&window.claude.hot.snapshot(()=>({drawer:ui.drawer,side:ui.side,group:ui.group}));
}

/* ========== 初期化 ========== */
function init(hot){
  load();renderSettings();bindSettings();renderToday();
  const gc=$('groupChips');BOARDS.forEach(([g,l])=>{const b=document.createElement('button');b.type='button';b.className='chip';b.dataset.g=g;b.textContent=l;b.addEventListener('click',()=>{ui.group=g;ui.more=0;renderBoard();});gc.appendChild(b);});
  const secs=[...new Set(Object.values(D.all).map(a=>a.sec).filter(Boolean))].sort();secs.forEach(sc=>{const op=document.createElement('option');op.value=sc;op.textContent=sc;$('secSel').appendChild(op);});
  $('mktSel').addEventListener('change',()=>{ui.mkt=$('mktSel').value;ui.more=0;renderBoard();});$('secSel').addEventListener('change',()=>{ui.sec=$('secSel').value;ui.more=0;renderBoard();});$('liqSel').addEventListener('change',()=>{ui.liq=$('liqSel').value;ui.more=0;renderBoard();});
  $('boardMore').addEventListener('click',()=>{ui.more++;renderBoard();});
  $('leagueStart').addEventListener('change',()=>{store.settings.league=$('leagueStart').value;save();recalc();});
  const lc=$('leagueChips');const back=k=>D.dates[Math.max(0,D.dates.length-1-k)];
  [[DEFAULT_LEAGUE,'チャレンジ開始（10/26）'],[back(21),'1か月前'],[back(63),'3か月前'],[D.dates[0],'いちばん古い日']].forEach(([iso,l])=>{if(iso<D.dates[0])iso=D.dates[0];const b=document.createElement('button');b.type='button';b.className='chip';b.textContent=l;b.addEventListener('click',()=>{store.settings.league=iso;save();recalc();});lc.appendChild(b);});
  attachSearch($('searchBox'),$('searchResults'),code=>openDrawer(code,'buy'));
  attachSearch($('dSearch'),$('dSearchResults'),code=>{openDrawer(code,'buy');});
  $('btnOrder').addEventListener('click',()=>{if(ui.drawer)openDrawer(ui.drawer,'buy');else{$('searchBox').focus();toast('コードか社名を入れて銘柄を選んでください');}});
  $('dClose').addEventListener('click',closeDrawer);$('scrim').addEventListener('click',closeDrawer);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&ui.drawer)closeDrawer();});
  $('sideBuy').addEventListener('click',()=>{ui.side='buy';renderDrawer();});$('sideSell').addEventListener('click',()=>{ui.side='sell';renderDrawer();});
  $('oQty').addEventListener('input',()=>{$('oQty').dataset.touched='1';updateEstimate();});$('oMax').addEventListener('click',()=>{const p=ACC.positions.find(x=>x.code===ui.drawer);$('oQty').value=ui.side==='sell'?(p?p.qty:0):maxQty(ui.drawer);$('oQty').dataset.touched='1';updateEstimate();});
  $('oStop').addEventListener('input',updateEstimate);$('oTp').addEventListener('input',updateEstimate);$('oSubmit').addEventListener('click',submitOrder);
  if(hot&&hot.group){ui.group=hot.group;}
  recalc();
  if(hot&&hot.drawer&&(D.all[hot.drawer]||D.stocks[hot.drawer]))openDrawer(hot.drawer,hot.side==='sell'?'sell':hot.side==='rule'?'rule':'buy');
  let rto=null;window.addEventListener('resize',()=>{clearTimeout(rto);rto=setTimeout(()=>{renderRace();if(ui.drawer)renderDrawer();},150);});
}
function boot(hot){
  const embedded=JSON.parse(document.getElementById('data').textContent);
  const getJson=(url,opt)=>fetch(url,opt).then(r=>{if(!r.ok)throw new Error(url+' '+r.status);return r.json();});
  const start=(pp,dj,L,snapshot)=>{buildD(pp,dj,L);if(snapshot)D.snapshot=true;load();return ensureHist(store.orders.map(o=>o.code)).then(()=>init(hot));};
  if(embedded){start(embedded.paper,embedded.n225,embedded.latest,true);return;}
  Promise.all([getJson('paper_prices.json',{cache:'no-cache'}),getJson('data.json',{cache:'no-cache'}),getJson(DATA_BASE+'latest.json',{cache:'no-cache'}).catch(()=>null)])
    .then(([pp,dj,L])=>{if(!L)document.querySelector('.wrap').insertAdjacentHTML('afterbegin','<p class="banner">全銘柄のデータ（market-data）を読み込めなかったので、候補40銘柄だけで動いています。</p>');return start(pp,dj,L,false);})
    .catch(e=>{document.querySelector('.wrap').insertAdjacentHTML('afterbegin','<p class="banner">株価データを読み込めませんでした（'+e+'）。しばらくして開き直してください。</p>');});
}
if(window.claude&&window.claude.hot&&window.claude.hot.ready)window.claude.hot.ready(boot);else boot((window.claude&&window.claude.hot&&window.claude.hot.data)||{});
})();
