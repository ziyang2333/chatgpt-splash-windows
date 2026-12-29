
'use strict';
const film=document.getElementById("film"),ctx=film.getContext("2d",{alpha:true});
const background=new Image();background.src=art.background;

const W=2560,H=1600,S=4/3,PAD=60,F=2480,T=12.0;
const {cos,sin,PI,sqrt,max,min}=Math;
const smooth=(t,a,b)=>{let x=min(1,max(0,(t-a)/(b-a)));return x*x*(3-2*x)};
const craft=new Image();craft.src=art.craft;
const layer=document.createElement('canvas');layer.width=W;layer.height=H;
const gl=layer.getContext('webgl2',{antialias:true,alpha:true,preserveDrawingBuffer:true,premultipliedAlpha:true});
function program(vs,fs){
 const p=gl.createProgram();
 for(const [src,type] of [[vs,gl.VERTEX_SHADER],[fs,gl.FRAGMENT_SHADER]]){
 const sh=gl.createShader(type);gl.shaderSource(sh,'#version 300 es\nprecision highp float;\n'+src);gl.compileShader(sh);
 if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));gl.attachShader(p,sh)}
 gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p
}
const view=program(`
layout(location=0) in vec3 geom;
layout(location=1) in vec2 uv;
uniform float time;
uniform float lightUp;
out vec3 P;out vec2 st;out vec3 spun;out vec3 shellN;out vec3 lipDir;
const float focal=2480.;
vec3 turn(vec3 p,vec3 axis,float angle){
 return p*cos(angle)+cross(axis,p)*sin(angle)+axis*dot(axis,p)*(1.-cos(angle));
}
void main(){
 float t=time;
 // Broadside passage. Spin the entire structure about the line through the hatch and truss before changing its bearing.
 vec3 axis=normalize(vec3(.66,-.057,-.79));
 vec3 pivot=vec3(-10.91,-121.,-2480.);
 vec3 p=geom-pivot;
 float roll=radians(-25.5+12.75*t);
 p=turn(p,axis,roll);
 float u=t/5.4;
 float yaw=.032-.046*t;
 float pitch=.020-.082*u;
 p=turn(p,vec3(0.,1.,0.),yaw);
 p=turn(p,vec3(1.,0.,0.),pitch);
 spun=p;
 // Two independent normal fields for the cylindrical hull and the beveled docking port.
 vec2 d=uv*vec2(1536.,1024.);
 float k=clamp((d.x-360.)/750.,0.,1.);
 float localY=(497.+67.*k-d.y)/(336.-122.*k);
 vec3 up=normalize(vec3(.022,1.,-.053));
 vec3 side=normalize(cross(axis,up));
 float theta=asin(clamp(localY,-.989,.989))+roll;
 shellN=side*cos(theta)+up*sin(theta);
 shellN=turn(turn(shellN,vec3(0.,1.,0.),yaw),vec3(1.,0.,0.),pitch);
 vec2 b=(d-vec2(206.,506.))/vec2(187.,-231.);
 vec3 lip=normalize(side*b.x+up*b.y+vec3(.0001));
 lipDir=turn(turn(turn(lip,axis,roll),vec3(0.,1.,0.),yaw),vec3(1.,0.,0.),pitch);
 // A slow turn out of the viewer's line of sight. Depth increases along the course.
 float bearing=.002+.0095*t+.0125*t*t;
 float range=focal*(1.0+.022*t+.0055*t*t);
 float y=-124.-4.*t-4.5*t*t-1.86*t*t*t;
 vec3 c=vec3(sin(bearing)*range,y,-cos(bearing)*range);
 P=p+c;
 st=uv;
 gl_Position=vec4(P.xy*vec2(2.5833333,4.133333333),-.95*P.z-500.,-P.z);
}`,`
in vec3 P;in vec2 st;in vec3 spun;in vec3 shellN;in vec3 lipDir;
uniform sampler2D tex;
uniform float lightUp;
uniform float time;
out vec4 frag;
float sq(float x){return x*x;}
void main(){
 vec4 raw=texture(tex,st);float alpha=raw.a;
 vec3 v=normalize(-P);vec3 n=normalize(cross(dFdx(P),dFdy(P)));
 if(alpha<.022)discard;
 if(dot(n,v)<0.)n=-n;
 vec3 sun=normalize(vec3(-.27,.826,-.49));
 vec3 h=normalize(v+sun);
 vec3 col=raw.rgb;
 float y=dot(col,vec3(.25,.63,.12));
 vec2 d=st*vec2(1536.,1024.);
 vec2 cap=(d-vec2(206.,506.))/vec2(187.,231.);
 float r=length(cap);
 float mask=1.-smoothstep(.95,1.21,r);
 float metal=smoothstep(.45,.92,y);
 float top=smoothstep(-14.,176.,spun.y);
 float sky=1.-smoothstep(.24,.57,st.y-.06*st.x);
 float pulse=lightUp;
 float hull=(1.-smoothstep(1030.,1160.,d.x))*(1.-mask);
 vec3 nn=normalize(mix(n,shellN,hull*.86));
 float key=dot(sun,nn);
 float graze=dot(normalize(lipDir),sun);
 float rim=pow(max(0.,1.-abs(dot(v,n))),2.1);
 // Lighting fixed in the world. Wrinkles and recesses break up the terminator.
 vec2 grad=vec2(dFdx(y),dFdy(y));
 float relief=clamp(dot(grad,vec2(-.48,.88)),-.22,.22);
 float horizon=key+.34*relief+.053*(y-.49)+.022*sin(d.x*.028+1.9*shellN.y)+.085;
 float beam=smoothstep(-.098,.112,horizon);
 float shine=beam*(.408+.783*max(horizon,0.));
 shine=mix(shine,.22*top+.42*sky+.50*max(0.,dot(sun,n)),smoothstep(1030.,1180.,d.x));
 shine*=1.-mask;
 vec3 indirect=vec3(.147,.201,.287)*(.86+.35*pulse)*(.85+.38*top);
 vec3 daylight=vec3(1.15,1.044,.895)*(.88+.24*pulse);
 vec3 lit=pow(col,vec3(1.18))*(indirect+daylight*shine);
 lit+=.085*rim*vec3(.76,.84,1.)*y;
 float bevel=exp(-sq((r-.847)*6.0))+.18*exp(-sq((r-.66)*30.));
 float metalRim=smoothstep(.58,.94,graze);
 lit+=daylight*bevel*metalRim*pow(y,1.66)*.78;
 float ridge=exp(-sq((r-.78)*28.))+.7*exp(-sq((r-.94)*24.))+.65*exp(-sq((r-.68)*44.));
 lit+=vec3(1.,.838,.56)*ridge*pow(max(0.,graze),9.)*pow(y,1.73)*2.3;
 lit+=vec3(.45,.61,.89)*mask*exp(-sq((r-.887)*14.))*pow(max(-graze,0.),6.)*y*.29;
 // Warm specular return on the foil, cold light on the underside and hatch.
 float ridgeLight=exp(-sq((shellN.y-.847+.38*relief)*16.));
 lit+=vec3(1.,.898,.758)*ridgeLight*metal*hull*beam*(.30+.285*pulse);
 float spec=pow(max(0.,dot(n,h)),39.);
 lit+=daylight*spec*metal*.50;
 lit+=vec3(1.,.886,.66)*pow(y,9.)*(.086+.36*beam+.31*metalRim*bevel);
 lit+=vec3(.44,.57,.86)*pow(y,2.)*.065*(1.-beam);
 lit=mix(lit,1.-.18*exp(-(lit-.82)/.18),step(vec3(.82),lit));
 frag=vec4(lit*alpha,alpha);
}`);
const data=[],idx=[];
function vertex(x,y){
 const u=x/1536,v=y/1024;
 const r=Math.hypot((x-206)/189,(y-506)/232);
 const mix=(a,b,t)=>a+(b-a)*t;
 const atX=795+.748*x,atY=661+.748*(y-506);
 const rx=(atX-960)/F,ry=(540-atY)/F;
 // Ray intersection with the annular docking face, including the recessed hatch.
 const front=(F-.835*(-10.91)+.072*(-121))/(1+.835*rx-.072*ry);
 const hatch=front+39*(1-smooth(r,.53,.635))-9*(smooth(r,.68,.735)-smooth(r,.774,.80));
 const section=(x-352)/758;
 const ring=(y-497-67*section)/(336-122*section);
 const cyl=Math.exp(-.78*ring*ring);
 const start=2524-147*cyl+max(0,x-360)*.21;
 const taper=(x-464)/648;
 const shell=2513+(x-464)*1.155-172*cyl;
 const flange=mix(start,shell,smooth(x,378,638));
 const near=mix(hatch,flange,smooth(r,.91,1.56));
 const truss=3235+1.07*(x-1140)-.019*(y-510);
 const wing=3392+.57*(x-1270)+.018*(y-514);
 const base=mix(near,truss,smooth(x,910,1085));
 const z=mix(mix(base,truss,smooth(x,922,949)*(1-smooth(y,319,408))),wing,smooth(x,1198,1320));
 data.push(rx*z,ry*z,-z,u,v)
}
const nx=275,ny=196;
for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
 vertex(1536*i/nx,1024*j/ny);
 if(i&&j){const k=j*(nx+1)+i;idx.push(k-nx-2,k-nx-1,k,k,k-1,k-nx-2)}
}
gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(idx),gl.STATIC_DRAW);
for(let [i,len,off] of [[0,3,0],[1,2,12]]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,len,gl.FLOAT,false,20,off)}
gl.useProgram(view);gl.enable(gl.DEPTH_TEST);
function prepare(){
 gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,craft);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 gl.generateMipmap(gl.TEXTURE_2D)
}
function station(t,p){
 gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
 gl.uniform1f(gl.getUniformLocation(view,'time'),t);
 gl.uniform1f(gl.getUniformLocation(view,'lightUp'),p);
 if(t<6.0)gl.drawElements(gl.TRIANGLES,idx.length,gl.UNSIGNED_SHORT,0);
 return layer;
}


