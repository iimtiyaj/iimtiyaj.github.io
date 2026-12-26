for(const a of ['j','p'])document.getElementById('t-'+a).onclick=()=>{for(const b of ['j','p']){document.getElementById('s-'+b).hidden=a!=b;document.getElementById('t-'+b).className=a==b?'main':''}};
