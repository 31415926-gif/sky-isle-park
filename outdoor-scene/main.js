/* ============================================================
   天空岛公园 · 蓝调时刻  —  Three.js 高保真户外交互场景
   复用 sky-isle-park 资产：PBR 贴图 / three.module.js
   ============================================================ */
import * as THREE from './vendor/three.module.js';

/* ---------------- 基础工具：随机 & 噪声 ---------------- */
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
const RNG = mulberry32(20261227);
function rand(a=1,b){ return b===undefined ? RNG()*a : a+RNG()*(b-a); }

const Noise = (()=>{ // 经典 3D value-noise + fbm
  const p = new Uint8Array(512); const perm=[];
  for(let i=0;i<256;i++) perm[i]=i;
  for(let i=255;i>0;i--){ const j=(RNG()*(i+1))|0; [perm[i],perm[j]]=[perm[j],perm[i]]; }
  for(let i=0;i<512;i++) p[i]=perm[i&255];
  const fade=t=>t*t*t*(t*(t*6-15)+10);
  const lerp=(a,b,t)=>a+(b-a)*t;
  function grad(h,x,y,z){ const u=h<8?x:y, v=h<4?y:(h===12||h===14?x:z);
    return ((h&1)?-u:u)+((h&2)?-v:v); }
  function noise3(x,y,z){
    const X=Math.floor(x)&255,Y=Math.floor(y)&255,Z=Math.floor(z)&255;
    x-=Math.floor(x);y-=Math.floor(y);z-=Math.floor(z);
    const u=fade(x),v=fade(y),w=fade(z);
    const A=p[X]+Y,AA=p[A]+Z,AB=p[A+1]+Z,BA=p[X+1]+Y,BB=p[BA]+Z;
    return lerp(lerp(lerp(grad(p[AA]&15,x,y,z),grad(p[BA]&15,x-1,y,z),u),
                     lerp(grad(p[AB]&15,x,y-1,z),grad(p[BB]&15,x-1,y-1,z),u),v),
                lerp(lerp(grad(p[AA+1]&15,x,y,z-1),grad(p[BA+1]&15,x-1,y,z-1),u),
                     lerp(grad(p[AB+1]&15,x,y-1,z-1),grad(p[BB+1]&15,x-1,y-1,z-1),u),v),w);
  }
  function fbm(x,y,z,oct=5,lac=2.02,gain=0.5){
    let a=0.5,f=1,s=0,n=0;
    for(let i=0;i<oct;i++){ s+=a*noise3(x*f,y*f,z*f); n+=a; a*=gain; f*=lac; }
    return s/n;
  }
  return {noise3,fbm};
})();

/* ---------------- 加载进度 ---------------- */
const lbar=document.getElementById('lbar'), lmsg=document.getElementById('lmsg');
let loadTick=0, loadTotal=8;
function progress(msg){ loadTick++; lbar.style.width=Math.min(100,loadTick/loadTotal*100)+'%'; if(msg) lmsg.textContent=msg; }