// Dawn over the Atlantic. The coordinates are measured on the 1920 x 1080 plate.
// Phase is shared with the camera pass and the sunlight on the spacecraft.
const drawDawn=(()=>{
 const ex=446.4,ey=789.9,r=155.7,angle=-.718;
 const nx=Math.cos(angle),ny=Math.sin(angle);
 const q=(a,b,x)=>{const f=Math.max(0,Math.min(1,(x-a)/(b-a)));return f*f*(3-2*f)};

 // Apply a cool predawn exposure uniformly across the sunlit face. The original
 // limb and cloud texture share one exposure curve; there is no local shadow.
 const side=440, pre=document.createElement('canvas');pre.width=pre.height=side;
 const u=pre.getContext('2d'),levels=u.createImageData(side,side);
 for(let y=0;y<side;y++)for(let x=0;x<side;x++){
  const k=(y*side+x)*4,dx=x+.5-side/2,dy=y+.5-side/2;
  const limb=Math.hypot(dx,dy);
  const inside=1-q(166,216,limb);
  const illumination=q(-75,75,dx*nx+dy*ny);
  levels.data[k]=2;levels.data[k+1]=8;levels.data[k+2]=16;
  levels.data[k+3]=Math.round(255*.30*inside*illumination);
 }
 u.putImageData(levels,0,0);
 const halo=(x,y,w,h,rotation,rgb,a)=>{
   if(a<.002)return;
   ctx.save();ctx.translate(x,y);ctx.rotate(rotation);ctx.scale(w,h);
   const g=ctx.createRadialGradient(0,0,0,0,0,1);
   for(const [d,b] of [[0,1],[.1,.87],[.25,.56],[.45,.23],[.67,.064],[.86,.009],[1,0]])g.addColorStop(d,'rgba('+rgb+','+(a*b)+')');
   ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
 };
 let seed=718923;
 const rand=()=>{seed=seed*16807%2147483647;return seed/2147483647};
 const field=Array.from({length:192},()=>{
   const z=Math.pow(rand(),2.2);
   return {x:rand()*2090-75,y:rand()*1300-110,
     vx:-(1.2+z*11.6)*(.88+.5*rand()),vy:(1.8+z*6.2)*(rand()-.37),
     r:.56+z*1.13,a:.25+.34*rand(),z,phase:rand()*Math.PI*2,omega:.54+rand()*.71,warm:rand()<.19}
 });
 let sky;
 function firmament(){
  if(sky)return sky;
  sky=document.createElement("canvas");sky.width=2560;sky.height=1600;
  const c=sky.getContext("2d",{alpha:false});
  c.fillStyle="#010205";c.fillRect(0,0,2560,1600);
  const plate=document.createElement("canvas");plate.width=2560;plate.height=1440;
  const p=plate.getContext("2d");p.imageSmoothingQuality="high";p.drawImage(background,0,0,2560,1440);
  const src=p.getImageData(0,0,2560,1440).data,dst=c.createImageData(2560,1600);
  for(let row=0;row<1600;row++){
    const y=row-80, ay=y+80*(1-q(-80,660,y)),lo=Math.floor(ay),f=ay-lo;
    const blend=q(1355,1440,y);
    for(let col=0;col<2560;col++){
      const k=4*(row*2560+col),j=4*(Math.min(1438,Math.max(0,lo))*2560+col);
      for(let i=0;i<3;i++)dst.data[k+i]=((1-f)*src[j+i]+f*src[j+10240+i])*(1-blend)+blend*[1,2,5][i];
      dst.data[k+3]=255;
    }
  }
  c.putImageData(dst,0,0);
  for(let i=0;i<1680;i++){
    const x=rand()*2560,y=1400+200*rand(),b=rand()**8;
    c.globalAlpha=q(1410,1520,y)*(.075+.78*b);c.fillStyle=rand()<.16?"#ffe2bd":"#c6daff";
    c.beginPath();c.arc(x,y,.28+rand()*.51+b*.45,0,2*PI);c.fill();
  }return sky;
 }
 return function drawDawn(t,phase){
   const p=Math.max(0,Math.min(1,phase));
   ctx.save();ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
   ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
   // Small angular camera drift carries the sky and limb together.
   ctx.scale(S,S);ctx.translate(0,PAD);ctx.translate(-2.0-2.63*t,-9.7+.94*t);ctx.scale(1.013,1.013);
   ctx.drawImage(firmament(),0,-PAD,1920,1200);

   ctx.globalAlpha=1-p;
   ctx.drawImage(pre,ex-side/2,ey-side/2);
   ctx.globalAlpha=1;
   ctx.globalCompositeOperation='lighter';
   // The Sun grazes the same illuminated limb as the plate, with a very
   // small parallax shift and a much wider falloff along the atmosphere.
   const at=angle-.046*(1-p),d=r-4.6+10.8*p;
   const sx=ex+Math.cos(at)*d,sy=ey+Math.sin(at)*d;
   const rise=p*p*(1.36-.36*p);
   halo(sx+nx*5,sy+ny*5,142+111*p,136+102*p,0,'255,132,66',.156*rise);
   halo(sx,sy,15+20*p,51+36*p,at,'255,162,84',.245*p);
   halo(sx,sy,36+24*p,36+24*p,0,'255,208,147',.37*rise);
   halo(sx,sy,8+9*p,10+9*p,at,'255,243,205',.67*rise);
   halo(sx,sy,88+71*p,1.35,0,'255,201,146',.095*rise);
   // Sparse foreground dust has parallax. The actual stellar background stays fixed.
   for(const m of field){
     const x=m.x+m.vx*(t+.42*p),y=m.y+m.vy*t;
     const clear=q(168,208,Math.hypot(x-ex,y-ey))*q(.86,1.20,Math.hypot((x-1183)/389,(y-663)/108));
     if(clear<.02)continue;
     const a=clear*m.a*(.7+.30*Math.cos(m.phase+m.omega*t))*(.88+.12*p);
     ctx.fillStyle=m.warm?'rgb(255,220,176)':'rgb(198,221,255)';
     ctx.globalAlpha=a;ctx.beginPath();ctx.arc(x,y,m.r,0,Math.PI*2);ctx.fill();
     if(m.z>.62){ctx.globalAlpha=1;halo(x,y,m.r*4,m.r*4,0,m.warm?'255,211,161':'175,206,254',a*.27)}
   }
   ctx.restore();
 };
})();

