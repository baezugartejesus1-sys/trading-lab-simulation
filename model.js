'use strict';
const {strategies}=require('./strategies');
const steps={'15m':900000,'1h':3600000,'1d':86400000};
const WEEK=604800000, INITIAL=Number(process.env.SIM_INITIAL||10000), WEEKLY=Number(process.env.SIM_WEEKLY||100), TARGET=Number(process.env.SIM_GOAL||100000), FX=20, FEE=.001, SLIP=.001, ALLOCATION=.2, LOSS=.1;
const keys=['BTCUSDT','ETHUSDT','SOLUSDT'].flatMap(s=>Object.keys(steps).map(i=>s+':'+i));
function account(start){return {cash:INITIAL,units:0,entry:0,capital:INITIAL,equity:INITIAL,index:100,peak:100,dd:0,halt:false,nextDeposit:start+WEEK,fees:0,count:0,orders:[],curve:[]}}
function create(now){return {version:4,created:now,markets:Object.fromEntries(keys.map(k=>{let step=steps[k.split(':')[1]],start=(Math.floor(now/step)+1)*step;return [k,{start,last:null,history:[],status:'Esperando datos',accounts:Object.fromEntries(strategies.map(s=>[s.id,account(start)]))}]}))}}
function check(b,step,now){if(!Array.isArray(b)||b.length<80)throw Error('Histórico insuficiente');for(let i=0;i<b.length;i++){let x=b[i];if(![x.t,x.o,x.c].every(Number.isFinite)||x.t%step!==0||x.t<0||x.o<=0||x.c<=0||x.t+step>now||i&&x.t-b[i-1].t!==step)throw Error('Velas inválidas, incompletas o discontinuas')}}
function execute(a,b,strategy,closes,start){
 let old=a.equity,flow=0;
 while(b.t>=a.nextDeposit){a.cash+=WEEKLY;a.capital+=WEEKLY;flow+=WEEKLY;a.nextDeposit+=WEEK}
 const px=b.o*FX;
 function order(side,p,q,f){a.count++;a.fees+=f;a.orders.push({t:b.t,side,price:p/FX,qty:q,fee:f});if(a.orders.length>200)a.orders.shift()}
 function buy(){let budget=Math.min(a.cash,a.cash*ALLOCATION),p=px*(1+SLIP),q=budget/(p*(1+FEE)),f=q*p*FEE;if(q>0){a.cash-=q*p+f;a.units=q;a.entry=p;order('Compra',p,q,f)}}
 function sell(){if(!a.units)return;let p=px*(1-SLIP),f=a.units*p*FEE;a.cash+=a.units*p-f;order('Venta',p,a.units,f);a.units=0}
 if(strategy.id==='hold'){if(b.t===start)buy()}
 else if(a.halt)sell();
 else {const i=closes.length,sig=strategy.signal(closes,i,!!a.units);if(a.units&&(!sig||closes.at(-1)*FX<a.entry*.92))sell();else if(!a.units&&sig)buy()}
 a.equity=a.cash+a.units*b.c*FX*(1-SLIP)*(1-FEE);
 a.index*=a.equity/(old+flow);a.peak=Math.max(a.peak,a.index);a.dd=Math.max(a.dd,100*(1-a.index/a.peak));if(strategy.id!=='hold'&&a.dd>=LOSS*100)a.halt=true;
 a.curve.push({t:b.t,equity:a.equity,capital:a.capital,index:a.index});if(a.curve.length>1000)a.curve.shift();
}
function applyMarket(m,raw,step,now){
 check(raw,step,now);
 let oldest=raw[0].t,latest=raw.at(-1).t;
 if(latest<Math.floor(now/step)*step-2*step)throw Error('Datos atrasados');
 if(m.last!==null){
  if(oldest>m.last)throw Error('Historial sin solapamiento; requiere recuperación manual');
  let map=new Map(raw.map(b=>[b.t,b]));
  for(const h of m.history){let b=map.get(h.t);if(b&&(b.o!==h.o||b.c!==h.c))throw Error('Histórico revisado; requiere revisión manual')}
 }
 const last=m.last??m.start-step;
 const todo=raw.filter(b=>b.t>last&&b.t>=m.start);
 if(todo.length&&todo[0].t!==last+step)throw Error('Faltan velas de simulación');
 const next=structuredClone(m);
 for(const b of todo){
  const prev=raw.filter(x=>x.t<b.t).slice(-60);
  if(prev.length<60)throw Error('Falta contexto anterior');
  for(const s of strategies)execute(next.accounts[s.id],b,s,prev.map(x=>x.c),next.start);
  next.last=b.t;
 }
 next.history=raw.slice(-100);
 next.status=todo.length?'Actualizado':'Sin nuevos cierres';
 next.checked=now;
 return next;
}
function update(state,feeds,now){let s=structuredClone(state);for(const k of keys){try{if(!feeds[k]?.bars)throw Error(feeds[k]?.error||'Sin respuesta');s.markets[k]=applyMarket(s.markets[k],feeds[k].bars,steps[k.split(':')[1]],now)}catch(e){s.markets[k].status='Pausa de datos: '+e.message}}return s}
module.exports={create,update,applyMarket,steps,keys,strategies,INITIAL,WEEKLY,TARGET,FX};