/* ---------------- 渲染器 ---------------- */
const renderer = new THREE.WebGLRenderer({antialias:true, powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.setSize(innerWidth,innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x8fa8c8, 0.0011);

const camera = new THREE.PerspectiveCamera(62, innerWidth/innerHeight, 0.1, 6000);
camera.position.set(2, 2.2, 30);

progress('加载贴图…');

/* ---------------- 贴图 ---------------- */
const texLoader = new THREE.TextureLoader();
const maxAniso = renderer.capabilities.getMaxAnisotropy();
function loadTex(name, srgb=false, rep=1){
  const t = texLoader.load('./textures/'+name);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.repeat.set(rep,rep);
  t.anisotropy = maxAniso;
  if(srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const TEX = {};
function loadPBRSet(base, rep){
  TEX[base+'_diff'] = loadTex(base+'_diff.jpg', true, rep);
  TEX[base+'_nor']  = loadTex(base+'_nor_gl.jpg', false, rep);
  TEX[base+'_rough']= loadTex(base+'_rough.jpg', false, rep);
}
loadPBRSet('rock_face_03', 3);
loadPBRSet('aerial_grass_rock', 3);
loadPBRSet('grass_ground', 6);
loadPBRSet('forest_ground_04', 4);
loadPBRSet('worn_planks', 2);
loadPBRSet('oak_veneer_01', 1);
progress('贴图就绪，构建天空…');

/* ---------------- 天空穹顶（蓝调时刻 shader） ---------------- */
const SUN_DIR = new THREE.Vector3(0.75, 0.16, -0.45).normalize(); // 右侧日落
const skyUniforms = {
  uSun:{value:SUN_DIR}, uTime:{value:0},
  uTop:{value:new THREE.Color(0x16264a)},       // 深蓝 zenith
  uMid:{value:new THREE.Color(0x3a5a8c)},       // 中层蓝
  uHorizonCool:{value:new THREE.Color(0x93a9c9)},
  uHorizonWarm:{value:new THREE.Color(0xf2a45c)},// 日落橙
  uSunColor:{value:new THREE.Color(0xffd9a0)},
};
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite:false, fog:false,
  uniforms: skyUniforms,
  vertexShader:`varying vec3 vDir; void main(){ vDir=normalize(position);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader:`
    varying vec3 vDir; uniform vec3 uSun; uniform float uTime;
    uniform vec3 uTop,uMid,uHorizonCool,uHorizonWarm,uSunColor;
    // hash noise
    float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
    float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
    float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<7;i++){ s+=a*vn(p); p*=2.13; a*=.5; } return s; }
    void main(){
      vec3 d=normalize(vDir);
      float h=clamp(d.y,-0.15,1.0);
      // 基础渐变：按太阳方位混合冷暖
      float sunAmt = clamp(dot(normalize(vec3(d.x,0.,d.z)), normalize(vec3(uSun.x,0.,uSun.z))),0.,1.);
      vec3 hor = mix(uHorizonCool, uHorizonWarm, pow(sunAmt,2.2));
      vec3 col = mix(hor, uMid, smoothstep(0.0,0.22,h));
      col = mix(col, uTop, smoothstep(0.18,0.75,h));
      // 太阳辉光
      float s = clamp(dot(d,normalize(uSun)),0.,1.);
      col += uSunColor * (pow(s,350.)*3.0 + pow(s,24.)*0.55 + pow(s,6.)*0.18);
      // 程序化云：三层不同尺度/速度叠加，含纤维状细节
      if(d.y>0.012){
        vec2 uv = d.xz/(d.y+0.10);
        float t = uTime*0.004;
        float c1 = fbm(uv*0.7 + vec2(t,0.));
        float c2 = fbm(uv*1.9 - vec2(t*1.7,t*0.5) + 7.3);
        float c3 = fbm(uv*4.3 + vec2(t*0.6,-t*0.9) + 23.1);
        float band = smoothstep(0.50,0.80, c1*0.62+c2*0.38);
        float wisps = smoothstep(0.52,0.85, c3)*band;   // 云内纤维丝
        float cloud = clamp(band + wisps*0.55, 0., 1.);
        cloud *= smoothstep(0.015,0.14,d.y);           // 地平线附近淡出
        vec3 cloudLit = mix(vec3(0.58,0.64,0.78), vec3(1.06,0.80,0.58), pow(sunAmt,1.6));
        cloudLit += uSunColor*pow(s,10.)*0.9;
        float shade = smoothstep(0.45,0.95,c1);
        cloudLit *= 0.82+0.34*shade;
        col = mix(col, cloudLit, cloud*0.88);
      }
      // 星点（深蓝顶部）
      float star = step(0.9985, h21(floor(d.xz*400.+d.y*100.)))*smoothstep(0.45,0.8,d.y)*0.6;
      col += vec3(star);
      gl_FragColor=vec4(col,1.0);
    }`
});
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(2800, 48, 32), skyMat);
scene.add(skyDome);

/* 环境光照：用同一天空烘焙 PMREM */
{
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100,32,24), skyMat.clone()));
  const rt = pmrem.fromScene(envScene, 0.04);
  scene.environment = rt.texture;
  pmrem.dispose();
}

/* ---------------- 光照 ---------------- */
const sunLight = new THREE.DirectionalLight(0xffb877, 2.6); // 暖橙低角度
sunLight.position.copy(SUN_DIR).multiplyScalar(400);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048,2048);
sunLight.shadow.camera.near=50; sunLight.shadow.camera.far=900;
const sc=180;
sunLight.shadow.camera.left=-sc; sunLight.shadow.camera.right=sc;
sunLight.shadow.camera.top=sc; sunLight.shadow.camera.bottom=-sc;
sunLight.shadow.bias=-0.0006;
scene.add(sunLight, sunLight.target);

const moonFill = new THREE.DirectionalLight(0x6f8fc8, 0.7); // 冷蓝补光
moonFill.position.set(-200, 260, 180);
scene.add(moonFill);

const hemi = new THREE.HemisphereLight(0x7fa0cf, 0x46503c, 0.62);
scene.add(hemi);

/* ---------------- 材质库 ---------------- */
function rockMat(set='rock_face_03', rep=3){
  return new THREE.MeshStandardMaterial({
    map: loadTex(set+'_diff.jpg',true,rep),
    normalMap: loadTex(set+'_nor_gl.jpg',false,rep),
    roughnessMap: loadTex(set+'_rough.jpg',false,rep),
    normalScale:new THREE.Vector2(1.6,1.6),
    roughness:1.0, metalness:0.0, envMapIntensity:0.55,
  });
}
const MAT_ROCK   = rockMat('rock_face_03',4);
const MAT_ROCK_G = rockMat('aerial_grass_rock',4); // 带草的岩壁
const MAT_GRASS  = new THREE.MeshStandardMaterial({
  color:0xdce8c6, map:TEX.grass_ground_diff, normalMap:TEX.grass_ground_nor,
  normalScale:new THREE.Vector2(0.8,0.8), roughness:1, envMapIntensity:0.5,
  emissive:0x2f4a1e, emissiveIntensity:0.52, side:THREE.DoubleSide });
const MAT_FOREST = new THREE.MeshStandardMaterial({
  map:TEX.forest_ground_04_diff, normalMap:TEX.forest_ground_04_nor, roughnessMap:TEX.forest_ground_04_rough,
  roughness:1, envMapIntensity:0.35 });
const MAT_WOOD = new THREE.MeshStandardMaterial({
  map:TEX.worn_planks_diff, normalMap:TEX.worn_planks_nor, roughnessMap:TEX.worn_planks_rough,
  normalScale:new THREE.Vector2(0.9,0.9), roughness:0.9, envMapIntensity:0.4 });
const MAT_OAK = new THREE.MeshStandardMaterial({
  map:TEX.oak_veneer_01_diff, normalMap:TEX.oak_veneer_01_nor, roughnessMap:TEX.oak_veneer_01_rough,
  roughness:0.85 });
const MAT_STEEL = new THREE.MeshStandardMaterial({ color:0xaab4be, roughness:0.52, metalness:0.75, envMapIntensity:0.8 });
const MAT_GLASS = new THREE.MeshPhysicalMaterial({
  color:0xcfe6f2, roughness:0.22, metalness:0, transmission:1.0, thickness:0.25,
  ior:1.45, transparent:true, opacity:0.38, envMapIntensity:0.35,
  specularIntensity:0.4, side:THREE.DoubleSide, depthWrite:false });
const MAT_BARK = new THREE.MeshStandardMaterial({ color:0x4a3826, roughness:0.95, normalMap:TEX.oak_veneer_01_nor, normalScale:new THREE.Vector2(1.5,1.5) });
const MAT_LEAF = new THREE.MeshStandardMaterial({ color:0x2d4a1e, roughness:0.9, envMapIntensity:0.3 });
const MAT_LEAF2= new THREE.MeshStandardMaterial({ color:0x3a5c26, roughness:0.9, envMapIntensity:0.3 });

/* ============================================================
   地形生成
   ============================================================ */
progress('雕刻巨型浮岛…');

/* 高度场查询表：用于角色碰撞 */
const heightFields = []; // {cx,cz,r,fn}
function addHeightField(cx,cz,r,fn){ heightFields.push({cx,cz,r,fn}); }
export {}; // no-op
function groundHeight(x,z){
  let h = -9999;
  for(const f of heightFields){
    const dx=x-f.cx, dz=z-f.cz;
    if(dx*dx+dz*dz < f.r*f.r){ const v=f.fn(x,z); if(v>h) h=v; }
  }
  return h;
}

/* 浮岛岩柱：顶部平坦可走、下部钟乳石状收束 */
function makeIslandColumn({topR, depth, seed, topY=0, rockMat=MAT_ROCK_G, grassR=0.85, segR=96, segH=40, posArg=null}){
  const grp = new THREE.Group();
  if(posArg) grp.position.set(posArg[0],posArg[1],posArg[2]);
  const rnd = mulberry32(seed);
  const nOff = rnd()*100;
  // --- 岩柱侧面+底：lathe 轮廓 + 噪声置换（顶唇悬挑 → 内凹腰身 → 不规则收束 → 钟乳尖端） ---
  const pts=[];
  const steps=30;
  // 小岛形态收敛：undercut/lumps/taper 随尺寸减弱，岩柱过渡更自然（避免倒锥/飞碟感）
  const sizeK = THREE.MathUtils.clamp(topR/16, 0.38, 1);
  const taperAmp = topR<9 ? 0.80 : 0.955;
  const taperExp = topR<9 ? 2.3 : 1.7;
  for(let i=0;i<=steps;i++){
    const t=i/steps; // 0顶 1底
    const y = topY - t*depth;
    // 顶唇外挑（悬挑感，收窄避免黑边飞碟唇）
    const lip = 1 + 0.07*Math.exp(-Math.pow(t/0.055,2));
    // 腰身内凹：唇下 0.05→0.22 收进，0.30→0.45 又放开 → 形成悬挑阴影带
    const undercut = 1 - 0.30*sizeK*THREE.MathUtils.smoothstep(t,0.05,0.22)*(1-THREE.MathUtils.smoothstep(t,0.30,0.46));
    // 中下部不规则收束 + 块状起伏
    const taper = 1 - taperAmp*Math.pow(Math.max(t-0.16,0)/0.84, taperExp);
    const lumps = 1 + 0.09*sizeK*Math.sin(t*12.7+nOff*6.28)*THREE.MathUtils.smoothstep(t,0.18,0.45)
                    + 0.05*sizeK*Math.sin(t*29+nOff*3.1)*THREE.MathUtils.smoothstep(t,0.4,0.7);
    let r = topR*lip*undercut*taper*lumps;
    // 底部钟乳尖端
    if(t>0.955) r *= Math.max(0.05, 1-(t-0.955)/0.045*0.92);
    pts.push(new THREE.Vector2(Math.max(r,0.02), y-topY));
  }
  const geo = new THREE.LatheGeometry(pts, segR);
  // 噪声置换（保留顶部平整）
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for(let i=0;i<pos.count;i++){
    v.fromBufferAttribute(pos,i);
    const yn = (v.y)/(depth); // 0..-1
    const flat = 1 - THREE.MathUtils.smoothstep(v.y, -6.0, -2.0); // 顶部6米内保持平整
    if(flat>0){
      const f1 = Math.max(0.03, 0.55/topR), f2 = f1*3.6; // 频率随岛尺寸自适应，小岛也有细节
      const n = Noise.fbm(v.x*f1+nOff, v.y*f1*1.5, v.z*f1+nOff, 5);
      const n2= Noise.fbm(v.x*f2, v.y*f2*1.2+nOff, v.z*f2, 3);
      const amp = (topR*(0.22 + 0.30*Math.min(1,-v.y/depth)))*flat; // 底部噪声更强，岩石感
      const s = 1 + n*0.34*flat + n2*0.10;
      const rx = v.x*s + n*amp, rz = v.z*s + Noise.fbm(v.z*f2, v.y*f1, v.x*f2,3)*amp;
      pos.setXYZ(i, rx, v.y + n2*amp*0.4*flat, rz);
    } else {
      // 顶部：轻微起伏（保持低于草皮，避免岩顶穿透草皮）
      const n = Noise.fbm(v.x*0.05+nOff, 0.7, v.z*0.05+nOff, 4);
      pos.setXYZ(i, v.x, v.y*0.3 + n*topR*0.02, v.z);
    }
  }
  geo.computeVertexNormals();
  const rock = new THREE.Mesh(geo, rockMat.clone());
  rock.material.side = THREE.DoubleSide; // 兜底：任何情况下岩壁都可见
  rock.position.y = topY; // lathe 局部坐标从 0 开始，上移对齐顶面高度
  rock.castShadow = rock.receiveShadow = true;
  grp.add(rock);

  // --- 底部石钟乳：下垂锥形岩（大岛） ---
  if(depth>100){
    const nSt = depth>160 ? 6 : 4;
    for(let i=0;i<nSt;i++){
      const a=rnd()*Math.PI*2;
      const tt=0.5+rnd()*0.38; // 沿柱身位置
      const taperR = topR*Math.max(0.08, 0.72*(1-Math.pow(Math.max(tt-0.16,0)/0.84,1.7)));
      const rr = taperR*(0.25+rnd()*0.5);
      const stR = topR*(0.05+rnd()*0.06);
      const stL = depth*(0.10+rnd()*0.16);
      const cone = new THREE.ConeGeometry(stR, stL, 6);
      cone.rotateX(Math.PI); // 尖端朝下
      cone.translate(Math.cos(a)*rr, topY - tt*depth - stL*0.30, Math.sin(a)*rr);
      const sm = new THREE.Mesh(cone, rock.material);
      sm.castShadow = true;
      grp.add(sm);
    }
  }

  // --- 顶部草皮（独立圆盘，半径盖过岩柱顶唇形成草唇，消除黑边飞碟感） ---
  const capR = topR*1.12;
  const capGeo = new THREE.CircleGeometry(capR, 64);
  capGeo.rotateX(-Math.PI/2);
  const cp = capGeo.attributes.position;
  const droopK = Math.min(1.1, 0.08*topR+0.15); // 边缘下垂深度随岛尺寸收敛
  for(let i=0;i<cp.count;i++){
    const x=cp.getX(i), z=cp.getZ(i);
    const rr=Math.sqrt(x*x+z*z)/capR;
    const n = Noise.fbm(x*0.05+nOff, 3.3, z*0.05+nOff, 4);
    // 草皮略高于岩顶噪声，边缘轻微下垂成草唇
    cp.setY(i, n*topR*0.05 + 0.55 - Math.pow(Math.max(rr-0.85,0)/0.15,2)*droopK);
  }
  capGeo.computeVertexNormals();
  const cap = new THREE.Mesh(capGeo, MAT_GRASS);
  cap.position.y = topY+0.02;
  cap.receiveShadow = true;
  grp.add(cap);

  // 高度场（与草皮表面一致）
  const hf = (x,z)=>{
    const n = Noise.fbm(x*0.05+nOff, 3.3, z*0.05+nOff, 4);
    return topY + n*topR*0.05 + 0.72;
  };
  addHeightField(grp.position.x, grp.position.z, topR, (x,z)=>{
    const lx=x-grp.position.x, lz=z-grp.position.z;
    const rr=Math.sqrt(lx*lx+lz*lz);
    if(rr>topR*0.97) return -9999;
    return hf(x,z);
  });
  grp.userData.topY = topY; grp.userData.topR = topR;
  return grp;
}

/* ---- 布局（参照 concept.png） ----
   玩家岛 A(0,0,0) r=26 | 瀑布双柱 P1(-30,, -95) r=17 / P2(18,,-100) r=15
   桥连双柱 | 玻璃观景台悬挑于 A 岛前缘 | 浮岛散布 | 远山环带 */

const world = new THREE.Group(); scene.add(world);

const islandA = makeIslandColumn({topR:26, depth:150, seed:11, topY:0, rockMat:MAT_ROCK_G});
world.add(islandA);

const P1 = makeIslandColumn({topR:17, depth:190, seed:22, topY:26, rockMat:MAT_ROCK, posArg:[-32,0,-105]});
world.add(P1);
const P2 = makeIslandColumn({topR:14, depth:170, seed:33, topY:22, rockMat:MAT_ROCK, posArg:[16,0,-112]});
world.add(P2);

progress('云海翻涌…');

/* ---------------- 云海（体积云絮 shader：软边密度 + 伪梯度光照，无镜面反射） ---------------- */
const CLOUD_Y = -70;
const cloudUniformsList = [];
function cloudLayer(y, opacity, speed, tint, offX){
  const u = {
    uTime:{value:0}, uSpeed:{value:speed}, uOpacity:{value:opacity},
    uTint:{value:new THREE.Color(tint)},
    uSunXZ:{value:new THREE.Vector2(SUN_DIR.x, SUN_DIR.z).normalize()},
  };
  cloudUniformsList.push(u);
  const m = new THREE.ShaderMaterial({
    transparent:(opacity<0.99), depthWrite:true, fog:false, side:THREE.DoubleSide,
    uniforms:u,
    vertexShader:`varying vec2 vUv; varying vec3 vWp;
      void main(){ vUv=uv; vec4 wp=modelMatrix*vec4(position,1.); vWp=wp.xyz;
      gl_Position=projectionMatrix*viewMatrix*wp; }`,
    fragmentShader:`
      varying vec2 vUv; varying vec3 vWp;
      uniform float uTime,uSpeed,uOpacity; uniform vec3 uTint; uniform vec2 uSunXZ;
      float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
      float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<6;i++){ s+=a*vn(p); p*=2.07; a*=.52; } return s; }
      // 域扭曲棉絮密度（轻量版：2 次扭曲 fbm，避免 CPU 渲染崩溃）
      float puff(vec2 p){
        vec2 q = vec2(fbm(p+vec2(1.7,9.2)), fbm(p+vec2(8.3,2.8)));
        return fbm(p+3.0*q)*0.72 + fbm(p*2.6+5.2)*0.28;
      }
      void main(){
        vec2 p = vWp.xz*vec2(0.019, 0.014) + vec2(uTime*uSpeed, uTime*uSpeed*0.25); // 横向拉伸减弱，云絮更接近等向
        float d0 = puff(p);
        float det = fbm(p*vec2(6.5,4.5)-3.1);   // 表面细节（横向拉长减弱）
        // 明显团块：主阈值形成云团/条带骨架
        float d = smoothstep(0.40, 0.54, d0 + det*0.10);
        // 破碎云絮：高频絮状噪声侵蚀团块边缘
        float wisp = fbm(p*9.0 + vec2(uTime*uSpeed*1.4, 0.));
        d = clamp(d + (wisp-0.5)*0.38*d, 0.0, 1.0);
        // 云核致密区
        d = mix(d, 1.0, smoothstep(0.58,0.82,d0)*0.8);
        // 解析导数光照：扭曲场梯度近似（省去 2 次额外 puff 采样）
        vec2 gq = vec2(fbm(p+vec2(3.7,11.2)) - 0.5, fbm(p+vec2(10.3,4.8)) - 0.5);
        float grad = clamp(dot(gq, -uSunXZ)*3.2 + (d0-0.55)*1.6, -1.0, 1.0);
        // 光照：团块暗部/受光面对比强，暗部面积拉大（≥40% 深蓝灰云沟切分白云团）
        float lit = 0.34 + grad*0.80 + (d0-0.5)*0.95 + det*0.20; // d0 长条纹项减弱，消除水平反光带
        vec3 shadowC = uTint*vec3(0.32,0.40,0.58);
        vec3 midC    = uTint*vec3(0.80,0.84,0.92);
        vec3 warmC   = uTint*vec3(0.98,0.94,0.90);
        vec3 col = mix(shadowC, midC, smoothstep(0.04,0.52,lit));
        col = mix(col, warmC, smoothstep(0.58,1.15,lit)*0.65); // 远处纯白高亮区减弱
        col += vec3(0.45,0.30,0.18)*pow(max(grad,0.0),4.0)*0.025; // 太阳侧微暖边（更弱）
        // 大尺度明暗斑驳：云团阴影投在云海表面
        float blotch = fbm(vWp.xz*0.004+vec2(7.7,3.3))*0.5+0.68;
        col *= blotch;
        // 云沟/云隙：深蓝灰谷底大面积切分白色云团（暗部主导）
        col = mix(vec3(0.30,0.36,0.52)*(uTint*0.9+0.1), col, smoothstep(0.0,0.34,d));
        // 边缘淡出 + 远景融入雾色（远处纯白高亮减弱）
        float r = length(vUv-0.5)*2.0;
        float edge = smoothstep(1.0, 0.45, r);
        // 实心云海：密度过低处直接 discard（云隙=无云，不是透明窗口）
        if(d*edge < 0.30) discard;
        float haze = smoothstep(300.0, 1300.0, length(vWp.xz - cameraPosition.xz));
        col = mix(col, vec3(0.58,0.63,0.74), haze*0.62);
        gl_FragColor = vec4(col, uOpacity);
      }`
  });
  const g = new THREE.PlaneGeometry(4000,4000,1,1);
  g.rotateX(-Math.PI/2);
  const mesh = new THREE.Mesh(g, m);
  mesh.position.y = y;
  mesh.position.x = offX||0; // 各层错位，避免图案对齐产生镜面叠影
  mesh.renderOrder = 10;
  scene.add(mesh);
  return mesh;
}
cloudLayer(CLOUD_Y,       1.0,  0.006,  0xb9c3d4, 0);
cloudLayer(CLOUD_Y - 12,  1.0,  0.0045, 0xb0b9cc, 260);
cloudLayer(CLOUD_Y + 10,  0.55, 0.011,  0xc2c9d6, 540); // 中层云，增加厚度
cloudLayer(CLOUD_Y + 22,  0.30, 0.014,  0xb6bdcc, 810); // 高层薄雾，打碎地平线
cloudLayer(-150,          1.0,  0.0035, 0x9fa9ba, 130);

/* 云海上方漂浮的体积雾团（billboard 噪声片） */
{
  const mistGeo = new THREE.PlaneGeometry(1,1);
  const mistU = { uTime:{value:0} };
  const mistMat = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, fog:false,
    uniforms:mistU,
    vertexShader:`varying vec2 vUv; varying float vSeed; attribute float aSeed;
      void main(){ vUv=uv; vSeed=aSeed;
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }`,
    fragmentShader:`varying vec2 vUv; varying float vSeed; uniform float uTime;
      float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
      void main(){
        vec2 c = vUv-0.5;
        float r = length(c)*2.0;
        float n = vn(vUv*4.0+vSeed*17.0+vec2(uTime*0.02,0.));
        float a = smoothstep(1.0,0.2,r) * (0.25+0.4*n);
        gl_FragColor = vec4(vec3(0.88,0.92,0.98), a*0.11); // deck 远景白雾光斑收敛一半
      }`
  });
  const N=160;
  const inst = new THREE.InstancedMesh(mistGeo, mistMat, N);
  const seeds = new Float32Array(N);
  const dummy = new THREE.Object3D();
  for(let i=0;i<N;i++){
    const ang=rand(Math.PI*2), dist=rand(60,900);
    dummy.position.set(Math.cos(ang)*dist, CLOUD_Y+rand(-4,26), Math.sin(ang)*dist-60);
    const s=rand(60,220); dummy.scale.set(s,s*0.32,1);
    dummy.rotation.z=rand(Math.PI);
    dummy.updateMatrix(); inst.setMatrixAt(i,dummy.matrix);
    seeds[i]=RNG();
  }
  mistGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds,1));
  inst.renderOrder=11;
  scene.add(inst);
  mistU.userData={}; inst.userData.mistU=mistU;
  scene.userData.mistU = mistU;
}

progress('开凿瀑布…');

/* ---------------- 瀑布（多层水帘 shader：边缘破碎+负空间+底部水雾/飞溅） ---------------- */
const fallUniforms = { uTime:{value:0} };
function waterfall(width, height, pos, rotY){
  const grp = new THREE.Group();
  grp.position.copy(pos); grp.rotation.y = rotY;
  // 三层水帘：后层宽而暗（纵深）、中层主体、前层细而亮（速度感）
  const layers = [
    { w:width*1.5,  off:-1.1, speed:1.15, colA:new THREE.Color(0.24,0.36,0.55), colB:new THREE.Color(0.52,0.66,0.84), alpha:0.46, seed:1.7, scale:7.0 },
    { w:width,      off: 0.0, speed:1.80, colA:new THREE.Color(0.36,0.52,0.74), colB:new THREE.Color(0.74,0.84,0.95), alpha:0.72, seed:5.3, scale:9.5 },
    { w:width*0.62, off: 0.7, speed:2.60, colA:new THREE.Color(0.50,0.66,0.86), colB:new THREE.Color(0.80,0.90,0.98), alpha:0.28, seed:9.1, scale:14.0 },
  ];
  for(const L of layers){
    const geo = new THREE.PlaneGeometry(L.w, height, 20, 44);
    // 顶端微微内扣、底部外扩的弧度
    const gp=geo.attributes.position;
    for(let i=0;i<gp.count;i++){
      const y=gp.getY(i), t=(y+height/2)/height; // 0底 1顶
      gp.setZ(i, gp.getZ(i) + Math.pow(1-t,2)*2.2 - Math.pow(t,3)*0.6);
    }
    geo.computeVertexNormals();
    const u = { uTime:{value:0}, uSpeed:{value:L.speed}, uAlpha:{value:L.alpha},
      uSeed:{value:L.seed}, uScale:{value:L.scale},
      uColA:{value:L.colA}, uColB:{value:L.colB} };
    const mat = new THREE.ShaderMaterial({
      transparent:true, depthWrite:false, side:THREE.DoubleSide, fog:false,
      uniforms:u,
      vertexShader:`varying vec2 vUv; uniform float uTime;
        void main(){ vUv=uv; vec3 p=position;
          p.x += sin(p.y*0.35+uTime*2.0)*0.22*(1.0-uv.y); // 底部摆动
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
      fragmentShader:`varying vec2 vUv;
        uniform float uTime,uSpeed,uAlpha,uSeed,uScale;
        uniform vec3 uColA,uColB;
        float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
        float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p*=2.1; a*=.5; } return s; }
        void main(){
          vec2 uv=vUv;
          // 水帘主体：纵向高速流动 + 横向条纹
          float col1 = fbm(vec2(uv.x*uScale+uSeed, uv.y*2.2 + uTime*uSpeed));
          float streak = fbm(vec2(uv.x*uScale*3.0+uSeed*3.0, uv.y*1.1 + uTime*uSpeed*1.7));
          float body = smoothstep(0.30,0.62, col1*0.62+streak*0.48);
          // 左右边缘破碎：噪声侵蚀的羽化缘
          float edgeL = smoothstep(0.0, 0.10+0.12*col1, uv.x);
          float edgeR = smoothstep(1.0, 0.90-0.12*col1, uv.x);
          // 负空间：水帘内的断裂与间隙（不完全透明，只减淡）
          float holes = fbm(vec2(uv.x*4.5+uSeed*2.0, uv.y*3.2+uTime*uSpeed*0.6)+4.7);
          float holeMask = mix(0.45, 1.0, smoothstep(0.22,0.42,holes));
          // 暗蓝阴影线条：纵向流动暗带，打破整块纯白
          float shadowStreak = fbm(vec2(uv.x*uScale*1.6+uSeed*5.0+13.7, uv.y*1.4 + uTime*uSpeed*0.9));
          float shade = smoothstep(0.42, 0.72, shadowStreak);
          // 顶/底过渡
          float top = smoothstep(1.0,0.88,uv.y);
          float bot = smoothstep(0.0,0.30,uv.y);
          float a = body*edgeL*edgeR*holeMask*mix(0.6,1.0,top)*mix(0.45,1.0,bot);
          vec3 col = mix(uColA, uColB, body);
          col = mix(col, uColA*0.55, shade*0.55); // 暗蓝阴影线条
          col += vec3(0.12)*pow(streak,3.0); // 高光丝（减弱）
          gl_FragColor=vec4(col*0.72, a*uAlpha); // 本体亮度压到 ~0.72，保留蓝白水纹并避免叠成死白
        }`
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.z = L.off;
    mesh.renderOrder = 12;
    grp.add(mesh);
    waterfallMats.push({u, mesh});
  }
  // 底部水雾团：大尺寸软边 billboard（加色感弱，用普通混合的白雾）
  const foamU = { uTime:{value:0} };
  waterfallMats.push({u:foamU, mesh:null});
  const foamMat = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, fog:false, side:THREE.DoubleSide,
    uniforms:foamU,
    vertexShader:`varying vec2 vUv; void main(){ vUv=uv;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec2 vUv; uniform float uTime;
      float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
      float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p*=2.1; a*=.5; } return s; }
      void main(){
        vec2 c=vUv-0.5;
        float r=length(c)*2.0;
        float n=fbm(vUv*5.0+vec2(uTime*0.25,uTime*0.12));
        float n2=fbm(vUv*9.0-vec2(uTime*0.18,uTime*0.30)+7.3); // 双层噪声：团块感
        float a=smoothstep(1.0,0.10,r)*(0.30+0.55*n)*(0.55+0.45*n2);
        // 蓝白层次：噪声暗部偏蓝，亮部近白
        vec3 col=mix(vec3(0.62,0.72,0.88), vec3(0.94,0.96,1.0), smoothstep(0.35,0.75,n*n2+0.25));
        gl_FragColor=vec4(col, a*0.14); // 底部雾团再压低透明度，保留薄雾层次
      }`
  });
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(width*1.5, height*0.18), foamMat);
  foam.position.set(0, -height*0.46, 1.2);
  foam.renderOrder = 13;
  grp.add(foam);
  scene.add(grp);
  return grp;
}
const waterfallMats = [];
/* 双柱之间的主瀑布：从 P1/P2 之间的豁口倾泻到云海 */
waterfall(30, 108, new THREE.Vector3(-9, 26-54+4, -108), 0.12);
// 注：原第二层 13x96 水帘与主瀑布重叠 6 层叠加导致底部过曝死白，已移除；
// 需要细部水丝时用主瀑布自身的 3 层 shader 表现，不再叠加整块瀑布。
/* 玩家岛侧壁小瀑布 */
waterfall(8, 80, new THREE.Vector3(-24, -34, 8), 1.9);
/* 主瀑布底部飞溅粒子（云海上方翻腾） */

