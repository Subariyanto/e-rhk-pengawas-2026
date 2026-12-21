// Synthetic storage and fake API only: no real codes, accounts, or network.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
let records = [], key = 'test-key', result = {success:true}, calls = [], serial = 0, output = '', messages = [];
const nodes = new Map();
function node(id) {
 if (!nodes.has(id)) nodes.set(id,{value:'',style:{},dataset:{},handlers:{},addEventListener(e,fn){this.handlers[e]=fn;},querySelectorAll(){return [];},innerHTML:'',disabled:false});
 return nodes.get(id);
}
const ctx = {Page:{},location:{hash:'#/admin/aktivasi'},console,
 document:{getElementById:node,querySelectorAll:()=>[],querySelector:()=>null},
 Auth:{listUsers:()=>[]}, Store:{},
 UI:{adminHeader:()=>'',shell:(t,h)=>{output=h;nodes.clear();},toast:m=>messages.push(m),confirmDialog:async()=>true},
 U:{escapeHtml:v=>String(v??'')},
 Codes:{getCodes:()=>records,genCode:p=>p+'-TEST-TEST-'+String(++serial).padStart(4,'0'),saveCodes:a=>{records=a;},
 addNewCode(){throw Error('Local-first issuance forbidden');},addNewCodesBatch(){throw Error('Local-first batch forbidden');}},
 localStorage:{getItem:()=>key,setItem(){},removeItem(){}},
 SupabaseSync:{APP_SLUG:'test',isConfigured:()=>false,
 adminRegisterCode:async(...a)=>{calls.push(a);return typeof result==='function'?result():result;},
 adminRegisterCodes:async(...a)=>{calls.push(a);return typeof result==='function'?result():result;}}
};ctx.window=ctx;
vm.runInNewContext(fs.readFileSync('js/pages/admin_aktivasi.js','utf8'),ctx);
const click=id=>node(id).handlers.click();
(async()=>{
 ctx.Page.AdminAktivasi();
 assert.match(output,/Buat Kode → Salin → Bagikan/);
 key='';await click('btnGenFull');assert.equal(calls.length,0);assert.equal(records.length,0);
 key='test-key';result={success:false,reason:'invalid_admin_key'};await click('btnGenFull');assert.equal(records.length,0);
 result={success:null,reason:'network_error'};await click('btnGenTrial');assert.equal(records.length,0);
 result={success:true};await click('btnGenFull');assert.equal(records.length,1);assert.equal(records[0].tier,'full');assert.ok(records[0].serverPublishedAt);assert.equal(calls.at(-1)[3],'pro');
 await click('btnGen10Trial');assert.equal(records.length,11);assert.equal(records.filter(c=>c.tier==='trial').length,10);assert.equal(calls.at(-1)[1].length,10);assert.equal(calls.at(-1)[3],'trial');
 let release;result=()=>new Promise(r=>release=r);
 const pending=click('btnGenFull');assert.equal(records.length,11);assert.equal(node('btnGenFull').disabled,true);
 const before=calls.length;await click('btnGenTrial');assert.equal(calls.length,before);
 release({success:true});await pending;assert.equal(records.length,12);assert.equal(node('btnGenFull').disabled,false);
 records.push({code:'FULL-LEGACY-LOCAL',tier:'full'});ctx.Page.AdminAktivasi();
 assert.match(node('randomList').innerHTML,/Belum dikonfirmasi server/);
 assert.match(node('randomList').innerHTML,/data-publish="FULL-LEGACY-LOCAL"/);
 assert.match(node('randomList').innerHTML,/data-copy="FULL-LEGACY-LOCAL"[^>]*disabled/);
 console.log('PASS: missing key, bad key, offline, server-first single/batch, tier mapping, pending state, double-click guard, legacy publication button and sharing guard.');
})().catch(e=>{console.error(e);process.exitCode=1;});
