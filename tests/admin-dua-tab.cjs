// Presentation regression using synthetic data only. Never reads real storage or calls a server.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
let output = '', generated = [], mutations = 0;
const nodes = new Map();
function node(id) {
  if (!nodes.has(id)) nodes.set(id, {value:'',style:{},dataset:{},handlers:{},classList:{toggle(){},add(){},remove(){}},addEventListener(e,fn){this.handlers[e]=fn;},querySelectorAll(){return [];},innerHTML:''});
  return nodes.get(id);
}
const ctx = {Page:{},location:{hash:'#/admin/aktivasi'},console,
 document:{getElementById:node,querySelectorAll:()=>[],querySelector:()=>null},
 Auth:{currentUser:()=>({role:'admin',nama:'Uji'}),listUsers:()=>[]},
 Store:{activePeriode:()=> '2026'},Tier:{LICENSE_DAYS:365,TRIAL_DAYS:7,TRIAL_MAX_KEGIATAN:5},
 Codes:{getCodes:()=>generated,addNewCode:t=>{mutations++;const c={code:'TEST-'+t,tier:t};generated.push(c);return c;}},
 U:{escapeHtml:v=>String(v??'')},
 localStorage:{getItem:()=>null,setItem(){throw Error('Unexpected write');},removeItem(){throw Error('Unexpected write');}},
 SupabaseSync:{APP_SLUG:'test',isConfigured:()=>false,adminListAccounts(){throw Error('Unexpected API call');}},
};ctx.window=ctx;
for (const f of ['js/lib/ui.js','js/pages/admin_aktivasi.js','js/pages/admin_users.js','js/pages/admin_akun_server.js']) vm.runInNewContext(fs.readFileSync(f,'utf8'),ctx,{filename:f});
const shell = ctx.UI.shell;
ctx.UI.shell=(t,h)=>{output=h;nodes.clear();};ctx.UI.toast=()=>{};
function checkTabs(active) {
 const nav=output.match(/<ul[^>]*id="aktTab"[\s\S]*?<\/ul>/)[0];
 assert.equal((nav.match(/<li /g)||[]).length,2);
 assert.match(nav,/>Kode Aktivasi<\/a>/);assert.match(nav,/>Kelola Akun<\/a>/);
 assert.match(nav,new RegExp('aria-current="page">'+active));
 assert.equal((output.match(/nav-tabs/g)||[]).length,1);
}
(async()=>{
 ctx.Page.AdminAktivasi();checkTabs('Kode Aktivasi');
 assert.match(output,/<div id="tabAkun" hidden>/);assert.match(output,/<div id="tabRandom">/);
 assert.ok(!output.includes('id="tabSync"'));assert.ok(!output.includes('id="btnExportBundle"'));assert.ok(!output.includes('id="patIn"'));
 for (const id of ['btnGenFull','btnGenTrial','btnGen10Full','btnGen10Trial','btnClearUsed','btnRegistryAdd','btnRegistryClear','xlsIn','btnAkunLoad','btnAkunOpenFull','btnRandomExportCsv','btnRandomExportXlsx','btnRandomPrint']) assert.ok(node(id).handlers.click || node(id).handlers.change, id+' handler retained');
 assert.equal(mutations,0);await node('btnGenFull').handlers.click();assert.equal(mutations,0);assert.equal(generated.length,0); // No Admin Key: never issue a local-only active code.
 ctx.location.hash='#/admin/aktivasi?view=akun';ctx.Page.AdminAktivasi();checkTabs('Kelola Akun');
 assert.match(output,/<div id="tabRandom" hidden>/);assert.match(output,/<div id="tabAkun">/);
 node('btnAkunOpenFull').handlers.click();assert.equal(ctx.location.hash,'#/admin/akun-server');
 ctx.Page.AdminAkunServer();checkTabs('Kelola Akun');assert.match(output,/Lanjutan: daftar kode server/);assert.ok(!output.includes('id="akPanelKode" style="display:none;"'));
 assert.ok(node('akLoad').handlers.click);assert.ok(node('akToggle').handlers.click);
 ctx.Page.AdminKodeServer();assert.match(output,/<details class="mt-3" open>/);
 ctx.Page.AdminUsers();checkTabs('Kelola Akun');assert.match(output,/Bukan daftar akun Pusat Lisensi/);
 // Shared sidebar highlights all legacy admin routes, with only one entry.
 for (const hash of ['#/admin/users','#/admin/akun-server','#/admin/aktivasi?view=akun','#/admin/pembelian']) {
  ctx.location.hash=hash;shell('Test','');const html=node('app').innerHTML;
  const sidebar=html.match(/<nav>([\s\S]*?)<\/nav>/)[1];
  assert.equal((sidebar.match(/href="#\/admin\//g)||[]).length,1);assert.match(sidebar,/<a class="active" href="#\/admin\/aktivasi"/);
 }
 console.log('PASS: exactly two tabs, source sections, legacy routes, advanced panels, retained handlers, generation callback and single active sidebar entry; no server/storage access.');
})().catch(e=>{console.error(e);process.exitCode=1;});