/* 瀑布水雾粒子 */
function mistParticles(center, radius, count, rise){
  const geo = new THREE.BufferGeometry();
  const posArr = new Float32Array(count*3);
  const seedArr = new Float32Array(count);
  for(let i=0;i<count;i++){
    const a=rand(Math.PI*2), r=Math.sqrt(RNG())*radius;
    posArr[i*3]=center.x+Math.cos(a)*r;
    posArr[i*3+1]=center.y+rand(-6,10);
    posArr[i*3+2]=center.z+Math.sin(a)*r;
    seedArr[i]=RNG();
  }
  geo.setAttribute('position', new THREE.BufferAttribute(posArr,3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seedArr,1));
  const mat = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, fog:false, blending:THREE.NormalBlending,
    uniforms:{ uTime:{value:0}, uRise:{value:rise} },
    vertexShader:`attribute float aSeed; uniform float uTime,uRise; varying float vA;
      void main(){
        vec3 p=position;
        float t=fract(aSeed + uTime*0.05*(0.5+aSeed));
        p.y += t*uRise;
        p.x += sin(uTime*0.4+aSeed*40.)*2.0*t;
        vA = (1.0-t)*smoothstep(0.0,0.15,t);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_PointSize = (140.0+aSeed*220.0)/-mv.z * 42.0; // 雾团尺寸缩小
        gl_Position=projectionMatrix*mv; }`,
    fragmentShader:`varying float vA;
      void main(){
        vec2 c=gl_PointCoord-0.5; float r=length(c)*2.0;
        float a=smoothstep(1.0,0.1,r)*vA*0.055; // 粒子雾透明度再减半，避免与瀑布叠加成白团
        gl_FragColor=vec4(vec3(0.9,0.94,1.0),a); }`
  });
  const pts = new THREE.Points(geo, mat);
  pts.renderOrder=13;
  scene.add(pts);
  return mat;
}
const mistMats = [
  mistParticles(new THREE.Vector3(-8, CLOUD_Y+16, -108), 15, 900, 46),
  mistParticles(new THREE.Vector3(-9, CLOUD_Y+6, -106), 11, 700, 62),  // 主瀑布底部浓雾（半径缩小）
  mistParticles(new THREE.Vector3(-24, CLOUD_Y+40, 8), 8, 300, 30),
];

