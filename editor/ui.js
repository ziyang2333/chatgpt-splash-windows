'use strict';
(()=>{
 const el=id=>document.getElementById(id);
 const nick=el('nick'), size=el('size'), save=el('save'),play=el('play'),msg=el('status'),link=el('again');
 let animation=0,busy=false,url;
 const selected=()=>size.value.split(',').map(Number);
 const name=()=>nick.value.trim().replace(/\s+/g,' ');
 if(Math.abs(screen.width/screen.height-1.6)<.04)size.value='2560,1600,60';
 function lock(flag){for(const el of [nick,size,play,save])el.disabled=flag;busy=flag}
 function stop(){cancelAnimationFrame(animation);animation=0;play.textContent='▶　预览动画'}
 function still(){
   stop();link.hidden=true;msg.textContent='昵称会写入视频。公开分享前，请检查预览。';
   const [w,h]=selected();film.style.aspectRatio=w+'/'+h;draw(5.35,name());
 }
 play.onclick=()=>{
   if(animation){still();return}
   play.textContent='■　停止预览';
   let start;
   function tick(now){
     if(start===undefined)start=now;
     const t=Math.min(12,(now-start)/1000);draw(t,name());
     if(t<12)animation=requestAnimationFrame(tick);else stop();
   }
   animation=requestAnimationFrame(tick);
 };
 nick.oninput=size.onchange=still;
 save.onclick=async()=>{
   stop();lock(true);link.hidden=true;
   try{
     if(url)URL.revokeObjectURL(url);
     const blob=await encode(name(),...selected(),p=>{msg.textContent='正在渲染 '+Math.round(100*p)+'%　请保持页面打开。'});
     url=URL.createObjectURL(blob);link.href=url;link.hidden=false;link.click();
     msg.textContent='已导出。若浏览器在文件名后加了数字，请改回 intro.mp4。';
   }catch(e){msg.textContent='导出未完成。'+e.message}
   finally{lock(false)}
 };
 window.addEventListener('beforeunload',ev=>{if(busy){ev.preventDefault();ev.returnValue=true}});
 ready.then(()=>{lock(false);still()}).catch(e=>{msg.textContent='场景加载失败。请完整解压文件，再用 Edge 打开。'+e.message});
})();
