'use strict';
// ISO BMFF writer for one 12 s AVC stream and the bundled, already encoded
// AAC track. Both the movie clock and the audio track edit list use 60000.
function mux(w,h,config,packets){
 const concat=(...parts)=>{
   parts=parts.flat().map(p=>typeof p==='string'?new TextEncoder().encode(p):p);
   const bytes=new Uint8Array(parts.reduce((s,b)=>s+b.length,0));
   let i=0;for(const p of parts){bytes.set(p,i);i+=p.length}return bytes;
 };
 const n=x=>Uint8Array.of(x>>>24,x>>>16,x>>>8,x), s=x=>Uint8Array.of(x>>>8,x);
 const zeros=len=>new Uint8Array(len);
 function atom(tag,...payload){const b=concat(...payload);return concat(n(b.length+8),tag,b)}
 const full=(tag,flags,...b)=>atom(tag,n(flags),...b);
 const audio=Uint8Array.from(atob(art.sound),c=>c.charCodeAt(0));
 function child(buf,name,offset=8){
   const view=new DataView(buf.buffer,buf.byteOffset,buf.length);
   for(let p=offset;p+8<=buf.length;){
     const size=view.getUint32(p);
     if(size<8||p+size>buf.length)break;
     if(String.fromCharCode(...buf.subarray(p+4,p+8))===name)return buf.subarray(p,p+size);
     p+=size;
   }
   throw Error('音频文件结构不完整');
 }
 const sound=child(child(audio,'moov',0),'trak'),samples=child(audio,'mdat',0).subarray(8);
 const table=['mdia','minf','stbl','stco'].reduce((a,k)=>child(a,k),sound);
 if(table.length!==20)throw Error('请使用随附的单块音轨');
 child(sound,'tkhd').set(n(2),20);
 const ftyp=atom('ftyp','isom',n(512),'isomiso2avc1mp41');
 const duration=720000,clock=concat(n(0),n(0),n(60000),n(duration));
 const mat=concat(...[65536,0,0,0,65536,0,0,0,1073741824].map(n));
 const mvhd=full('mvhd',0,clock,n(65536),s(256),zeros(10),mat,zeros(24),n(3));
 const tkhd=full('tkhd',7,zeros(8),n(1),n(0),n(duration),zeros(16),mat,n(w*65536),n(h*65536));
 const mdhd=full('mdhd',0,clock,s(0x55c4),s(0));
 const hdlr=full('hdlr',0,n(0),'vide',zeros(12),'VideoHandler\0');
 const vmhd=full('vmhd',1,zeros(8));
 const dinf=atom('dinf',full('dref',0,n(1),full('url ',1)));
 const avc1=atom('avc1',zeros(6),s(1),zeros(16),s(w),s(h),n(72*65536),n(72*65536),n(0),s(1),zeros(32),s(24),s(65535),atom('avcC',config));
 const stsd=full('stsd',0,n(1),avc1);
 const stts=full('stts',0,n(1),n(packets.length),n(duration/packets.length));
 const stsc=full('stsc',0,n(1),n(1),n(packets.length),n(1));
 const stsz=full('stsz',0,n(0),n(packets.length),...packets.map(f=>n(f.data.length)));
 const keys=packets.map((f,i)=>f.key?i+1:0).filter(Boolean);
 const stss=full('stss',0,n(keys.length),...keys.map(n));
 function header(offset){
   table.set(n(offset),16);
   const stco=full('stco',0,n(1),n(offset+samples.length));
   const stbl=atom('stbl',stsd,stts,stss,stsc,stsz,stco);
   const video=atom('trak',tkhd,atom('mdia',mdhd,hdlr,atom('minf',vmhd,dinf,stbl)));
   return atom('moov',mvhd,video,sound);
 }
 const data=packets.map(f=>f.data),size=data.reduce((x,b)=>x+b.length,8+samples.length);
 return new Blob([ftyp,header(ftyp.length+header(0).length+8),n(size),'mdat',samples,...data],{type:'video/mp4'});
}
async function encode(name,w,h,fps,progress){
 if(!window.VideoEncoder)throw Error('请在支持 WebCodecs 的桌面版 Edge 或 Chrome 中打开');
 const cfg={codec:w>1920?'avc1.640034':'avc1.64002a',width:w,height:h,bitrate:w>1920?41000000:22500000,framerate:fps,latencyMode:'realtime',hardwareAcceleration:'prefer-software',avc:{format:'avc'}};
 if(!(await VideoEncoder.isConfigSupported(cfg)).supported)throw Error('当前浏览器不支持该编码，请试试 1080p 或换用 Edge');
 const target=document.createElement('canvas');target.width=w;target.height=h;
 const c=target.getContext('2d',{alpha:false}); c.imageSmoothingQuality='high';
 const height=W*h/w, packets=[];let config,error;
 const encoder=new VideoEncoder({output(chunk,info){
   const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);
   if(info.decoderConfig?.description)config=new Uint8Array(info.decoderConfig.description);
   packets.push({data,key:chunk.type==='key',time:chunk.timestamp});
 },error:e=>{error=e}});
 const count=fps*T, stamp=i=>Math.round(i*1e6/fps);
 try{
   encoder.configure(cfg);
   for(let i=0;i<count;i++){
     draw(i/fps,name);
     c.drawImage(film,0,(H-height)/2,W,height,0,0,w,h);
     const frame=new VideoFrame(target,{timestamp:stamp(i),duration:stamp(i+1)-stamp(i)});
     try{encoder.encode(frame,{keyFrame:i%fps===0})}finally{frame.close()}
     while(!error&&encoder.encodeQueueSize>3)await new Promise(r=>setTimeout(r,5));
     if(error)throw error;
     if(i%10===0){progress(i/count);await new Promise(r=>setTimeout(r,1))}
   }
   await encoder.flush();
   if(!config||packets.length!==count||packets.some((p,i)=>p.time!==stamp(i)))throw Error('编码缺帧，请关闭占用显卡的应用后重试');
   progress(1);return mux(w,h,config,packets);
 }finally{if(encoder.state!=='closed')encoder.close()}
}