progress('架设天空之桥与观景台…');

/* ---------------- 天空之桥（木栈道板 + 钢索立柱悬索结构） ---------------- */
{
  const a = new THREE.Vector3(-32+13, 27.2, -105+6);   // P1 边缘
  const b = new THREE.Vector3(16-11, 23.2, -112+5);    // P2 边缘
  const mid = a.clone().add(b).multiplyScalar(0.5); mid.y += 5.0;
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  const side = new THREE.Vector3().crossVectors(b.clone().sub(a), new THREE.Vector3(0,1,0)).normalize();
  const grp = new THREE.Group();
  function strut(p1,p2,r,mat){
    const dir=p2.clone().sub(p1); const len=dir.length();
    const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r*0.85,len,6),mat);
    m.position.copy(p1).add(p2).multiplyScalar(0.5);
    m.lookAt(p2); m.rotateX(Math.PI/2);
    m.castShadow=true; grp.add(m); return m;
  }
  // --- 木栈道板（40 段，有厚度，沿曲线铺设） ---
  for(let i=0;i<40;i++){
    const p=curve.getPoint(i/40), p2=curve.getPoint((i+1)/40);
    const seg=p.clone().add(p2).multiplyScalar(0.5);
    const len=p.distanceTo(p2)*1.18;
    const plank=new THREE.Mesh(new THREE.BoxGeometry(len,0.14,3.6), MAT_WOOD);
    plank.position.copy(seg);
    plank.lookAt(p2); plank.rotateY(Math.PI/2);
    plank.castShadow=true; plank.receiveShadow=true;
    grp.add(plank);
  }
  // --- 底部钢纵梁 ×2 ---
  for(const s of [-1.7, 1.7]){
    const c2 = new THREE.QuadraticBezierCurve3(
      a.clone().add(side.clone().multiplyScalar(s)),
      mid.clone().add(side.clone().multiplyScalar(s)),
      b.clone().add(side.clone().multiplyScalar(s)));
    const beam=new THREE.Mesh(new THREE.TubeGeometry(c2,40,0.14,6), MAT_STEEL);
    beam.castShadow=true; grp.add(beam);
  }
  // --- 两端立柱（A 形钢架） ---
  for(const [end, top] of [[a, a.clone().setY(a.y+5.4)], [b, b.clone().setY(b.y+5.4)]]){
    for(const s of [-2.0, 2.0]){
      const foot = end.clone().add(side.clone().multiplyScalar(s)).setY(end.y-1.2);
      const head = top.clone().add(side.clone().multiplyScalar(s*0.22));
      strut(foot, head, 0.16, MAT_STEEL);
    }
    // 顶部横梁
    strut(top.clone().add(side.clone().multiplyScalar(-0.55)), top.clone().add(side.clone().multiplyScalar(0.55)), 0.12, MAT_STEEL);
  }
  // --- 主悬索 ×2（立柱顶之间，拱高大于桥面） ---
  const cableMid = mid.clone(); cableMid.y += 4.2;
  for(const s of [-1.9, 1.9]){
    const c3 = new THREE.QuadraticBezierCurve3(
      a.clone().add(side.clone().multiplyScalar(s)).setY(a.y+5.2),
      cableMid.clone().add(side.clone().multiplyScalar(s)),
      b.clone().add(side.clone().multiplyScalar(s)).setY(b.y+5.2));
    const cable=new THREE.Mesh(new THREE.TubeGeometry(c3,40,0.07,6), MAT_STEEL);
    cable.castShadow=true; grp.add(cable);
    // 吊索：桥面边缘 → 主索
    for(let i=3;i<39;i+=3){
      const pd=curve.getPoint(i/40);
      const pc=c3.getPoint(i/40);
      const from=pd.clone().add(side.clone().multiplyScalar(s*0.9));
      const to=pc.clone().add(side.clone().multiplyScalar(s*0.9));
      strut(from,to,0.03,MAT_STEEL);
    }
  }
  // --- 木栏杆：立柱 + 双层钢索 ---
  for(let i=0;i<=20;i++){
    const t=i/20, p=curve.getPoint(t);
    for(const s of [-1.72, 1.72]){
      const post=new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.06,1.05,6), MAT_WOOD);
      post.position.copy(p).add(side.clone().multiplyScalar(s)).y+=0.55;
      post.castShadow=true; grp.add(post);
    }
  }
  for(const s of [-1.72, 1.72]){
    for(const hy of [0.62, 1.02]){
      const c4 = new THREE.QuadraticBezierCurve3(
        a.clone().add(side.clone().multiplyScalar(s)).setY(a.y+hy),
        mid.clone().add(side.clone().multiplyScalar(s)).setY(mid.y+hy),
        b.clone().add(side.clone().multiplyScalar(s)).setY(b.y+hy));
      const rail=new THREE.Mesh(new THREE.TubeGeometry(c4,40,0.035,5), MAT_STEEL);
      grp.add(rail);
    }
  }
  grp.traverse(o=>{ if(o.isMesh){o.castShadow=true;o.receiveShadow=true;} });
  scene.add(grp);
}

