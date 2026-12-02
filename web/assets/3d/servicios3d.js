/* Servicios en 3D de la home (dic 2026, Alejo).
   Prótesis, placa de bruxismo y ortodoncia: la misma boca 3D (modelo "Human teeth"
   de Alexander Antipov, Sketchfab, CC BY 4.0) con la prótesis, los brackets o la
   placa armados en código. Gira solo, se puede girar con el dedo y el toque lleva
   a la página del tratamiento (la placa, al WhatsApp de Juli).
   Carga three.js y el modelo recién cuando la sección está por verse; si el
   equipo no tiene 3D, ahorra datos o falla algo, la tarjeta queda como antes. */
(function(){
var DIR='/assets/3d/';
var cards=[].slice.call(document.querySelectorAll('.sv[data-3d]'));
if(!cards.length)return;
function off(){cards.forEach(function(c){c.classList.add('no3d')});}
function webgl(){try{var c=document.createElement('canvas');return !!(window.WebGLRenderingContext&&(c.getContext('webgl')||c.getContext('experimental-webgl')))}catch(e){return false}}
var cx=navigator.connection;
if(!webgl()||(cx&&cx.saveData)||!('IntersectionObserver' in window)||!('ResizeObserver' in window)){off();return;}
function load(src){return new Promise(function(ok,ko){var s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=ko;document.head.appendChild(s);});}
var started=false;
var io=new IntersectionObserver(function(es){
  if(started||!es.some(function(e){return e.isIntersecting}))return;
  started=true;io.disconnect();
  (window.THREE?Promise.resolve():load(DIR+'three.min.js'))
    .then(function(){return THREE.GLTFLoader?0:load(DIR+'GLTFLoader.js')})
    .then(run).catch(function(e){console.error(e);off();});
},{rootMargin:'600px 0px'});
io.observe(cards[0]);
function run(){
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Se queda con los triángulos que cumplen keep(cx,cy,cz)
function filterTris(geo,keep){
  const idx=geo.index.array,p=geo.attributes.position,out=[];
  for(let t=0;t<idx.length;t+=3){const a=idx[t],b=idx[t+1],c=idx[t+2];
    if(keep((p.getX(a)+p.getX(b)+p.getX(c))/3,(p.getY(a)+p.getY(b)+p.getY(c))/3,(p.getZ(a)+p.getZ(b)+p.getZ(c))/3))out.push(a,b,c)}
  const g=geo.clone();g.setIndex(out);return g;
}
// Reparte una malla en arriba / abajo según la altura media de cada pieza conectada (cada diente es una pieza)
function splitByPiece(geo,yCut){
  const idx=geo.index.array,p=geo.attributes.position,par=new Int32Array(p.count).map((_,i)=>i);
  const f=a=>{while(par[a]!==a){par[a]=par[par[a]];a=par[a]}return a};
  for(let t=0;t<idx.length;t+=3){[idx[t+1],idx[t+2]].forEach(v=>{const a=f(idx[t]),b=f(v);if(a!==b)par[a]=b})}
  const acc=new Map();for(let i=0;i<p.count;i++){const r=f(i),a=acc.get(r)||{n:0,y:0,x:0,z:0};a.n++;a.y+=p.getY(i);a.x+=p.getX(i);a.z+=p.getZ(i);acc.set(r,a)}
  const up=[],low=[],centers=[];
  acc.forEach(a=>{if(a.y/a.n>yCut)centers.push(new THREE.Vector3(a.x/a.n,a.y/a.n,a.z/a.n))});
  for(let t=0;t<idx.length;t+=3){const a=acc.get(f(idx[t]));(a.y/a.n>yCut?up:low).push(idx[t],idx[t+1],idx[t+2])}
  const mk=l=>{const g=geo.clone();g.setIndex(l);return g};
  return {up:mk(up),low:mk(low),centers};
}
// Infla una malla siguiendo sus normales (para la placa que envuelve los dientes)
function inflate(geo,d){
  const g=geo.clone();g.computeVertexNormals();const p=g.attributes.position,n=g.attributes.normal;
  for(let i=0;i<p.count;i++)p.setXYZ(i,p.getX(i)+n.getX(i)*d,p.getY(i)+n.getY(i)*d,p.getZ(i)+n.getZ(i)*d);
  g.computeVertexNormals();return g;
}
let BASE=null;
async function loadBase(){
  const gltf=await new Promise((ok,ko)=>new THREE.GLTFLoader().load(DIR+'boca.glb',ok,undefined,ko));
  gltf.scene.updateMatrixWorld(true);
  let teeth,gums;
  gltf.scene.traverse(o=>{if(o.isMesh){const g=o.geometry.clone();g.applyMatrix4(o.matrixWorld);if(/teeth/i.test(o.name))teeth={g,m:o.material};else gums={g,m:o.material}}});
  const C=new THREE.Vector3(0,19.1,10.4), S=3.5/8.7; // centro de la boca y escala
  [teeth.g,gums.g].forEach(g=>{g.translate(-C.x,-C.y,-C.z);g.scale(S,S,S);g.computeVertexNormals()});
  const zCut=(6.2-C.z)*S;
  // sin la lengua ni el fondo de la garganta: queda la arcada como en una dentadura
  const gums2=filterTris(gums.g,(x,y,z)=>z>zCut&&!(y<.05&&Math.hypot(x/1.65,(z+.25)/1.95)<.62));
  const upperTeeth=filterTris(teeth.g,(x,y,z)=>y>-.02);
  const T=splitByPiece(teeth.g,-.02), G={up:filterTris(gums2,(x,y,z)=>y>-.02),low:filterTris(gums2,(x,y,z)=>y<=-.02)};
  BASE={teeth:teeth.g,gums:gums2,upperTeeth,tm:teeth.m,gm:gums.m,T,G};
}

const metal=()=>new THREE.MeshStandardMaterial({color:0xb9c2cc,metalness:1,roughness:.15,envMapIntensity:1.4});
function brackets(group,mesh,y){
  const ray=new THREE.Raycaster(), mat=metal(), pts=[];
  for(let i=0;i<=12;i++){
    const a=(-70+140*i/12)*Math.PI/180, dir=new THREE.Vector3(Math.sin(a),0,Math.cos(a));
    const c=new THREE.Vector3(0,y,-.3);
    ray.set(c.clone().addScaledVector(dir,8),dir.clone().negate());
    const hit=ray.intersectObject(mesh)[0]; if(!hit||hit.point.distanceTo(c)<.6)continue;
    const nrm=dir.clone(), b=new THREE.Mesh(new THREE.BoxGeometry(.24,.2,.1),mat);
    b.position.copy(hit.point).addScaledVector(nrm,.04);b.lookAt(b.position.clone().add(nrm));group.add(b);
    pts.push(hit.point.clone().addScaledVector(nrm,.12));
  }
  if(pts.length>2)group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),160,.034,10,false),mat));
}
function build(kind){
  const B=BASE, g=new THREE.Group();
  let gm=B.gm;
  if(kind==='protesis'){gm=B.gm.clone();gm.color=new THREE.Color(1.3,.8,.92);if('glossiness' in gm)gm.glossiness=.9;gm.roughness=.25}
  const t=new THREE.Mesh(B.teeth,B.tm);g.add(t,new THREE.Mesh(B.gums,gm));
  if(kind==='orto'){brackets(g,t,.13);brackets(g,t,-.25)}
  if(kind==='placa'){
    // Placa de relajación (tipo Michigan): acrílico transparente que cubre los dientes de arriba,
    // envuelve las puntas y deja abajo una superficie plana donde apoyan los dientes de abajo.
    // Con la placa puesta la boca queda apenas abierta (el grosor de la placa).
    g.clear();
    const up=new THREE.Group(), low=new THREE.Group();
    up.add(new THREE.Mesh(B.T.up,B.tm),new THREE.Mesh(B.G.up,gm));
    low.add(new THREE.Mesh(B.T.low,B.tm),new THREE.Mesh(B.G.low,gm));
    low.position.y=-.2;low.position.z=-.02;
    const acr=new THREE.MeshPhysicalMaterial({color:0xcfeaff,roughness:.03,clearcoat:1,clearcoatRoughness:.02,transparent:true,opacity:.5,depthWrite:false,envMapIntensity:2.2,side:THREE.DoubleSide});
    // 1) funda sobre la mitad de abajo de cada corona de arriba
    const cover=filterTris(inflate(B.T.up,.055),(x,y,z)=>y<.2);
    up.add(new THREE.Mesh(cover,acr));
    // 2) superficie plana de mordida siguiendo la arcada de arriba
    const C0=new THREE.Vector3(0,0,-.35), cs=B.T.centers.map(v=>v.clone()).sort((p,q)=>Math.atan2(p.x,p.z-C0.z)-Math.atan2(q.x,q.z-C0.z));
    const minY=Math.min(...B.T.centers.map(v=>v.y))-.2;
    const out=[],inn=[];
    cs.forEach(v=>{const d=new THREE.Vector3(v.x,0,v.z-C0.z).normalize();out.push(new THREE.Vector2(v.x+d.x*.2,-(v.z+d.z*.2)));inn.push(new THREE.Vector2(v.x-d.x*.28,-(v.z-d.z*.28)))});
    const sh=new THREE.Shape();sh.moveTo(out[0].x,out[0].y);
    new THREE.SplineCurve(out).getPoints(60).forEach(q=>sh.lineTo(q.x,q.y));
    new THREE.SplineCurve(inn.reverse()).getPoints(60).forEach(q=>sh.lineTo(q.x,q.y));sh.closePath();
    const sg=new THREE.ExtrudeGeometry(sh,{depth:.06,bevelEnabled:true,bevelThickness:.03,bevelSize:.04,bevelSegments:3,curveSegments:24});
    sg.rotateX(-Math.PI/2);const slab=new THREE.Mesh(sg,acr);slab.position.y=minY-.02;up.add(slab);
    g.add(up,low);
  }
  return g;
}
function mount(card){
  const stage=card.querySelector('.stage3d');
  const r=new THREE.WebGLRenderer({antialias:true,alpha:true});
  r.setPixelRatio(Math.min(devicePixelRatio,2));r.outputEncoding=THREE.sRGBEncoding;r.physicallyCorrectLights=true;
  stage.prepend(r.domElement);
  const scene=new THREE.Scene(), cam=new THREE.PerspectiveCamera(32,1,.1,60);
  cam.position.set(0,.9,8.2);cam.lookAt(0,0,0);
  const pm=new THREE.PMREMGenerator(r), es=new THREE.Scene();
  es.add(new THREE.Mesh(new THREE.SphereGeometry(10,32,16),new THREE.MeshBasicMaterial({color:0x7d7488,side:THREE.BackSide})));
  [[0,8,4,0xffffff],[6,3,-2,0xfff1fb],[-6,2,3,0xeee8ff]].forEach(([x,y,z,c])=>{const l=new THREE.Mesh(new THREE.PlaneGeometry(5,5),new THREE.MeshBasicMaterial({color:c,side:THREE.DoubleSide}));l.position.set(x,y,z);l.lookAt(0,0,0);es.add(l)});
  scene.environment=pm.fromScene(es,.04).texture;
  scene.add(new THREE.HemisphereLight(0xffffff,0x553366,1.6));
  const key=new THREE.DirectionalLight(0xffffff,2.4);key.position.set(3,5,6);scene.add(key);
  const model=build(card.dataset['3d']);
  const holder=new THREE.Group();holder.add(model);holder.rotation.x=.05;scene.add(holder);
  let spin=0,vel=0,drag=null,moved=0,visible=true,last=performance.now();
  function size(){const w=stage.clientWidth,h=stage.clientHeight;r.setSize(w,h,false);cam.aspect=w/h;cam.position.z=w/h<1?9.8:8.2;cam.updateProjectionMatrix()}
  new ResizeObserver(size).observe(stage);size();
  stage.addEventListener('pointerdown',e=>{drag=e.clientX;moved=0;stage.setPointerCapture(e.pointerId)});
  stage.addEventListener('pointermove',e=>{if(drag===null)return;const dx=e.clientX-drag;drag=e.clientX;moved+=Math.abs(dx);vel=dx*.012;spin+=vel});
  stage.addEventListener('pointerup',()=>{drag=null});stage.addEventListener('pointercancel',()=>{drag=null});
  stage.addEventListener('click',e=>{if(moved>6){e.preventDefault();moved=0}});
  new IntersectionObserver(es2=>{visible=es2[0].isIntersecting;if(visible){last=performance.now();loop()}}).observe(stage);
  function loop(){
    if(!visible)return;
    const now=performance.now(),dt=Math.min(.05,(now-last)/1000);last=now;
    if(drag===null){vel*=.94;spin+=vel+(reduce?0:dt*.5)}
    holder.rotation.y=spin;
    model.position.y=reduce?0:Math.sin(now/900)*.06;
    r.render(scene,cam);requestAnimationFrame(loop);
  }
  loop();
}

return loadBase().then(()=>{cards.forEach(c=>{try{mount(c)}catch(e){console.error(e);c.classList.add('no3d')}})});
}
})();
