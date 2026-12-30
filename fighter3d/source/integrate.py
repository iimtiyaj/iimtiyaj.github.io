import re,hashlib,base64
s=open('/mnt/user-data/uploads/games.html',encoding='utf-8',newline='').read()
def sub(old,new):
    global s
    assert s.count(old)==1,old
    s=s.replace(old,new)
block=r"""/* ===== Game 9: Apex Duel (3D fighter; loaded from fighter3d/ only when opened) ===== */
(()=>{
 let loading=null;
 const load=()=>loading||=new Promise((ok,fail)=>{const t=el('script',{src:'fighter3d/fighter3d.js'});t.onload=ok;t.onerror=()=>{loading=null;t.remove();fail()};document.head.append(t)});
 function create(api,o){
  let real=null,dead=false,size=null,note=null;
  const back=$('#bClose'),label=[...back.childNodes];back.replaceChildren('← Game Zone');
  const env={view:$('#view'),quality:()=>Quality.name,touch:()=>matchMedia('(pointer: coarse)').matches,soundOn:()=>sound.on,
   toggleSound:()=>{$('#bSound').click();return sound.on},controls:n=>api.controls(n,true),pause:()=>$('#bPause').click(),
   restart:()=>Arcade.run(),intro:()=>Arcade.intro(),close:()=>Arcade.close(),record:l=>store.set('duel.wins',store.get('duel.wins',0)+1)};
  load().then(()=>{if(dead)return;real=window.Fighter3D.create(api,o,env);if(size)real.view(...size)})
   .catch(()=>{if(dead)return;note=el('p',{textContent:'Apex Duel could not load. Check that the fighter3d folder is next to games.html.'});note.style.cssText='position:absolute;inset:40% 16px auto;text-align:center';env.view.append(note)});
  return{
   get game(){return real},
   view(cw,ch){size=[cw,ch];return real?real.view(cw,ch):[cw,ch]},
   update(dt){real?.update(dt)},draw(g){real?.draw(g)},key(...a){real?.key(...a)},release(){real?.release()},
   destroy(){dead=true;real?.destroy();note?.remove();back.replaceChildren(...label)}
  };
 }
 GAMES.push({order:9,id:'duel',name:'Apex Duel',cat:'Fighting',landscape:true,blurb:'Cinematic 3D fighting.',
  how:['Win two rounds. Desktop: A D move (double-tap or Shift to run), W jump, S crouch, L block, Space dodge.','J / K light and heavy punch, U / I light and heavy kick. Hold S for low attacks and the uppercut; forward + K is a hook.','O uses your special (35 energy). H unleashes the ultimate when the energy bar is full.','Chain light hits into heavy ones for combos. Block just before impact for a perfect counter. Sweeps must be blocked low.','Phone: drag the stick to move, push up to jump and down to crouch; use the buttons to fight. Landscape works best.'],
  options:[{k:'fighter',label:'Your fighter',d:'kael',v:[['kael','Kael · fire'],['nyra','Nyra · lightning']]},{k:'level',label:'CPU difficulty',d:'medium',v:[['easy','Easy'],['medium','Medium'],['hard','Hard']]},{k:'rounds',label:'Rounds to win',d:2,v:[[1,'1'],[2,'2'],[3,'3']]}],
  best:()=>{const w=store.get('duel.wins',0);return w?`Matches won: ${w}`:''},
  thumb(g,w,h){const bg=g.createLinearGradient(0,0,0,h);bg.addColorStop(0,'#2a1740');bg.addColorStop(1,'#b4532f');g.fillStyle=bg;g.fillRect(0,0,w,h);
   const art=new Image();art.onload=()=>{const k=Math.max(w/art.width,h/art.height);g.drawImage(art,(w-art.width*k)/2,(h-art.height*k)/2,art.width*k,art.height*k)};art.src='fighter3d/assets/thumb.jpg'},
  create});
})();
"""
sub("Dashboard.init();\nwindow.Arcade=Arcade;",block+"Dashboard.init();\nwindow.Arcade=Arcade;")
sub("return{open,close,run,step(s)","return{open,close,run,intro,step(s)")
h=base64.b64encode(hashlib.sha256(re.search(r'<script>(.*?)</script>',s,re.S).group(1).encode()).digest()).decode()
sub("script-src 'sha256-NOEEyxWI66eK6H1ctrn9W0htsvX4Be+YxmchrT8pLTk='","script-src 'self' 'sha256-%s'"%h)
sub("img-src 'self' data:; connect-src 'none'","img-src 'self' data: blob:; connect-src 'self' blob:")
open('out/games.html','w',encoding='utf-8',newline='').write(s)