window.mainCtx=ctx;
function title(t,name,ctx=window.mainCtx){
 // Position the two runs as one lockup. Keep a natural word space across scripts.
 const han='570 58px "PingFang SC","Noto Sans SC","Microsoft YaHei UI",sans-serif';
 const latin='600 66px -apple-system,"Segoe UI Variable Display","Segoe UI",Arial,sans-serif';
 const left='世界与你同在', cn=/[^\x00-\x7f]/.test(name),track=1.05, nameTrack=cn?1.05:-.72, gap=name?(cn?25:28):0;
 const measure=(s,f,k)=>{ctx.font=f;ctx.letterSpacing=k+'px';return ctx.measureText(s).width};
 ctx.save();ctx.scale(S,S);ctx.translate(224,124+PAD);ctx.textBaseline='alphabetic';ctx.textAlign='left';ctx.fontKerning='normal';
 const a=measure(left,han,track),b=measure(name,cn?han:latin,nameTrack);
 const width=a+b+gap, k=Math.min(1,756/width);
 ctx.translate(960,540);ctx.scale(k,k);ctx.translate(-960,-540);
 const x=(1920-width)/2;
 const ink=ctx.createLinearGradient(0,507,0,575);
 ink.addColorStop(0,'#ffffff');ink.addColorStop(.52,'#f5f7fa');ink.addColorStop(1,'#d5dce5');
 ctx.fillStyle=ink;
 function line(s,font,sp,x,y){ctx.font=font;ctx.letterSpacing=sp+'px';ctx.fillText(s,x,y)}
 line(left,han,track,x,560);
 line(name,cn?han:latin,nameTrack,x+a+gap,cn?560:557);
 ctx.restore()
}

