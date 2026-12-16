'use strict';
const fs=require('fs'),crypto=require('crypto'),cp=require('child_process'),M=require('./model');
const pass=process.env.PANEL_PASSWORD;
if(!pass||pass.length<20)throw Error('Falta un secreto de cifrado seguro');
for(const v of [M.INITIAL,M.WEEKLY,M.TARGET])if(!Number.isFinite(v)||v<=0)throw Error('Configuración inválida');
const b64=b=>b.toString('base64'),un=s=>Buffer.from(s,'base64');
function encrypt(obj){const salt=crypto.randomBytes(16),iv=crypto.randomBytes(12),key=crypto.pbkdf2Sync(pass,salt,600000,32,'sha256'),c=crypto.createCipheriv('aes-256-gcm',key,iv),data=Buffer.concat([c.update(JSON.stringify(obj)),c.final(),c.getAuthTag()]);return {version:1,iterations:600000,salt:b64(salt),iv:b64(iv),data:b64(data)}}
function decrypt(e){if(e.version!==1||e.iterations!==600000)throw Error('Formato inválido');let d=un(e.data),key=crypto.pbkdf2Sync(pass,un(e.salt),600000,32,'sha256'),c=crypto.createDecipheriv('aes-256-gcm',key,un(e.iv));c.setAuthTag(d.subarray(-16));return JSON.parse(Buffer.concat([c.update(d.subarray(0,-16)),c.final()]).toString())}
const previous=fs.existsSync('estado-previo.enc.json')?decrypt(JSON.parse(fs.readFileSync('estado-previo.enc.json'))):null;
const old=previous?.state??M.create(Date.now());
if(previous&&(previous.settings.initial!==M.INITIAL||previous.settings.weekly!==M.WEEKLY||previous.settings.target!==M.TARGET))throw Error('Configuración cambió; no se modifica la prueba automáticamente');
const feed=JSON.parse(cp.execFileSync('python3',['feed.py'],{timeout:85000,maxBuffer:4000000}));
const state=M.update(old,feed,Date.now()),failed=Object.values(state.markets).filter(x=>x.status.startsWith('Pausa de datos')).length;
const result={state,busy:false,checked:Date.now(),error:failed===9?'La fuente de datos no respondió; no se simularon nuevas operaciones.':null,settings:{initial:M.INITIAL,weekly:M.WEEKLY,target:M.TARGET,fx:M.FX}};
const sealed=encrypt(result);fs.mkdirSync('site',{recursive:true});fs.writeFileSync('site/estado.enc.json',JSON.stringify(sealed));fs.copyFileSync('index.html','site/index.html');fs.writeFileSync('site/.nojekyll','');console.log('Informe cifrado; escenarios de mercado/intervalo con pausa:',failed,'de 9');