/* ---------------- 玩家岛：玻璃观景台 + 木石栈道 ---------------- */
/* 观景台：悬挑于岛前缘 (0,0,26) 方向的圆形平台 */
{
  const deckC = new THREE.Vector3(0, 1.2, 34); // 中心在岛缘外
  const grp = new THREE.Group();
  // 玻璃圆盘
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(7.5,7.5,0.12,64), MAT_GLASS);
  glass.position.copy(deckC); glass.receiveShadow=true; grp.add(glass);
  // 钢圈梁
  const rim = new THREE.Mesh(new THREE.TorusGeometry(7.5,0.18,10,64), MAT_STEEL);
  rim.rotation.x=Math.PI/2; rim.position.copy(deckC); grp.add(rim);
  // 环形栏杆
  const railU = new THREE.Mesh(new THREE.TorusGeometry(7.3,0.06,8,64), MAT_STEEL);
  railU.rotation.x=Math.PI/2; railU.position.copy(deckC).add(new THREE.Vector3(0,1.15,0)); grp.add(railU);
  const railL = railU.clone(); railL.position.y -= 0.55; grp.add(railL);
  for(let i=0;i<24;i++){
    const a=i/24*Math.PI*2;
    const post=new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.05,1.15), MAT_STEEL);
    post.position.set(deckC.x+Math.cos(a)*7.3, deckC.y+0.58, deckC.z+Math.sin(a)*7.3);
    grp.add(post);
  }
  // 暖色灯带（发光环）
  const glow = new THREE.Mesh(new THREE.TorusGeometry(7.5,0.07,8,64),
    new THREE.MeshBasicMaterial({color:0xffc27a}));
  glow.rotation.x=Math.PI/2; glow.position.copy(deckC).add(new THREE.Vector3(0,-0.15,0));
  grp.add(glow);
  const warmPt = new THREE.PointLight(0xffa960, 30, 26, 2);
  warmPt.position.copy(deckC).add(new THREE.Vector3(0,0.5,0)); grp.add(warmPt);
  // 支撑斜撑
  for(let i=0;i<3;i++){
    const a=-0.5+i*0.5;
    const top=new THREE.Vector3(deckC.x+Math.cos(a)*5, deckC.y-0.2, deckC.z+Math.sin(a)*5);
    const bot=new THREE.Vector3(deckC.x*0.4, -6, 20);
    const dir=top.clone().sub(bot); const len=dir.length();
    const strut=new THREE.Mesh(new THREE.CylinderGeometry(0.18,0.24,len), MAT_STEEL);
    strut.position.copy(bot).add(dir.multiplyScalar(0.5));
    strut.lookAt(top); strut.rotateX(Math.PI/2);
    grp.add(strut);
  }
  grp.traverse(o=>{if(o.isMesh)o.castShadow=true;});
  scene.add(grp);
  // 观景台可行走高度
  addHeightField(deckC.x, deckC.z, 7.5, ()=>1.35);
}

/* 木石栈道：从岛后缘绕到观景台 */
{
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-14, 1.7, 8),
    new THREE.Vector3(-8, 1.7, 16),
    new THREE.Vector3(0, 1.7, 22),
    new THREE.Vector3(4, 1.75, 28),
  ]);
  const N=60;
  for(let i=0;i<N;i++){
    const t=i/N, p=path.getPoint(t), p2=path.getPoint(Math.min(1,(i+1)/N));
    const seg=p.clone().add(p2).multiplyScalar(0.5);
    const len=p.distanceTo(p2)*1.12;
    // 石板基座
    const base=new THREE.Mesh(new THREE.BoxGeometry(len,0.5,3.4), 
      new THREE.MeshStandardMaterial({map:TEX.rock_face_03_diff,normalMap:TEX.rock_face_03_nor,roughnessMap:TEX.rock_face_03_rough,roughness:1}));
    base.position.copy(seg); base.position.y-=0.1;
    base.lookAt(p2); 
    // 木板面
    const plank=new THREE.Mesh(new THREE.BoxGeometry(len*0.98,0.08,2.6), MAT_WOOD);
    plank.position.copy(seg); plank.position.y+=0.2;
    plank.lookAt(p2);
    grpAdd(base); grpAdd(plank);
  }
  function grpAdd(o){ o.castShadow=true;o.receiveShadow=true; scene.add(o); }
  // 栈道栏杆（单侧临崖）
  for(let i=0;i<=20;i++){
    const t=i/20, p=path.getPoint(t);
    const post=new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.05,1.1), MAT_STEEL);
    post.position.set(p.x-1.6, p.y+0.6, p.z); scene.add(post); post.castShadow=true;
    if(i<20){
      const p2=path.getPoint((i+1)/20);
      const rail=new THREE.Mesh(new THREE.CylinderGeometry(0.045,0.045,p.distanceTo(p2)*1.05), MAT_STEEL);
      rail.position.set(p.x-1.6,(p.y+p2.y)/2+1.1,(p.z+p2.z)/2);
      rail.lookAt(p2.x-1.6, p2.y+1.1, p2.z); rail.rotateX(Math.PI/2);
      scene.add(rail);
    }
  }
  // 栈道位于岛顶之上，行走高度并入岛面高度场，无需单独查询
}

progress('种植古树与浮岛…');

