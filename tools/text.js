const $=i=>document.getElementById(i),say=t=>$('msg').textContent=t;
for(const k in FONTS)$('font').add(new Option(k.replaceAll('_',' '),k));$('font').value='Preeti';
function run(){const v=$('in').value;$('out').value=($('dir').value=='u2l'?toLegacy:toUnicode)(v,$('font').value)}
$('in').oninput=$('dir').onchange=$('font').onchange=$('go').onclick=run;
const copy=async id=>{try{await navigator.clipboard.writeText($(id).value);say('Copied.')}catch{$(id).select();say('Press copy on your keyboard.')}};
$('ci').onclick=()=>copy('in');$('co').onclick=()=>copy('out');
$('swap').onclick=()=>{$('in').value=$('out').value;$('dir').value=$('dir').value=='u2l'?'l2u':'u2l';run()};
$('clr').onclick=()=>{$('in').value='';run();say('')};
$('rst').onclick=()=>{$('dir').value='u2l';$('font').value='Preeti';$('clr').onclick()};