// The same faint star is the optical centre of both passes.
const mark=new Image();mark.src=art.mark;
function focus(t){
 const px=-2-2.63*t+1.013*837.5*1920/1672;
 const py=-9.7+.94*t+1.013*475.5*1080/941;
 const q=smooth(t,5.83,7.44);
 return [px*(1-q)+960*q,py*(1-q)+540*q];
}
const horizonGL=(()=>{
const out=document.createElement('canvas');out.width=W;out.height=H;
const g=out.getContext('webgl2',{alpha:false,preserveDrawingBuffer:true,antialias:false});
function shader(vs,fs){
 const p=g.createProgram();for(const [src,type] of [[vs,g.VERTEX_SHADER],[fs,g.FRAGMENT_SHADER]]){
 const sh=g.createShader(type);g.shaderSource(sh,'#version 300 es\nprecision highp float;\n'+src);
 g.compileShader(sh);if(!g.getShaderParameter(sh,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(sh));
 g.attachShader(p,sh)}
 g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));return p
}
const math=`
uniform float tm;
uniform vec2 center;
uniform float radius;
const vec2 resolution=vec2(1920.,1200.);const vec2 extra=vec2(0.,60.);
const float tau=6.2831853;
vec2 rot(vec2 p,float a){float s=sin(a),c=cos(a);return vec2(p.x*c-p.y*s,p.y*c+p.x*s);}
float gauss(float a){return exp(-a*a);}
`;
const lens=shader(`
void main(){vec2 x=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(x,0.,1.);}`,math+`
uniform sampler2D sky;
uniform sampler2D grain;
uniform sampler2D insignia;
out vec4 frag;
float noise(vec2 p){return texture(grain,p).r;}
float bands(float rho,float a,float speed){
 float z=log(max(.05,rho));float theta=a/tau-.045*tm-.078*speed+.054*z;
 float n=noise(vec2(theta,z*.179));
 float f=noise(vec2(theta*2.+.018*n,z*.46+.013*n));
 float v=noise(vec2(theta*3.,z*.98+.004*f));
 float s=noise(vec2(theta*5.,z*1.78+.002*v));
 return .15+pow(.30*n+.30*f+.24*v+.16*s,2.65)*2.73;
}

// The incoming exposure is local. No part of this pass rescales the sky.
void main(){
 vec2 xy=vec2(gl_FragCoord.x*.75,resolution.y-gl_FragCoord.y*.75)-extra;
 vec2 v=xy-center;float r=max(length(v),.001);
 float R=max(.01,radius);
 float d=r/R;
 vec3 light=vec3(0.);
 vec3 bg=vec3(0.);
 float full=smoothstep(6.48,8.47,tm)*(1.-smoothstep(10.48,10.86,tm));
 if(tm<8.62){
  vec3 original=texture(sky,(xy+extra)/resolution).rgb;
  float re=length(xy-vec2(435.8,795.6));
  float earth=1.-smoothstep(163.,201.,re);
  float plane=.113*sin(xy.x*.013+xy.y*.004)+.072*sin(xy.y*.017-xy.x*.009);
  float depart=mix(5.32+.00236*r+plane,4.74+.00341*r,earth);
  float lift=mix(smoothstep(-.12,.37,tm-depart),smoothstep(-.06,.154,tm-depart),earth);
  bg=original*(1.-lift);
 }

 if(full>.0&&d<7.9){
  // A tilted disk with a lensed far edge, fine photon ring and a broad,
  // dim corona. Temperature and Doppler brightness vary across the ellipse.
  vec2 w=rot(v/R,.207);
  float a=atan(w.y,w.x);
  float beaming=.68-.33*w.x/d-.14*w.y/d;
  float rim=d-1.;
  float turn=tm-6.;
  float fade=smoothstep(.13,1.,R);
  vec3 hot=vec3(1.,.921,.774);
  vec3 cool=vec3(.47,.668,.96);
  vec3 gas=mix(vec3(1.,.485,.211),vec3(.41,.61,.96),smoothstep(-1.42,1.02,w.x+.45*w.y));
  float ringTex=bands(d,a,turn);
  float ringWidth=max(.008,1.23/R);
  light+=mix(hot,cool,smoothstep(.15,1.,w.x))*(.72+.32*beaming)*(gauss(rim/ringWidth)*1.98+.37*gauss(rim/(.043+ringWidth)));
  light+=gas*(.20*gauss(rim/.17)+.08*gauss(rim/.51))*beaming;
  vec3 edgeLight=light;
  float outer=smoothstep(-.008,.18,rim)*exp(-max(0.,rim)*3.84);
  float arch=.96-.41*w.y/d;
  light+=mix(hot,gas,.65)*outer*ringTex*beaming*arch*1.09;
  // Far-side emission bends over the black silhouette.
  float corona=sqrt(w.x*w.x*.72+((w.y+.091)/.974)*((w.y+.091)/.974));
  float back=(1.-smoothstep(-.88,.14,w.y));
  float arc=exp(-abs(corona-1.24)*6.4)*smoothstep(1.006,1.048,d);
  light+=mix(gas,hot,.46)*arc*back*bands(corona,a,.41*turn)*beaming*1.19;
  vec3 haloLight=light;
  float darken=1.-smoothstep(5.2,7.85,d);
  float Y=w.y-.29/(1.+.54*w.x*w.x);
  float inc=.151+.018*sin(turn*.83);
  float disk=sqrt(w.x*w.x+Y*Y/(inc*inc));
  float az=atan(Y/inc,w.x);
  float kepler=turn/(.55+disk*.42);
  float body=smoothstep(1.1,1.5,disk)*(1.-smoothstep(1.65,5.91,disk));
  float front=smoothstep(-.15,.055,Y)+smoothstep(1.05,1.71,abs(w.x))*(1.-smoothstep(-.15,.055,Y));
  float density=body*front*bands(disk,az,kepler)*pow(1.55/max(disk,1.4),1.64);
  float boost=1.-.50*w.x/max(disk,.1);
  float luma=boost*density;
  vec3 ribbon=mix(gas,vec3(1.,.885,.714),clamp(luma*.53+.18,0.,.9));
  light+=ribbon*luma*1.46;
  light+=gas*gauss((Y-.088)/.38)*.086*darken;
  light+=gas*gauss(Y/.078)*.058*darken;
  // Energy fades along the rotating filaments while the angular diameter stays fixed.
  if(tm>8.78){
    float u=smoothstep(8.78,10.73,tm);
    float spin=a-1.98*(tm-8.78)+.91*log(max(1.,d));
    float wake=.5+.5*sin(2.*spin+.84*sin(3.*spin)+.43*sin(5.*spin+.8));
    float striation=textureLod(grain,vec2(spin/tau+.32,log(max(.01,d))*.084+turn*.02),0.).r;
    float gap=.118*(striation-.5)+.12*sin(5.*spin+.35)*sin(2.*spin);
    float edgeTime=9.84+.40*wake+gap;
    float after=1.-smoothstep(edgeTime-.51,edgeTime+.45,tm);
    float haloTime=9.51+.26*wake+.11*(ringTex-.5)+gap;
    float hotCloud=1.-smoothstep(haloTime-.58,haloTime+.47,tm);
    float across=.128*sin(2.*az-.95*tm+.73*disk);
    float particulate=.18*(bands(disk,az,kepler)-.68);
    float emission=9.75-.091*clamp(disk,1.,6.)+across+particulate;
    float sheet=1.-smoothstep(emission-.54,emission+.46,tm);
    vec3 diskLight=light-haloLight;
    vec3 coronaLight=haloLight-edgeLight;
    float fray=smoothstep(9.08,10.18,tm);
    after*=mix(1.,(.16+.84*wake)*(.64+.46*striation),fray);
    hotCloud*=mix(1.,.36+.44*wake+.47*striation,fray);
    light=diskLight*sheet*sheet+coronaLight*hotCloud+edgeLight*after*after;
    float glimmer=smoothstep(9.22,9.97,tm)*(1.-smoothstep(9.97,10.82,tm));
    float trace=(.034+.15*wake)*gauss((d-1.)/(.16+.37*u))*glimmer;
    light+=mix(gas,vec3(.774,.85,1.),.2)*trace*(.52+.43*ringTex);
  }



  // Uneven illumination lets the first orbiting material trace the shadow.
  float plume=.5+.5*cos(a-3.41*turn+1.2*log(max(d,.5))+.7*sin(2.*a+turn));
  float litArc=mix(pow(plume,3.1),1.,smoothstep(7.19,8.50,tm));
  light*=darken*full*fade*(.13+.87*litArc);
 }
 float spark=smoothstep(5.53,5.96,tm)*(1.-smoothstep(5.96,6.29,tm));
 float brightness=.76*spark;
 vec3 point=vec3(1.,.883,.749)*(1.5*gauss(r/3.3)+.52*gauss(r/8.)+.14*gauss(r/26.)+.061*gauss(r/82.)+.25*gauss(v.y/1.42)*gauss(v.x/64.))*brightness;
 vec3 col=bg+point+light;
 vec3 before=col;
 col=mix(col,.76+.24*(1.-exp(-max(col-.76,vec3(0.))/.24)),step(vec3(.76),col));
  // The mark has no scale animation. Its outer paths catch a faint grazing light
  // and acquire their final neutral white as the remaining gas goes dark.
  float dusk=smoothstep(9.35,11.45,tm);
  vec3 shade=vec3(16.,17.,19.)/255.;
  vec3 ambient=shade*dusk;
  if(tm>=9.42&&r<330.){
    vec2 uv=.5+v/264.;
    float sideLight=clamp((v.x+.46*v.y)/124.+.5,0.,1.);
    float tilted=v.x/121.+v.y/212.;
    float appear=9.62+.46*sideLight+.13*(1.-smoothstep(22.,60.,r));
    float show=smoothstep(appear,appear+1.13,tm);
    float highlight=gauss((tm-appear-.43)/.29);
    float softness=.54+2.65*(1.-show)*(1.-show);
    float outer=textureLod(insignia,uv,softness).a;
    float inside=textureLod(insignia,uv,.48).a;
    float glow=textureLod(insignia,uv,4.5).a;
    float diffusion=textureLod(insignia,uv,5.73).a;
    float bright=clamp(show+.125*highlight,0.,1.);
    float logo=mix(outer,inside,smoothstep(.17,.92,show));
    vec3 tint=mix(vec3(1.,.756,.496),vec3(.46,.71,1.),smoothstep(-.48,.52,tilted));
    vec3 filament=mix(tint,vec3(1.),smoothstep(.13,.83,show));
    vec3 halo=tint*highlight*(.282*glow+.17*diffusion+.077*gauss(r/124.));
    ambient+=halo*(1.-smoothstep(60.,138.,r));
    ambient+=.024*tint*gauss(r/171.)*smoothstep(9.48,10.29,tm)*(1.-smoothstep(10.34,11.32,tm));
    ambient=mix(ambient,filament,bright*logo);
  }
  col=clamp(col+ambient,0.,1.);


 frag=vec4(mix(before,col,smoothstep(5.55,6.12,tm)),1.);
}
`);
const dust=shader(math+`
// Each star, piece of atmosphere, city light and glyph fragment carries its
// own arrival time, line-of-sight depth, angular momentum and radiance.
layout(location=0) in vec2 xy;
layout(location=1) in vec3 color;
layout(location=2) in vec4 motion; // departure, fall time, momentum, kind
layout(location=3) in vec2 grain;  // depth, flicker
uniform float trail;
out vec3 flux;
void main(){
 float age=tm-motion.x;
 float s=trail*float(gl_VertexID)/11.;
 float z=grain.x;
 float kind=motion.w;
 bool globe=kind==1.;
 bool text=kind==2.;
 bool flare=kind==3.;
 float exposure=flare?.149:(globe?.109:(text?.068:.121));
 float u=(age-s*exposure*(.54+grain.y*.87))/motion.y;
 if((!text&&u<-.04)||u>1.045){
    gl_Position=vec4(2.,2.,0.,1.);gl_PointSize=1.;flux=vec3(0.);return;
 }
 u=clamp(u,0.,1.);
 vec2 off=xy-center;
 float r=max(1.,length(off));
 float u2=u*u;
 float m=u2*(.52+.48*u);
 float R=radius*smoothstep(6.22,7.45,tm);
 float capture=min(r*.64,R*(.85+.102*z));
 float dist=mix(r,capture,m);
 // The source is lifted off the plane, stretched into streams, then winds
 // round the centre with increasing angular velocity before occultation.
 float bend=.205*u2+.99*log((r+39.)/(dist+39.))+.68*m*m*m;
 float a=motion.z*bend;
 vec2 q=rot(off,a)*(dist/r);
 float orbit=smoothstep(.38,1.,u);
 float discTilt=.17*orbit;
 vec2 orbitPlane=rot(q,.207);
 orbitPlane.y=orbitPlane.y*(1.-discTilt)+z*orbit*(text?11.:17.);
 q=rot(orbitPlane,-.207);
 float glide=smoothstep(.01,.76,u)*(1.-smoothstep(.76,1.,u));
 q+=glide*vec2(z,grain.y-.5)*(text?8.:(globe?4.:16.));
 float core=length(q);
 float shade=smoothstep(R*.945,R*1.07+.08,core);
 float gain=(1.-smoothstep(.90,1.,u))*shade;
 if(!text)gain*=smoothstep(-.012,globe?.115:.184,age);
 float heat=smoothstep(.06,.61,u);
 vec3 tint=color;
 if(text){
   tint=mix(tint,tint*vec3(.83,.90,1.),heat);
   gain*=1.-.63*heat;
 }else if(globe){
   float warm=smoothstep(-.025,.15,color.r-color.b);
   tint*=mix(vec3(.7,1.,1.36),vec3(1.29,1.04,.82),warm)*heat+vec3(1.-heat);
   gain*=1.02-.53*heat;
 }else if(flare){
   gain*=smoothstep(.01,.28,u)*(.83+.27*sin(23.*u+z*13.));
 }else{
   gain*=1.06-.35*heat;
 }
 gain*=1.-.66*orbit;
 float sz=text?1.:(globe?1.1:1.44);
 if(flare)sz=1.54+1.09*grain.y;
 if(trail>.5){
   float speed=smoothstep(.047,.47,u);
   float weight=flare?.805:(globe?.091:(text?.121:.107));
   gain*=speed*weight*(1.-s)*(.58+.9*grain.y);
 }else{
   if(!text)gain/=sz*sz;
 }
 flux=gain*tint;
 gl_Position=vec4((q+center+extra)*vec2(2.,-2.)/resolution+vec2(-1.,1.),0.,1.);
 gl_PointSize=sz;
}

`,`in vec3 flux;out vec4 frag;void main(){frag=vec4(flux,1.);}`);
const quad=g.createVertexArray();
g.bindVertexArray(quad);
let seed=917; const rand=()=>{seed=seed*16807%2147483647;return seed/2147483647};
const cache=new Map();
function cloud(points,streaks){
 const make=(array,instanced)=>{
   const vao=g.createVertexArray();
   g.bindVertexArray(vao);g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());
   g.bufferData(g.ARRAY_BUFFER,new Float32Array(array),g.STATIC_DRAW);
   for(const [i,len,off] of [[0,2,0],[1,3,8],[2,4,20],[3,2,36]]){
    g.enableVertexAttribArray(i);g.vertexAttribPointer(i,len,g.FLOAT,false,44,off);
    if(instanced)g.vertexAttribDivisor(i,1);
   }
   return {vao,n:array.length/11}
 };
 return [make(points,false),make(streaks,true)]
}
function gatherSky(){
 const points=[],streaks=[];
 const raw=ctx.getImageData(0,0,W,H).data;seed=903478;
 for(let j=0;j<H;j++)for(let i=0;i<W;i++){
   const k=4*(j*W+i),x=(i+.5)/S,y=(j+.5)/S-PAD;
   const lum=(raw[k]+2*raw[k+1]+raw[k+2])*.25;
   if(lum<3.6)continue;
   const eu=x-435.8,ev=y-795.6;
   const re=eu*eu+ev*ev;
   const globe=re<192*192;
   const sample=globe?1:lum>69?1:lum>30?.35:lum>14?.19:.094;
   if(sample<1&&rand()>sample)continue;
   const distance=Math.hypot(x-958,y-548);
   const cloudDepth=sin(x*.013+y*.004)*.113+sin(y*.017-x*.009)*.072;
   const layer=globe?Math.sqrt(max(0,1-re/24950)):0;
   const e=globe?1-smooth(Math.sqrt(re),163,201):0;
   const j1=rand(),j2=rand();
   const z=globe?.90*layer-.32+.27*(j1-.5):2*j1-1;
   const r=raw[k]/255,g=raw[k+1]/255,b=raw[k+2]/255;
   const city=globe&&r>b*1.12&&re<22800;
   const start=(1-e)*(5.32+.00236*distance+cloudDepth)+e*(4.74+.00341*distance)
     +(globe?.049*(j2-.5)+.036*layer+(city?.14:0):.108*z);
   const span=globe?1.006+.00053*distance+.066*z+.026*(j2-.5)-(b-r)*.14:
              1.024+.00054*distance+.157*z+.18*(j2-.5);
   const spin=globe?.934+.19*z+.097*(b-r)+.029*j2:1.03+.204*z+.28*(j2-.5)+.12*sin(y*.026);
   let power=1/sample;
   if(city)power*=1.33; if(!globe)power*=.79;
   const args=[x,y,r*power,g*power,b*power,start,span,spin,globe?1:0,z,j2];
   points.push(...args);
   if(globe?(city?lum>20:lum>27&&rand()<.13):(lum>63&&rand()<.61||lum>19&&rand()<.038)){
     streaks.push(...args);
   }
 }
 // Dim motes can flare independently of their parent clouds. No rectangular emission boundary.
 for(let i=0;i<2090;i++){
    const a=rand()*2*PI,r=56+rand()**.8*1050;
    const x=958+cos(a)*r,y=548+sin(a)*r,z=rand()*2-1;
    const born=5.262+.00235*r+.295*z;
    const time=.99+.00054*r+.32*(rand()-.5);
    const v=.146+.71*rand()**2+(rand()<.075?1.34:0),h=rand()>.72;
    const args=[x,y,h?v:v*.64,h?v*.76:v*.84,h?v*.51:v,born,time,1.15+.41*z,3,z,rand()];
    points.push(...args);streaks.push(...args)
 }
 return cloud(points,streaks)
}
function particleText(name){
 if(cache.has(name))return cache.get(name);
 const off=document.createElement('canvas');off.width=W;off.height=H;const aux=off.getContext('2d');
 title(0,name,aux);seed=94763;
 const raw=aux.getImageData(1024,840,1088,256).data,pts=[],tr=[];
 for(let j=0;j<256;j++)for(let i=0;i<1088;i++){
  const k=(1088*j+i)*4,A=raw[k+3]/255;
  if(A<.009)continue;
  const x=(i+1024.5)/S,y=(j+840.5)/S-PAD,d=Math.hypot(x-958,y-548);
  const z=2*rand()-1,f=rand();
  const start=6.016+.00214*max(d-88,0)+.097*f+.03*sin(y*.16+x*.053);
  const span=.874+.00067*d+.081*z;
  const args=[x,y,A*raw[k]/255,A*raw[k+1]/255,A*raw[k+2]/255,start,span,1.24+.175*z,2,z,f];
  pts.push(...args);if(rand()<.14)tr.push(...args)
 }
 const batch=cloud(pts,tr);cache.set(name,batch);return batch;
}
function render(t,[dots,arcs]){
 g.enable(g.BLEND);g.blendFunc(g.ONE,g.ONE);use(dust,t);
 g.uniform1f(g.getUniformLocation(dust,'trail'),0);
 g.bindVertexArray(dots.vao);g.drawArrays(g.POINTS,0,dots.n);
 g.uniform1f(g.getUniformLocation(dust,'trail'),1);
 g.bindVertexArray(arcs.vao);g.drawArraysInstanced(g.LINE_STRIP,0,12,arcs.n);
}