/* ---------------- 程序化古树（递归分叉细枝 + 叶片面片树冠 + 盘结根系） ---------------- */
/* 简易几何合并（无 BufferGeometryUtils 依赖） */
function mergeGeos(list){
  const geos=list.map(g=>g.index?g.toNonIndexed():g);
  let total=0; for(const g of geos) total+=g.attributes.position.count;
  const pos=new Float32Array(total*3), nor=new Float32Array(total*3), uv=new Float32Array(total*2);
  let o=0;
  for(const g of geos){
    pos.set(g.attributes.position.array,o*3);
    nor.set(g.attributes.normal.array,o*3);
    uv.set(g.attributes.uv.array,o*2);
    o+=g.attributes.position.count;
  }
  const out=new THREE.BufferGeometry();
  out.setAttribute('position',new THREE.BufferAttribute(pos,3));
  out.setAttribute('normal',new THREE.BufferAttribute(nor,3));
  out.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  return out;
}
/* 程序化叶簇贴图：一簇多片小叶，透明背景 */
function makeLeafTexture(seed){
  const cv=document.createElement('canvas'); cv.width=cv.height=256;
  const ctx=cv.getContext('2d');
  const rnd2=mulberry32(seed);
  for(let i=0;i<24;i++){
    const cx=34+rnd2()*188, cy=34+rnd2()*188;
    const ang=rnd2()*Math.PI*2;
    const len=30+rnd2()*26, wid=12+rnd2()*10;
    const shade=0.72+rnd2()*0.55;
    const r=Math.floor(56*shade), g=Math.floor(94*shade), b=Math.floor(36*shade);
    const grad=ctx.createLinearGradient(cx,cy,cx+Math.cos(ang)*len,cy+Math.sin(ang)*len);
    grad.addColorStop(0,`rgb(${r},${g},${b})`);
    grad.addColorStop(1,`rgb(${Math.min(255,Math.floor(r*1.3))},${Math.min(255,Math.floor(g*1.25))},${Math.floor(b*1.25)})`);
    ctx.fillStyle=grad;
    ctx.save(); ctx.translate(cx,cy); ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(0,0);
    ctx.quadraticCurveTo(len*0.5,-wid,len,0);
    ctx.quadraticCurveTo(len*0.5,wid,0,0);
    ctx.fill();
    ctx.strokeStyle='rgba(28,48,18,0.5)'; ctx.lineWidth=1.4;
    ctx.beginPath(); ctx.moveTo(2,0); ctx.lineTo(len-2,0); ctx.stroke();
    ctx.restore();
  }
  const tex=new THREE.CanvasTexture(cv);
  tex.colorSpace=THREE.SRGBColorSpace;
  tex.anisotropy=maxAniso;
  return tex;
}
const LEAF_TEX_A = makeLeafTexture(777);
const LEAF_TEX_B = makeLeafTexture(1313);
const MAT_LEAF_CARD = new THREE.MeshStandardMaterial({
  map:LEAF_TEX_A, alphaTest:0.45, side:THREE.DoubleSide,
  roughness:0.88, metalness:0, envMapIntensity:0.25,
  emissive:0x16290c, emissiveIntensity:0.35 }); // 微透光感
const MAT_LEAF_CARD_B = MAT_LEAF_CARD.clone(); MAT_LEAF_CARD_B.map = LEAF_TEX_B;
const LEAF_TINTS = [0xbcd48a, 0xa8c878, 0xcfe0a0, 0x94b868, 0xd6e4ac, 0x88ac5c];

/* 递归分枝：生成锥形枝段并收集叶簇锚点 */
function growBranch(out, tips, start, dir, len, rad, depth, rnd){
  const end=start.clone().add(dir.clone().multiplyScalar(len));
  const geo=new THREE.CylinderGeometry(rad*0.6, rad, len, 6, 1, true);
  const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0), dir);
  const m4=new THREE.Matrix4().compose(
    start.clone().add(dir.clone().multiplyScalar(len*0.5)), q, new THREE.Vector3(1,1,1));
  geo.applyMatrix4(m4);
  out.push(geo);
  if(depth<=1) tips.push(end); // 大枝末端挂叶簇
  if(depth<=0) return;
  const n = depth>=2 ? 2+(rnd()<0.45?1:0) : 2;
  for(let i=0;i<n;i++){
    const perp=new THREE.Vector3(rnd()-0.5,rnd()-0.5,rnd()-0.5).cross(dir);
    if(perp.lengthSq()<0.02) perp.set(1,0,0); perp.normalize();
    const ang=0.35+rnd()*0.5;
    const nd=dir.clone().applyAxisAngle(perp, ang*(rnd()<0.5?1:-1));
    nd.y+=0.12; nd.normalize(); // 向光性
    growBranch(out,tips,end,nd,len*(0.6+rnd()*0.2),rad*0.55,depth-1,rnd);
  }
}
function makeTree(scale=1, seed=1, leafDensity=1){
  const rnd = mulberry32(seed);
  const grp = new THREE.Group();
  /* --- 枝干（递归） --- */
  const branchGeos=[], tips=[];
  const trunkLen=3.1+rnd()*0.7;
  growBranch(branchGeos,tips,new THREE.Vector3(0,0,0),new THREE.Vector3((rnd()-0.5)*0.15,1,(rnd()-0.5)*0.15).normalize(),trunkLen,0.55+rnd()*0.12,3,rnd);
  /* --- 盘结根系：从基部向外下方抓地 --- */
  const rootN=5+((rnd()*3)|0);
  for(let i=0;i<rootN;i++){
    const a=i/rootN*Math.PI*2+rnd()*0.8;
    const dir=new THREE.Vector3(Math.cos(a),-0.62-rnd()*0.3,Math.sin(a)).normalize();
    const start=new THREE.Vector3(Math.cos(a)*0.25,0.75+rnd()*0.35,Math.sin(a)*0.25);
    const len=2.0+rnd()*1.2;
    const geo=new THREE.CylinderGeometry(0.05,0.24+rnd()*0.08,len,5,1,true);
    const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),dir);
    const m4=new THREE.Matrix4().compose(start.clone().add(dir.clone().multiplyScalar(len*0.5)),q,new THREE.Vector3(1,1,1));
    geo.applyMatrix4(m4);
    branchGeos.push(geo);
  }
  const wood=new THREE.Mesh(mergeGeos(branchGeos), MAT_BARK);
  wood.castShadow=true; wood.receiveShadow=true;
  grp.add(wood);
  /* --- 树冠：叶片面片 InstancedMesh，伞形分布 --- */
  const topY = trunkLen*1.6; // 树冠中心高度
  const canopyR = 3.4+rnd()*1.2;
  const nLeaves = Math.floor((330+rnd()*150)*leafDensity);
  const leafGeo = new THREE.PlaneGeometry(1,1);
  const canopy = new THREE.InstancedMesh(leafGeo, rnd()<0.5?MAT_LEAF_CARD:MAT_LEAF_CARD_B, nLeaves);
  const dummy=new THREE.Object3D();
  const col=new THREE.Color();
  for(let i=0;i<nLeaves;i++){
    // 伞形：外缘密、中心疏，底部略平
    const a=rnd()*Math.PI*2;
    const rr=canopyR*(0.22+0.78*Math.pow(rnd(),0.5));
    const y=topY + (rnd()-0.45)*canopyR*0.62 - Math.pow(rr/canopyR,2)*0.5;
    dummy.position.set(Math.cos(a)*rr + (tips.length?0:0), y, Math.sin(a)*rr);
    // 偶尔贴近枝端
    if(tips.length && rnd()<0.4){
      const t=tips[(rnd()*tips.length)|0];
      dummy.position.lerp(t,0.55);
    }
    dummy.rotation.set(rnd()*Math.PI, rnd()*Math.PI*2, rnd()*Math.PI);
    const s=1.5+rnd()*1.3;
    dummy.scale.set(s,s,s);
    dummy.updateMatrix();
    canopy.setMatrixAt(i,dummy.matrix);
    col.setHex(LEAF_TINTS[(rnd()*LEAF_TINTS.length)|0]);
    col.multiplyScalar(0.85+rnd()*0.3);
    canopy.setColorAt(i,col);
  }
  canopy.instanceMatrix.needsUpdate=true;
  if(canopy.instanceColor) canopy.instanceColor.needsUpdate=true;
  canopy.castShadow=true;
  grp.add(canopy);
  grp.scale.setScalar(scale);
  return grp;
}
/* 主树：玩家岛左后（参照 concept 左侧巨树）—— 吸附高度场，杜绝悬空 */
const bigTree = makeTree(2.6, 101, 1.6); bigTree.position.set(-17.5, groundHeight(-17.5,12)-0.25, 12); scene.add(bigTree); // 左移远离 deck 视线
const tree2 = makeTree(1.9, 202, 1.2); tree2.position.set(12, groundHeight(12,4)-0.25, 4); scene.add(tree2);
const tree3 = makeTree(1.3, 303, 0.9); tree3.position.set(-2, groundHeight(-2,-14)-0.25, -14); scene.add(tree3);
/* 柱顶树 */
const p1tree = makeTree(1.5, 404, 0.9); p1tree.position.set(-36, 26.8, -102); scene.add(p1tree);
const p2tree = makeTree(1.2, 505, 0.8); p2tree.position.set(19, 22.8, -114); scene.add(p2tree);
/* 散布小岛树：每棵树配一座小岩岛，树作为岛组子节点随岛浮动 */
const floatIslands=[]; // 提前声明：散布岛与漂浮岛共用浮动列表
for(let i=0;i<6;i++){
  const a=rand(Math.PI*2), d=rand(34,62);
  const x=Math.cos(a)*d, z=Math.sin(a)*d+rand(-10,20);
  const r=rand(3.2,5.2), y=rand(-6,2);
  const isl = makeIslandColumn({topR:r, depth:r*2.2, seed:600+i*7, topY:0, rockMat:(i%2?MAT_ROCK:MAT_ROCK_G), posArg:[x,y,z]});
  heightFields.pop(); // 不可达，跳过碰撞
  const t=makeTree(THREE.MathUtils.clamp(r*0.115, 0.30, 0.55), 600+i, 0.7); // 小树：树冠明显小于小岛
  t.position.set(rand(-r*0.3,r*0.3), 0.55, rand(-r*0.3,r*0.3)); // 局部坐标：坐在草皮上
  isl.add(t);
  scene.add(isl);
  floatIslands.push({mesh:isl, baseY:y, phase:rand(Math.PI*2), amp:rand(0.5,1.2)});
}

