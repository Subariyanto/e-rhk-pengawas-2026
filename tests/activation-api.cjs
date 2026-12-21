// API contract regression, fake fetch only. Never accesses production credentials/data.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
let ok=true,status=200,body={ok:true,count:1},requests=[];
const ctx={console,AbortController,TextEncoder,setTimeout,clearTimeout, navigator:{userAgent:'test'},localStorage:{getItem:()=>null},
 fetch:async(url,opt)=>{requests.push({url,body:JSON.parse(opt.body)});return {ok,status,json:async()=>body};}};ctx.window=ctx;
vm.runInNewContext(fs.readFileSync('js/lib/supabase_sync.js','utf8'),ctx);
(async()=>{
 let r=await ctx.SupabaseSync.adminRegisterCode('', 'FULL-TEST','test','pro');assert.equal(r.success,false);assert.equal(requests.length,0);
 ok=false;status=403;body={ok:false,error:'invalid_admin_key'};
 r=await ctx.SupabaseSync.adminRegisterCode('test-key','FULL-TEST','test','pro');assert.equal(r.success,false);assert.equal(requests.length,1);assert.ok(requests[0].url.endsWith('/admin-codes'));assert.equal(requests[0].body.app_id,'e-rhk');
 requests=[];ok=false;status=500;body={ok:true};r=await ctx.SupabaseSync.adminRegisterCode('test-key','FULL-TEST','test','pro');assert.equal(r.success,false);assert.equal(requests.length,1);
 requests=[];ok=true;status=200;body={ok:true,count:2};
 r=await ctx.SupabaseSync.adminRegisterCodes('test-key',['FULL-TEST-A','FULL-TEST-B'],'test','pro');assert.equal(r.success,true);assert.equal(requests.length,2);assert.ok(requests[0].url.endsWith('/admin-codes'));assert.ok(requests[1].url.endsWith('/admin_register_codes'));assert.equal(requests[0].body.codes.length,2);
 console.log('PASS: key required, VPS authorization failure, HTTP failure, authoritative VPS-first batch, legacy mirror only after confirmed VPS success.');
})().catch(e=>{console.error(e);process.exitCode=1;});