function texture(n){
 const v=g.createTexture();g.activeTexture(g.TEXTURE0+n);g.bindTexture(g.TEXTURE_2D,v);
 for(let [p,k] of [[g.TEXTURE_MAG_FILTER,g.LINEAR],[g.TEXTURE_MIN_FILTER,g.LINEAR],[g.TEXTURE_WRAP_S,n?g.REPEAT:g.CLAMP_TO_EDGE],[g.TEXTURE_WRAP_T,n?g.REPEAT:g.CLAMP_TO_EDGE]])g.texParameteri(g.TEXTURE_2D,p,k);
 return v
}
const skyTexture=texture(0),grainTexture=texture(1),grain=new Uint8Array(256*256);
for(let i=0;i<grain.length;i++)grain[i]=Math.floor(256*rand());
g.texImage2D(g.TEXTURE_2D,0,g.R8,256,256,0,g.RED,g.UNSIGNED_BYTE,grain);
g.useProgram(lens);g.uniform1i(g.getUniformLocation(lens,'sky'),0);g.uniform1i(g.getUniformLocation(lens,'grain'),1);
g.activeTexture(g.TEXTURE0);
function use(p,t){
 g.useProgram(p);
 const radius=119.;
 g.uniform1f(g.getUniformLocation(p,'radius'),radius);
 g.uniform1f(g.getUniformLocation(p,'tm'),t);
 g.uniform2fv(g.getUniformLocation(p,'center'),focus(t));
}
// Optical diffusion of live particles at three different angular scales.
const diffusion=shader(`
void main(){
 vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
 gl_Position=vec4(p,0.,1.);
}`,math+`
uniform sampler2D scene;
uniform float caption;
out vec4 frag;
void main(){
 vec2 p=gl_FragCoord.xy/vec2(2560.,1600.);
 vec2 xy=vec2(gl_FragCoord.x*.75,1140.-gl_FragCoord.y*.75);
 vec3 c=textureLod(scene,p,0.).rgb;
 vec3 f=textureLod(scene,p,1.36).rgb;
 vec3 m=textureLod(scene,p,2.87).rgb;
 vec3 s=textureLod(scene,p,4.73).rgb;
 float r=length(xy-center);
 float d=length(xy-vec2(435.8,795.6));
 float depart=mix(5.32+.00236*r+.113*sin(xy.x*.013+xy.y*.004)+.072*sin(xy.y*.017-xy.x*.009),
                   4.74+.00341*r,1.-smoothstep(163.,201.,d));
 if(caption>.5)depart=6.05+.00214*max(r-88.,0.);
 float area=smoothstep(-.04,.25,tm-depart);
 float edge=smoothstep(116.,300.,r);
 float k=area*mix(.12,.75,edge);
 if(caption>.5)k=area*.62;
 vec3 diff=mix(c,f,k*.82);
 diff+=(m*.297+s*.34)*area*(.23+.77*edge);
 diff+=m*max(0.,c.b-.53)*.075;
 vec3 roll=1.-.19*exp(-max(vec3(0.),diff-.81)/.19);
 frag=vec4(mix(mix(diff,roll,step(vec3(.81),diff)),c,smoothstep(9.43,10.58,tm)),1.);
}`);
const optic=texture(2);
g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);
g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);
g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
g.texStorage2D(g.TEXTURE_2D,11,g.RGBA8,W,H);
g.useProgram(diffusion);g.uniform1i(g.getUniformLocation(diffusion,'scene'),2);
g.activeTexture(g.TEXTURE0);
const buffer=g.createFramebuffer();
g.bindFramebuffer(g.FRAMEBUFFER,buffer);
g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,optic,0);
if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error("incomplete scene");
g.bindFramebuffer(g.FRAMEBUFFER,null);
function diffuse(t,caption){
 g.disable(g.BLEND);
 g.activeTexture(g.TEXTURE2);
 g.bindFramebuffer(g.FRAMEBUFFER,null);
 g.generateMipmap(g.TEXTURE_2D);g.activeTexture(g.TEXTURE0);
 use(diffusion,t);g.uniform1f(g.getUniformLocation(diffusion,'caption'),caption);
 g.bindVertexArray(quad);g.drawArrays(g.TRIANGLES,0,3);const err=g.getError();if(err)throw Error("Optic pass "+err);
}