/* ---------------- 漂浮岛（中远景） ---------------- */
progress('漂浮岛屿就位…');
{
  const spots = [
    [ 90, -20, -160, 10], [ 150,  8, -260, 14], [ 60, -35, -320, 8],
    [ 220, -10, -120, 12], [-140, -25, -220, 11], [-220, 5, -340, 15],
    [ 320, -30, -420, 18], [-80, -45, 120, 9], [ 180, -50, 140, 12],
    [-320, -15, -120, 13], [ 420, 0, -560, 22], [-450, -40, -480, 20],
  ];
  for(let i=0;i<spots.length;i++){
    const [x,y,z,r]=spots[i];
    const isl = makeIslandColumn({topR:r, depth:r*2.4, seed:700+i*13, topY:0, rockMat: (i%2?MAT_ROCK:MAT_ROCK_G), posArg:[x,y,z]});
    // 高度场跳过远处（不可达）
    heightFields.pop();
    if(r>9){
      // 树作为岛组子节点：随岛浮动始终坐在草皮上
      const t=makeTree(rand(0.7,1.1), 800+i); t.position.set(r*0.15, 0.55, 0); isl.add(t);
      if(r>11){ const t2=makeTree(rand(0.45,0.7), 810+i); t2.position.set(-r*0.35, 0.55, r*0.2); isl.add(t2); }
    }
    scene.add(isl);
    floatIslands.push({mesh:isl, baseY:y, phase:rand(Math.PI*2), amp:rand(0.5,1.5)});
  }
}

/* ---------------- 远山层（剪影山脊，四层大气透视） ---------------- */
{
  const layers = [
    {dist:900,  h:170, color:0x4d6384, op:0.95},
    {dist:1400, h:250, color:0x61769a, op:0.90},
    {dist:2000, h:330, color:0x7a8caa, op:0.85},
    {dist:2700, h:420, color:0x92a2bc, op:0.80}, // 最远层接近雾色
  ];
  for(const L of layers){
    const N=240;
    const shape=new THREE.Shape();
    shape.moveTo(-L.dist*2.2, -80);
    for(let i=0;i<=N;i++){
      const t=i/N, x=THREE.MathUtils.lerp(-L.dist*2.2, L.dist*2.2, t);
      const n=Noise.fbm(t*9+L.dist*0.01, L.dist*0.02, 0.5, 5);
      const ridge=Math.abs(Noise.fbm(t*4+L.dist, 1.1, 2.2, 4));
      const peak=Math.pow(Math.abs(Noise.fbm(t*2.2+L.dist*0.7, 5.5, 1.1, 3)),1.5); // 主峰
      const y=L.h*(0.30+ridge*0.75+peak*0.55)+n*L.h*0.12;
      shape.lineTo(x, y);
    }
    shape.lineTo(L.dist*2.2, -80);
    const geo=new THREE.ShapeGeometry(shape, 8);
    const mat=new THREE.MeshBasicMaterial({color:L.color, transparent:true, opacity:L.op, fog:false});
    // 环绕放置：取四个朝向
    for(const a of [0.6, 1.8, 3.4, 4.9]){
      const mm=new THREE.Mesh(geo,mat);
      mm.position.set(Math.sin(a)*L.dist, CLOUD_Y-6, Math.cos(a)*L.dist - 100);
      mm.lookAt(0, CLOUD_Y, 0);
      mm.renderOrder=1;
      scene.add(mm);
    }
  }
}

/* ---------------- 飞鸟 ---------------- */
{
  const birdGeo = new THREE.BufferGeometry();
  // 简单 V 形翼
  const verts=new Float32Array([
     0,0,0,  -1,0.25,-0.35,  -0.9,0,-0.1,
     0,0,0,   1,0.25,-0.35,   0.9,0,-0.1,
  ]);
  birdGeo.setAttribute('position', new THREE.BufferAttribute(verts,3));
  const birdMat=new THREE.MeshBasicMaterial({color:0x1a2433, side:THREE.DoubleSide, fog:false});
  const birds=[];
  for(let i=0;i<26;i++){
    const b=new THREE.Mesh(birdGeo, birdMat);
    b.userData={ r:rand(120,500), h:rand(30,130), sp:rand(0.02,0.06), ph:rand(Math.PI*2),
                 cx:rand(-100,100), cz:rand(-250,-40), flap:rand(6,10) };
    b.scale.setScalar(rand(1.2,2.6));
    scene.add(b); birds.push(b);
  }
  scene.userData.birds=birds;
}

/* ---------------- 游客（1.7m 真实比例：头/躯干/双臂/双腿/发型/衣着） ---------------- */
{
  const SKIN=[0xf0c8a0,0xe0b48c,0xc89878,0x9c6b4a,0x7a4f35,0xffd9b3];
  const HAIR=[0x1c1611,0x2e2118,0x4a3524,0x6b4a2f,0x8a8a8a,0x3a3a3a,0x14100c];
  const SHIRT=[0x8a4a3d,0x3d5a80,0x6b705c,0xb08968,0x4a4e69,0x9a8c98,0x2f3e46,0x7d5a6a,0x5c7a6e,0xa8926a];
  const PANTS=[0x2b2d42,0x5e503f,0x3a3a3a,0x40526b,0x4a4238,0x333a45];
  const SHOE=[0x222222,0x3a2e24,0x555555,0x2c2620];
  function makeHuman(i){
    const g=new THREE.Group();
    const mSkin=new THREE.MeshStandardMaterial({color:SKIN[i%SKIN.length],roughness:0.72});
    const mShirt=new THREE.MeshStandardMaterial({color:SHIRT[(i*5+2)%SHIRT.length],roughness:0.9});
    const mPants=new THREE.MeshStandardMaterial({color:PANTS[(i*2+1)%PANTS.length],roughness:0.92});
    const mHair=new THREE.MeshStandardMaterial({color:HAIR[(i*3+1)%HAIR.length],roughness:0.95});
    const mShoe=new THREE.MeshStandardMaterial({color:SHOE[i%SHOE.length],roughness:0.8});
    // 双腿 0→0.82 + 鞋
    for(const s of [-1,1]){
      const leg=new THREE.Mesh(new THREE.CylinderGeometry(0.062,0.05,0.82,6), mPants);
      leg.position.set(s*0.095,0.41,0); leg.rotation.z=s*0.02;
      g.add(leg);
      const shoe=new THREE.Mesh(new THREE.BoxGeometry(0.09,0.07,0.24), mShoe);
      shoe.position.set(s*0.095,0.035,0.045);
      g.add(shoe);
    }
    // 躯干（压扁圆柱，肩宽腰细）0.82→1.40
    const torso=new THREE.Mesh(new THREE.CylinderGeometry(0.16,0.135,0.58,8), mShirt);
    torso.scale.z=0.62; torso.position.y=1.11; g.add(torso);
    const shoulders=new THREE.Mesh(new THREE.CylinderGeometry(0.15,0.16,0.1,8), mShirt);
    shoulders.scale.z=0.66; shoulders.position.y=1.375; g.add(shoulders);
    // 双臂自然下垂微张 + 手
    for(const s of [-1,1]){
      const arm=new THREE.Mesh(new THREE.CylinderGeometry(0.045,0.038,0.6,6), mShirt);
      arm.position.set(s*0.215,1.08,0); arm.rotation.z=s*0.1;
      g.add(arm);
      const hand=new THREE.Mesh(new THREE.SphereGeometry(0.042,6,6), mSkin);
      hand.position.set(s*0.245,0.78,0);
      g.add(hand);
    }
    // 颈 + 头 + 发型（发帽+后脑）
    const neck=new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.055,0.08,6), mSkin);
    neck.position.y=1.44; g.add(neck);
    const head=new THREE.Mesh(new THREE.SphereGeometry(0.105,10,8), mSkin);
    head.position.y=1.55; head.scale.y=1.12; g.add(head);
    const hairCap=new THREE.Mesh(new THREE.SphereGeometry(0.113,10,8,0,Math.PI*2,0,Math.PI*0.55), mHair);
    hairCap.position.y=1.565; hairCap.scale.y=1.12; g.add(hairCap);
    const hairBack=new THREE.Mesh(new THREE.SphereGeometry(0.098,8,6), mHair);
    hairBack.position.set(0,1.52,-0.055); hairBack.scale.set(1,1.15,0.8); g.add(hairBack);
    g.traverse(o=>{if(o.isMesh)o.castShadow=true;});
    return g;
  }
  // [x, y, z, 朝向]：观景台朝外看景、栈道顺路、草地散立
  const spots=[
    [2.6,1.27,37.8, 0.15], [-1.6,1.27,38.6, -0.2], [0.6,1.27,36.2, 0.35],
    [-4.2,1.27,36.8, 0.55], [3.8,1.27,34.5, 2.7],
    [-7.5,1.82,22, 1.1], [-10.5,1.78,14.5, 0.95], [-12.5,1.75,10, 1.05],
    [-8,0.55,2, Math.PI+0.4], [6,0.55,-6, Math.PI-0.3],
  ];
  spots.forEach((s,i)=>{
    const h=makeHuman(i);
    h.position.set(s[0],s[1],s[2]);
    h.rotation.y=s[3]+rand(-0.25,0.25);
    scene.add(h);
  });
}

