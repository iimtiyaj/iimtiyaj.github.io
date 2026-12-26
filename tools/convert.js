function toUnicode(text,f){const F=FONTS[f];return text.split('\n').map(line=>{let s=[...line].map(c=>F.m[c]??c).join('');for(const[a,b]of F.r)s=s.replace(new RegExp(a,'g'),b.replace(/\\(\d)/g,'$$$1'));return s}).join('\n')}
function toLegacy(text,f){const inv={};for(const[k,v]of Object.entries(FONTS[f].m))if(v&&!(v in inv))inv[v]=k;
const add=(u,k)=>{if(!inv[u]&&k&&!k.includes('undefined'))inv[u]=k};
add('फ',inv['प']+'m');add('ऊ',inv['उ']+'m');add('्र','|');inv['र्']='{';const M=FONTS[f].m;inv['«']=['«','<','|'].find(k=>M[k]=='्र')||'|';
for(const c of 'कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह')add(c,inv[c+'्']+inv['ा']);
for(const[u,p]of[['आ','अा'],['ओ','अाे'],['औ','अाै'],['ो','ाे'],['ौ','ाै'],['ई','इ{']])if(!inv[u])text=text.replaceAll(u,p);
text=text.normalize('NFC').replace(/([टठडढ])्र/g,'$1«').replace(/(र्(?=[क-ह]))?((?:[क-ह]़?्\u200d?)*[क-ह]़?(?:«)?)(ि)?([ा-ीु-ौ]*)/g,(_,r,c,i,m)=>(i||'')+c+m+(r?'\uE000':''));
const max=Math.max(...Object.keys(inv).map(k=>k.length));let out='';
for(let i=0;i<text.length;){if(text[i]=='\uE000'){out+=inv['र्'];i++;continue}
let n=max;while(n&&!inv[text.slice(i,i+n)])n--;if(n){out+=inv[text.slice(i,i+n)];i+=n}else out+=text[i++]}return out}