// Residual light from the lensed disk. Positions are integrated in its tilted
// coordinate system. All grains have individual release, drift and extinction.
const cinders=shader(math+`
layout(location=0) in vec4 orbit;
layout(location=1) in vec4 life;
out vec3 flux;
void main(){
 float b=orbit.x;
 float a=orbit.y;
 float r=orbit.z;
 float k=orbit.w;
 float age=tm-life.x;
 float u=age/life.y;
 if(u<=0.||u>=1.){
    gl_Position=vec4(2.,2.,0.,1.);gl_PointSize=1.;flux=vec3(0.);return;
 }
 float z=life.z;
 float omega=(.86+.43*k)*pow(119./max(r,95.),1.38);
 float theta=a+omega*age*(1.-.29*u);
 float spill=(.56+z)*u*u;
 float dist=r+spill*(28.+123.*k)+z*8.*u;
 vec2 local=vec2(cos(theta),sin(theta))*dist;
 float obscured=1.;
 float boost=1.;
 if(b<.46){
   // Near side of the disk with a small amount of light on its far side.
   local.y=local.y*.151+34./(1.+.54*local.x*local.x/14161.)+u*z*67.;
   obscured=mix(1.,smoothstep(114.,138.,length(local)),1.-smoothstep(-.16,.04,sin(theta)));
   boost=1.-.43*cos(theta);
 }else{
   float spread=.28+1.38*abs(z);
   local+=vec2(sin(theta*2.1),cos(theta*3.21))*u*u*17.*spread;
   float drift=u*u*57.*z;
   local+=normalize(local)*drift;
   boost=(.72-.29*cos(theta))*(.36+.64*(.5+.5*cos(2.*a-1.9*life.x)));
 }
 vec2 p=rot(local,-.207);
 float show=smoothstep(.0,.22,u)*(1.-smoothstep(.32,1.,u));
 float brightness=show*obscured*life.w*boost*(1.-smoothstep(10.10,10.97,tm));
 float blend=smoothstep(-131.,137.,p.x+.34*p.y);
 vec3 color=mix(vec3(1.,.58,.295),vec3(.44,.689,1.),blend);
 color=mix(color,vec3(.98,.96,.921),smoothstep(9.42,10.71,tm)*.77);
 gl_Position=vec4((center+p+extra)*vec2(2.,-2.)/resolution+vec2(-1.,1.),0.,1.);
 gl_PointSize=(1.+.61*k)*1.3333;
 flux=color*brightness;
}
`,`in vec3 flux;out vec4 frag;
void main(){float f=1.-smoothstep(.23,.65,length(gl_PointCoord-.5));frag=vec4(flux*f,1.);}`);
const ash=g.createVertexArray();g.bindVertexArray(ash);
const count=36500;let rng=873894;
const dice=()=>{rng=rng*16807%2147483647;return rng/2147483647};
const motes=new Float32Array(count*8);
for(let i=0;i<count;i++){
 const b=dice(),a=2*Math.PI*dice(),k=dice(),z=dice()+dice()-1;
 const radius=b<.46?142+423*dice()**2:b<.77?119+52*dice()**1.7:119+z*4;
 const birth=8.95+(.81*dice()**1.66+.105*Math.sin(2*a))-(b<.46?.13:0);
 const lifetime=.53+.72*dice()+.19*(b>.60);
 const intensity=(.054+.37*dice()**4)*(b<.46?1.2:.87)*(b>.77?.79:1.);
 motes.set([b,a,radius,k,birth,lifetime,z,intensity],8*i)
}
g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,motes,g.STATIC_DRAW);
for(let i=0;i<2;i++){g.enableVertexAttribArray(i);g.vertexAttribPointer(i,4,g.FLOAT,false,32,i*16)}
g.bindVertexArray(quad);
function scatter(t){
 use(cinders,t);g.enable(g.BLEND);g.blendFunc(g.ONE,g.ONE);g.bindVertexArray(ash);g.drawArrays(g.POINTS,0,count)
}
let loaded=false;
function logoMap(){
 const emblem=texture(3);
 const padded=document.createElement('canvas');padded.width=padded.height=512;
 const e=padded.getContext('2d');e.drawImage(mark,128,128,256,256);
 g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);
 g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);
 g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
 g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,padded);
 g.generateMipmap(g.TEXTURE_2D);g.useProgram(lens);g.uniform1i(g.getUniformLocation(lens,'insignia'),3);
 g.activeTexture(g.TEXTURE0);loaded=true;
}

