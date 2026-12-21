const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
let vpsOk=true, lastAction=null;
const ctx={console,AbortController,setTimeout,clearTimeout,TextEncoder,navigator:{userAgent:'test'},
 localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},
 fetch:async(url,opt)=>{
   if(url.includes('erhk-admin-directory')&&opt&&String(opt.body||'').includes('"action"')){
     lastAction=JSON.parse(opt.body);
     return {ok:true,status:200,json:async()=>({success:true,status:'revoked'})};
   }
   return {ok:true,status:200,json:async()=>url.includes('erhk-admin-directory')
     ? vpsOk?{success:true,accounts:[{id:'v1',username:'synthetic@example.test',status:'active',license_code:'TEST',read_only:false}]}:{success:false,reason:'invalid_admin_key'}
     :{success:true,accounts:[{id:'old1',username:'SYNTHETIC@example.test',status:'active'},{id:'old2',username:'legacy@example.test',status:'revoked'}]}};
 }};ctx.window=ctx;
vm.runInNewContext(fs.readFileSync('js/lib/supabase_sync.js','utf8'),ctx);
(async()=>{
 let r=await ctx.SupabaseSync.adminListAccounts('test-key');
 assert.equal(r.success,true);assert.equal(r.accounts.length,2);
 assert.equal(r.accounts[0].id,'v1');assert.equal(r.accounts[0].source,'vps');
 assert.notEqual(r.accounts[0].read_only,true,'VPS accounts must be editable, not read-only');
 assert.equal(r.accounts[1].source,'legacy');
 const stats=await ctx.SupabaseSync.adminGetAccountStats('test-key');
 assert.equal(stats.total_accounts,2);assert.equal(stats.active_accounts,1);
 assert.equal(stats.revoked_accounts,1);assert.equal(stats.codes_with_account,1);
 // Aksi admin dikirim sebagai POST action ke endpoint direktori.
 const act=await ctx.SupabaseSync.adminAccountAction('test-key','block','v1',{});
 assert.equal(act.success,true);assert.equal(lastAction.action,'block');
 assert.equal(lastAction.account_id,'v1');assert.equal(lastAction.admin_key,'test-key');
 const noKey=await ctx.SupabaseSync.adminAccountAction('','block','v1',{});
 assert.equal(noKey.success,false);assert.equal(noKey.reason,'no_admin_key');
 vpsOk=false;r=await ctx.SupabaseSync.adminListAccounts('wrong-key');
 assert.equal(r.success,false);assert.equal(r.reason,'invalid_admin_key');assert.equal(r.accounts,undefined);
 console.log('PASS: VPS directory merged with legacy, duplicate identity prefers VPS, accounts editable, admin actions posted with key, combined statistics and rejection without stale fallback.');
})().catch(e=>{console.error(e);process.exitCode=1;});
