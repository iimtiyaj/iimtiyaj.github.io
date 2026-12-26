{
const $=i=>document.getElementById('p-'+i),say=t=>$('msg').textContent=t;let doc,name,job=0;
pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
async function render(n,scale){const p=await doc.getPage(n);let v=p.getViewport({scale});const k=Math.min(1,Math.sqrt(16e6/(v.width*v.height)));if(k<1)v=p.getViewport({scale:scale*k});
const c=document.createElement('canvas');c.width=v.width;c.height=v.height;await p.render({canvasContext:c.getContext('2d'),viewport:v,background:'#fff'}).promise;return c}
const jpeg=async n=>{const c=await render(n,+$('res').value),b=await new Promise(r=>c.toBlob(r,'image/jpeg',+$('q').value));c.width=0;if(!b)throw 0;return b};
const save=(b,f)=>{const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=f;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)};
const file=n=>`${name}-page-${n}.jpg`;
$('file').onchange=async e=>{const f=e.target.files[0];if(!f)return;const me=++job;doc=null;$('list').replaceChildren();
try{say('Opening…');const d=await pdfjsLib.getDocument({data:await f.arrayBuffer(),isEvalSupported:false}).promise;if(me!=job)return;doc=d;name=f.name.replace(/\.pdf$/i,'');
for(let n=1;n<=d.numPages;n++){say(`Preview ${n} of ${d.numPages}…`);const c=await render(n,.3);if(me!=job)return;
const li=document.createElement('li');li.innerHTML=`<img alt="Page ${n}"><label><input type="checkbox" value="${n}" checked> Page ${n}</label><br><button>Download</button>`;li.querySelector('img').src=c.toDataURL('image/jpeg');
li.querySelector('button').onclick=async()=>{try{save(await jpeg(n),file(n))}catch{say('Could not export this page. Try a lower resolution.')}};$('list').append(li)}say(d.numPages+' page(s) ready.')}
catch(err){if(me==job)say(err?.name=='PasswordException'?'This PDF is password-protected.':'This file could not be read as a PDF.')}};
$('all').onclick=()=>{const b=[...document.querySelectorAll('#p-list input')],on=b.some(x=>!x.checked);b.forEach(x=>x.checked=on)};
$('zip').onclick=async()=>{const s=[...document.querySelectorAll('#p-list input:checked')];if(!doc||!s.length)return say('Choose a PDF and at least one page.');$('zip').disabled=true;
try{const z=new JSZip();for(let i=0;i<s.length;i++){say(`Converting ${i+1} of ${s.length}…`);z.file(file(s[i].value),await jpeg(+s[i].value))}save(await z.generateAsync({type:'blob'}),name+'-jpeg.zip');say('ZIP downloaded.')}catch{say('Export failed. Try fewer pages or a lower resolution.')}$('zip').disabled=false};
}