progress('点亮丁达尔光…');

/* ---------------- 体积光（上帝光 billboard） ---------------- */
{
  const godrayMat = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, fog:false, blending:THREE.AdditiveBlending, side:THREE.DoubleSide,
    uniforms:{ uTime:{value:0} },
    vertexShader:`varying vec2 vUv; void main(){ vUv=uv;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec2 vUv; uniform float uTime;
      float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
      void main(){
        float edge=smoothstep(0.0,0.3,vUv.x)*smoothstep(1.0,0.7,vUv.x);
        float fall=smoothstep(0.0,0.25,vUv.y)*smoothstep(1.0,0.5,vUv.y);
        float n=0.7+0.3*vn(vec2(vUv.x*6.,vUv.y*2.-uTime*0.03));
        gl_FragColor=vec4(vec3(1.0,0.85,0.62), edge*fall*0.10*n);
      }`
  });
  const sunAz = Math.atan2(SUN_DIR.x, SUN_DIR.z);
  for(let i=0;i<7;i++){
    const w=rand(25,70), h=rand(300,520);
    const g=new THREE.PlaneGeometry(w,h);
    const m=new THREE.Mesh(g,godrayMat);
    const a=sunAz+rand(-0.5,0.5), d=rand(250,700);
    m.position.set(Math.sin(a)*d, CLOUD_Y+h*0.32, Math.cos(a)*d-100);
    m.lookAt(camera.position.x, m.position.y, camera.position.z);
    m.renderOrder=14;
    scene.add(m);
  }
  scene.userData.godrayMat=godrayMat;
}

/* ---------------- 交互控制：FPS 漫游 ---------------- */
progress('注入交互…');
const keys={};
addEventListener('keydown',e=>{keys[e.code]=true; if(e.code==='Space')e.preventDefault();});
addEventListener('keyup',e=>{keys[e.code]=false;});

let yaw = Math.PI*1.02, pitch = -0.02; // 初始朝瀑布方向
const player = { pos:new THREE.Vector3(2, 2, 30), vel:new THREE.Vector3(), onGround:false };
// 面向 -Z 偏左的瀑布/双柱方向
yaw = Math.atan2(-(-8-2), -(-108-30)); // 朝向瀑布
pitch = 0.03;

let dragging=false, lastX=0,lastY=0, pointerLocked=false;
const cv=renderer.domElement;
cv.addEventListener('mousedown',e=>{dragging=true;lastX=e.clientX;lastY=e.clientY;});
addEventListener('mouseup',()=>dragging=false);
addEventListener('mousemove',e=>{
  if(pointerLocked){ yaw-=e.movementX*0.0022; pitch-=e.movementY*0.0022; }
  else if(dragging){ yaw-=(e.clientX-lastX)*0.004; pitch-=(e.clientY-lastY)*0.004; lastX=e.clientX;lastY=e.clientY; }
  pitch=THREE.MathUtils.clamp(pitch,-1.45,1.45);
});
cv.addEventListener('dblclick',()=>cv.requestPointerLock());
document.addEventListener('pointerlockchange',()=>{pointerLocked=document.pointerLockElement===cv;});
cv.addEventListener('touchstart',e=>{if(e.touches.length){dragging=true;lastX=e.touches[0].clientX;lastY=e.touches[0].clientY;}},{passive:true});
cv.addEventListener('touchmove',e=>{ if(dragging&&e.touches.length){ yaw-=(e.touches[0].clientX-lastX)*0.005; pitch-=(e.touches[0].clientY-lastY)*0.005; pitch=THREE.MathUtils.clamp(pitch,-1.45,1.45); lastX=e.touches[0].clientX;lastY=e.touches[0].clientY;} },{passive:true});
cv.addEventListener('touchend',()=>dragging=false);

const EYE=1.7, GRAV=-22, WALK=8, RUN=20, FLY=10;
function updatePlayer(dt){
  const speed = keys['ShiftLeft']||keys['ShiftRight'] ? RUN : WALK;
  const fwd=new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw));
  const right=new THREE.Vector3(fwd.z,0,-fwd.x);
  const wish=new THREE.Vector3();
  if(keys['KeyW'])wish.add(fwd); if(keys['KeyS'])wish.sub(fwd);
  if(keys['KeyD'])wish.add(right); if(keys['KeyA'])wish.sub(right);
  if(wish.lengthSq()>0)wish.normalize().multiplyScalar(speed);
  // 水平速度平滑
  player.vel.x += (wish.x-player.vel.x)*Math.min(1,dt*10);
  player.vel.z += (wish.z-player.vel.z)*Math.min(1,dt*10);
  // 垂直
  if(keys['Space']) player.vel.y = FLY;
  else if(keys['KeyC']) player.vel.y = -FLY*0.7;
  else player.vel.y += GRAV*dt;
  player.vel.y=Math.max(player.vel.y,-60);

  const nx=player.pos.x+player.vel.x*dt;
  const nz=player.pos.z+player.vel.z*dt;
  // 简单边界/碰撞：若目标点地面缺失且不是飞行中，允许走过去（悬空岛边缘会掉下去 → 重生）
  player.pos.x=nx; player.pos.z=nz;
  player.pos.y+=player.vel.y*dt;

  const gh=groundHeight(player.pos.x,player.pos.z);
  if(gh>-9000){
    if(player.pos.y <= gh+EYE && player.vel.y<=0){
      player.pos.y=gh+EYE; player.vel.y=0; player.onGround=true;
    } else player.onGround=false;
    // 掉出云海下重生
  }
  if(player.pos.y < CLOUD_Y-40){ // 掉入云海 → 回到观景台
    player.pos.set(0, 2.3, 33); player.vel.set(0,0,0);
  }
  // 世界边界
  const R=1500;
  if(Math.hypot(player.pos.x,player.pos.z)>R){ player.pos.x*=R/Math.hypot(player.pos.x,player.pos.z); player.pos.z*=R/Math.hypot(player.pos.x,player.pos.z); }

  camera.position.copy(player.pos);
  camera.rotation.set(0,0,0);
  camera.rotateY(yaw); camera.rotateX(pitch);
}

/* 供截图调用的视角切换 */
window.__setView = (px,py,pz, tx,ty,tz)=>{
  player.pos.set(px,py,pz);
  const dir=new THREE.Vector3(tx-px,ty-py,tz-pz).normalize();
  yaw=Math.atan2(-dir.x,-dir.z); pitch=Math.asin(dir.y);
};
/* URL ?view= 预设机位（截图自检用） */
{
  const VIEWS={
    epic:  [46, 26, 100, -10, 4, -95],   // 全景史诗：高空俯瞰全场景
    falls: [-20, 18, -18, -8, -6, -104],   // 瀑布全景：后退抬高偏侧，瀑布+双岩柱+桥+云海同框
    deck:  [9.5, 9, 52, -8, 0.5, -80],  // 观景台视角：再上移右移，避开 bigTree 低垂枝叶
    walk:  [-7, 3.4, 15, -14, 6, -60],   // 栈道行人视角
  };
  const v=VIEWS[new URLSearchParams(location.search).get('view')];
  if(v) window.__setView(...v);
}

/* ---------------- 主循环 ---------------- */
const clock=new THREE.Clock();
let t=0;
function animate(){
  requestAnimationFrame(animate);
  const dt=Math.min(clock.getDelta(),0.05); t+=dt;
  skyUniforms.uTime.value=t;
  for(const u of cloudUniformsList) u.uTime.value=t;
  for(const w of waterfallMats) w.u.uTime.value=t;
  for(const m of mistMats) m.uniforms.uTime.value=t;
  if(scene.userData.mistU) scene.userData.mistU.uTime.value=t;
  if(scene.userData.godrayMat) scene.userData.godrayMat.uniforms.uTime.value=t;
  // 浮岛起伏
  for(const f of floatIslands){ f.mesh.position.y = f.baseY + Math.sin(t*0.3+f.phase)*f.amp; }
  // 飞鸟
  const birds=scene.userData.birds||[];
  for(const b of birds){
    const u=b.userData;
    u.ph+=u.sp*dt*8;
    b.position.set(u.cx+Math.cos(u.ph)*u.r, u.h+Math.sin(u.ph*2.3)*8, u.cz+Math.sin(u.ph)*u.r);
    b.rotation.y=-u.ph-Math.PI/2;
    b.rotation.z=Math.sin(t*u.flap)*0.4;
  }
  updatePlayer(dt);
  renderer.render(scene,camera);
}

addEventListener('resize',()=>{
  camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
});

progress('完成');
setTimeout(()=>{
  const ld=document.getElementById('loader');
  ld.classList.add('off');
  // GPU 无头截图时 CSS opacity 过渡可能未完成 → 强制彻底隐藏，杜绝文字残影
  setTimeout(()=>{ ld.style.display='none'; ld.style.visibility='hidden'; }, 120);
}, 400);
animate();