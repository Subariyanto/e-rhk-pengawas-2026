// Isolated rendering/export tests. Synthetic records only, no account/server access.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
let output, title, exported, printed;
const handlers = {};
const rhks = ['I', 'II', 'III', 'IV', 'TAMBAHAN'].map((triwulan, n) => ({id:'R'+n, triwulan, nama_eviden:'Eviden '+n}));
let data = Array.from({length:12}, (_, n) => ({rhk_id:'R'+(n%5), nama_kegiatan:'Kegiatan '+n, tanggal:'2027-01-01', uraian:'Uraian '+n, hasil:'Hasil '+n, kendala:'Kendala '+n}));
const ctx = {
 Page: {MasterRHK:{get:()=>rhks}, Identitas:{get:()=>({pegawai:{nama:'Pengawas Uji',nip:'123'},pejabat_penilai:{}})}},
 Store:{get:(key, fallback)=>key==='kegiatan'?data:fallback, activePeriode:()=> '2027'},
 location:{hash:'#/laporan-triwulan'}, URLSearchParams,
 UI:{shell:(t,h)=>{title=t;output=h;},toast:()=>{}},
 U:{escapeHtml:v=>String(v??''),nl2br:v=>String(v??''),fmtTanggal:v=>String(v),fillTemplate:()=>'',sanitizeFilename:v=>v, downloadBlob:(blob,name)=>{exported={blob,name};}},
 GenHTML:{ttdPengesahanTriwulan:()=>'',ttdBlokPenutup:()=>'',ttdTriwulan:()=>''},
 GenPDF:{printHTML:h=>{printed=h;},htmlToPdfBlob:async h=>h,htmlAsPrintable:h=>{printed=h;}},
 GenDOCX:{htmlToWordDocBlob:(parts,title)=>({parts,title})},
 document:{getElementById:id=>({addEventListener:(ev,fn)=>{handlers[id]=fn;}})}
};
ctx.window=ctx;
vm.runInNewContext(fs.readFileSync('js/pages/laporan_triwulan.js','utf8'),ctx);
(async()=>{
 ctx.Page.LaporanTriwulan();
 assert.match(output,/Laporan Lengkap Satu Tahun/);
 assert.match(output,/tw=TAHUNAN/);
 const order = [...output.matchAll(/href="#\/laporan-triwulan\?tw=([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(order, ['I','II','III','IV','TAMBAHAN','TAHUNAN']);
 assert.match(output,/Tahun 2027/);
 ctx.location.hash='#/laporan-triwulan?tw=TAHUNAN';ctx.Page.LaporanTriwulan();
 assert.equal(title,'Laporan Tahunan');
 assert.match(output,/5 RHK · 12 kegiatan terkait/);
 assert.match(output,/Januari–Desember/);
 assert.match(output,/Rekapitulasi Triwulan I–IV/);
 for(let n=0;n<12;n++){assert.ok(output.includes('Uraian '+n));assert.ok(output.includes('Hasil '+n));}
 await handlers.btnDocx({preventDefault(){}});
 assert.equal(exported.name,'Laporan_Tahunan_2027.doc');
 assert.ok(exported.blob.parts[0].includes('doc-cover'));
 assert.equal(exported.blob.parts.length,14);
 assert.ok(exported.blob.parts.join('').includes('Kendala 11'));
 handlers.btnPrint();assert.match(printed,/LAPORAN TAHUNAN/);
 await handlers.btnPdf({preventDefault(){}});assert.equal(exported.name,'Laporan_Tahunan_2027.pdf');
 ctx.location.hash='#/laporan-triwulan?tw=II';ctx.Page.LaporanTriwulan();
 assert.match(output,/1 RHK · 3 kegiatan terkait/);assert.ok(!output.includes('Uraian 0<'));
 data=[];ctx.location.hash='#/laporan-triwulan?tw=TAHUNAN';ctx.Page.LaporanTriwulan();assert.match(output,/5 RHK · 0 kegiatan terkait/);
 rhks.length=0;ctx.Page.LaporanTriwulan();assert.match(output,/Tidak ada RHK/);
 console.log('PASS: annual card, active year, all five scopes, full activity content, Word cover/pages, PDF/print handlers, quarterly regression, empty data.');
})().catch(err=>{console.error(err);process.exitCode=1;});
