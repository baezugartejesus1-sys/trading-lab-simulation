(function(root){
"use strict";
const strategies=[
 {id:"trend",name:"Tendencia 20/50", signal:(c,i,held)=>{let a=mean(c,i,20),b=mean(c,i,50);return a>b;}},
 {id:"breakout",name:"Ruptura 55/20",signal:(c,i,held)=>held?c[i-1]>Math.min(...c.slice(i-21,i-1)):c[i-1]>Math.max(...c.slice(i-56,i-1))},
 {id:"momentum",name:"Momentum 30",signal:(c,i,held)=>c[i-1]/c[i-31]-1> (held?0:.04)},
 {id:"reversal",name:"Reversión RSI 14",signal:(c,i,held)=>{let r=rsi(c,i,14);return held?r<55:r<30;}},
 {id:"hold",name:"Comprar y mantener",signal:()=>true}
];
function mean(c,i,n){return c.slice(i-n,i).reduce((a,b)=>a+b,0)/n}
function rsi(c,i,n){let up=0,dn=0;for(let j=i-n;j<i;j++){let d=c[j]-c[j-1];up+=Math.max(0,d);dn+=Math.max(0,-d)}return dn===0?(up===0?50:100):100-100/(1+up/dn)}
function validate(b){
 if(!Array.isArray(b)||b.length<300) throw Error("Se requieren al menos 300 velas diarias.");
 for(let i=0;i<b.length;i++){
  let x=b[i];if(!Number.isFinite(x.t)||x.t<0||!Number.isFinite(x.o)||!Number.isFinite(x.c)||x.o<=0||x.c<=0)throw Error("Datos inválidos");
  if(i&&x.t-b[i-1].t!==86400000)throw Error("Se requieren velas diarias UTC continuas, sin duplicados.");
 }
}
function run(b,from,to,id,opt){
 let strategy=strategies.find(s=>s.id===id);if(!strategy)throw Error("Estrategia desconocida");
 const {capital,allocation,fee,slip,maxDD}=opt;
 if(![capital,allocation,fee,slip,maxDD].every(Number.isFinite)||capital<=0||allocation<=0||allocation>1||fee<0||fee>.05||slip<0||slip>.05||maxDD<=0||maxDD>=1||from<60||to>b.length||from>=to)throw Error("Parámetros fuera de rango");
 let cash=capital,units=0,peak=capital,dd=0,fees=0,halt=false,entry=0,orders=[],curve=[],c=b.map(x=>x.c);
 function buy(i){const p=b[i].o*(1+slip),budget=Math.min(cash,(cash+units*b[i].o)*allocation),q=budget/(p*(1+fee)),f=q*p*fee;cash-=q*p+f;units=q;entry=p;fees+=f;orders.push({t:b[i].t,side:"Compra",price:p,qty:q,fee:f});}
 function sell(i){const p=b[i].o*(1-slip),f=units*p*fee;cash+=units*p-f;fees+=f;orders.push({t:b[i].t,side:"Venta",price:p,qty:units,fee:f});units=0;}
 for(let i=from;i<to;i++){
  if(id==="hold"){if(i===from)buy(i);}
  else if(halt){if(units)sell(i);}
  else {let sig=strategy.signal(c,i,!!units);if(units&&(!sig||c[i-1]<entry*.92))sell(i);else if(!units&&sig)buy(i);}
  let equity=cash+units*b[i].c*(1-slip)*(1-fee);
  peak=Math.max(peak,equity);dd=Math.max(dd,(peak-equity)/peak);if(id!=="hold"&&dd>=maxDD)halt=true;
  curve.push({t:b[i].t,v:equity});
 }
 let end=curve.at(-1).v;return{start:capital,end,ret:(end/capital-1)*100,dd:dd*100,fees,halt,orders,curve};
}
function evaluate(b,opt){
 validate(b);let split=Math.floor(b.length*.55),cuts=[split,split+Math.floor((b.length-split)/3),split+Math.floor((b.length-split)*2/3),b.length];
 let training=strategies.filter(s=>s.id!=="hold").map(s=>({id:s.id,name:s.name,...run(b,60,split,s.id,opt)})).sort((a,z)=>(z.ret-z.dd)-(a.ret-a.dd));
 let champion=training[0],validation=run(b,split,b.length,champion.id,opt),benchmark=run(b,split,b.length,"hold",opt);
 let stressOpt={...opt,fee:Math.min(.05,opt.fee*2),slip:Math.min(.05,opt.slip*3)};
 let folds=cuts.slice(0,3).map((s,i)=>({from:b[s].t,to:b[cuts[i+1]-1].t,result:run(b,s,cuts[i+1],champion.id,opt),benchmark:run(b,s,cuts[i+1],"hold",opt),stress:run(b,s,cuts[i+1],champion.id,stressOpt)}));
 let checks=[{name:"Rendimiento total positivo",ok:validation.ret>0},{name:"Supera comprar y mantener a igual exposición",ok:validation.ret>benchmark.ret},{name:"Tres periodos independientes positivos",ok:folds.every(x=>x.result.ret>0)},{name:"Tres periodos positivos con costes elevados",ok:folds.every(x=>x.stress.ret>0)},{name:"Caída dentro del umbral configurado",ok:validation.dd<=opt.maxDD*100&&folds.every(x=>x.result.dd<=opt.maxDD*100&&x.stress.dd<=opt.maxDD*100)},{name:"Al menos 10 ejecuciones fuera de muestra",ok:validation.orders.length>=10}];
 return{training,champion,validation,benchmark,folds,checks,passed:checks.every(x=>x.ok),split};
}
const api={strategies,validate,run,evaluate};if(typeof module!=="undefined")module.exports=api;else root.Lab=api;
})(typeof window!=="undefined"?window:globalThis);