let stars;
return {
 background(t,source){
  if(!loaded)logoMap();
  if(!stars){
   drawDawn(5.48,.5*smooth(5.48,0,5.8)+.5*(5.48/5.8));
   g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,source);
   stars=gatherSky()
  }
  g.bindFramebuffer(g.FRAMEBUFFER,t<10.58?buffer:null);g.bindVertexArray(quad);g.disable(g.BLEND);use(lens,t);
  g.drawArrays(g.TRIANGLES,0,3);
  if(t<9.84)render(t,stars);if(t>8.8&&t<10.97)scatter(t);if(t<10.58)diffuse(t,0);
  return out
 },
 letters(t,name){
  g.bindFramebuffer(g.FRAMEBUFFER,buffer);g.clearColor(0,0,0,1);g.clear(g.COLOR_BUFFER_BIT);
  render(t,particleText(name));diffuse(t,1);return out
 }
}
})();
const baseCanvas=document.createElement('canvas');baseCanvas.width=W;baseCanvas.height=H;
const bc=baseCanvas.getContext('2d',{alpha:false});
let lastTime=-1;
function composeBase(t){
 if(t===lastTime)return;
 lastTime=t;
 const p=.5*smooth(t,0,5.8)+.5*min(1,t/5.8);
 ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
 if(t<5.48)drawDawn(t,p);
 if(t<5.5)station(t,p);
 if(t>=5.48){
  const result=horizonGL.background(t,film);
  ctx.drawImage(result,0,0)
 }
 bc.drawImage(film,0,0)
}
function draw(t,name='',out=false){
 composeBase(t);ctx.drawImage(baseCanvas,0,0);
 if(t<6.00){
  title(t,name);
  if(t<5.50)ctx.drawImage(layer,0,0)
 }else if(t<8.49){
  const letters=horizonGL.letters(t,name);
  ctx.save();ctx.globalCompositeOperation='lighter';ctx.drawImage(letters,0,0);ctx.restore()
 }
 if(t<.39){ctx.fillStyle='rgba(0,0,0,'+(1-smooth(t,0,.39))+')';ctx.fillRect(0,0,W,H)}
}
const ready=Promise.all([background.decode(),craft.decode(),mark.decode(),document.fonts.ready]).then(prepare);
