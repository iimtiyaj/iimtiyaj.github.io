{
const $=i=>document.getElementById('j-'+i),say=t=>$('msg').textContent=t;let files=[];
function draw(){$('list').replaceChildren(...files.map((f,i)=>{const li=document.createElement('li'),img=new Image();img.src=f.url;img.alt=f.file.name;li.append(img);
for(const[t,d]of[['←',-1],['→',1],['✕',0]]){const b=document.createElement('button');b.textContent=t;b.ariaLabel=d?'Move':'Remove';b.onclick=()=>{if(!d)files.splice(i,1);else if(files[i+d])[files[i],files[i+d]]=[files[i+d],files[i]];draw()};li.append(b)}return li}))}
$('file').onchange=e=>{let bad=0;for(const f of e.target.files)if(f.type=='image/jpeg')files.push({file:f,url:URL.createObjectURL(f)});else bad++;e.target.value='';draw();say(bad?bad+' file(s) skipped: not JPEG.':'')};
$('size').onchange=()=>$('ori').disabled=$('size').value=='orig';
$('clr').onclick=()=>{files=[];draw();say('')};
$('go').onclick=async()=>{if(!files.length)return say('Add at least one image.');$('go').disabled=true;try{let pdf;
for(let i=0;i<files.length;i++){say(`Converting ${i+1} of ${files.length}…`);
const bm=await createImageBitmap(files[i].file),k=Math.min(1,3000/Math.max(bm.width,bm.height)),c=document.createElement('canvas');c.width=bm.width*k;c.height=bm.height*k;c.getContext('2d').drawImage(bm,0,0,c.width,c.height);
const orig=$('size').value=='orig',fmt=orig?[bm.width*.75,bm.height*.75]:$('size').value,o=orig?(bm.width>bm.height?'l':'p'):$('ori').value;
if(pdf)pdf.addPage(fmt,o);else pdf=new jspdf.jsPDF({unit:'pt',format:fmt,orientation:o});
const W=pdf.internal.pageSize.getWidth(),H=pdf.internal.pageSize.getHeight(),m=orig?0:24,s=Math.min((W-2*m)/c.width,(H-2*m)/c.height);
pdf.addImage(c.toDataURL('image/jpeg',.92),'JPEG',(W-c.width*s)/2,(H-c.height*s)/2,c.width*s,c.height*s);c.width=0;bm.close()}
pdf.save(files[0].file.name.replace(/\.jpe?g$/i,'')+'.pdf');say('PDF downloaded.')}catch(e){say('Could not convert. An image may be damaged or too large.')}$('go').disabled=false};
}
