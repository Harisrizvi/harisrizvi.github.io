import {
  WebGLRenderer, Scene, PerspectiveCamera, ShaderMaterial, Mesh, PlaneGeometry, BufferGeometry, BufferAttribute, Points, Group,
  Vector2, Vector3, Quaternion, Matrix4, Euler, Color, TextureLoader, CanvasTexture, SRGBColorSpace, LinearMipmapLinearFilter,
  VideoTexture, AdditiveBlending, Raycaster, Plane, Timer
} from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * t * (t * (t * 6 - 15) + 10);
const root = document.documentElement;

const GLYPHS = ['0', '1', '+', '|', '–', '□', '○', '·'];
const SW = 16;                          // project screens: 16 wide, the height depends on the device
const YAW = .5, NAMEW = 27;

// Back to the ordinary page, where each picture is a box that scrolls by itself.
export function plain() { root.classList.remove('gl', 'ready', 'grab', 'dragging'); document.querySelectorAll('.proj').forEach(e => { e.style.height = ''; e.querySelector('.cap').style.opacity = ''; e.querySelector('.shot').tabIndex = 0; }); }

export async function start() {
  const canvas = document.querySelector('#world');
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 1);
  root.classList.add('gl'); document.querySelectorAll('.shot').forEach(e => e.removeAttribute('tabindex'));
  const finger = matchMedia('(pointer: coarse)').matches;
  let vw = 0, vh = 0;
  const scene = new Scene(), camera = new PerspectiveCamera(45, 1, .1, 900);
  const time = { value: 0 };
  /* Sharpness. A slow computer first gets simpler water, then fewer pixels, but never fewer than the screen itself has at 100% zoom.
     It climbs back up when frames are quick again. */
  const LEVELS = [[1, 8, .6], [1, 4, .45], [.8, 4, .4], [.6, 3, .35]], sharp = () => Math.min(devicePixelRatio || 1, 2);
  let level = 0, wait = 4;
  const density = () => { const most = sharp(), least = Math.min(most, finger ? 1.25 : 1); return Math.max(least, most * LEVELS[level][0]); };

  /* Points keep the right size in the reflection as well as on screen. */
  const pointSize = m => function (r) { const t = r.getRenderTarget(); m.uniforms.uPx.value = t ? t.height : r.domElement.height; m.uniformsNeedUpdate = true; };

  /* ---------- water ---------- */
  const water = new Reflector(new PlaneGeometry(1600, 1600), {
    textureWidth: 640, textureHeight: 640, clipBias: .002, multisample: matchMedia('(pointer: coarse)').matches ? 0 : 4,
    shader: {
      name: 'Water',
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uT: time, uTouch: { value: new Vector3(0, 0, 0) }, uCam: { value: new Vector3() }, uFar: { value: 120 }, uN: { value: 8 } },
      vertexShader: `uniform mat4 textureMatrix;varying vec4 vUv;varying vec3 vW;
        void main(){vUv=textureMatrix*vec4(position,1.);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `uniform sampler2D tDiffuse;uniform float uT,uFar;uniform int uN;uniform vec3 uTouch,uCam;varying vec4 vUv;varying vec3 vW;
        float h(vec2 p){p=mod(p,289.);float a=mod((34.*p.x+1.)*p.x,289.)+p.y;return mod((34.*a+1.)*a,289.)/289.;}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        float w(vec2 p){return n(p*.55+vec2(uT*.22,uT*.13))*.6+n(p*1.5-vec2(uT*.3,-uT*.2))*.27+n(p*4.1+uT*.5)*.1;}
        void main(){
          vec2 p=vW.xz;float d=distance(vW,uCam),e=.06+d*.004;
          vec2 g=vec2(w(p+vec2(e,0.))-w(p-vec2(e,0.)),w(p+vec2(0.,e))-w(p-vec2(0.,e)))/(2.*e);
          vec2 t=p-uTouch.xy;float r=length(t)+.001;g+=t/r*sin(r*2.6-uT*7.)*exp(-r*.32)*uTouch.z;
          vec2 uv=vUv.xy/vUv.w;float fade=1./(1.+d*.035);
          vec2 o=vec2(g.x*.022,g.y*.07)*(fade+.25);
          vec3 c=vec3(0.);float j=h(floor(gl_FragCoord.xy));
          float m=float(uN);for(int i=0;i<8;i++){if(i>=uN)break;float k=(float(i)+j)/m-.5;c+=texture2D(tDiffuse,uv+o+vec2(0.,k*.04)).rgb;}c/=m;
          vec3 v=normalize(uCam-vW),N=normalize(vec3(-g.x*.35,1.,-g.y*.35));
          float fr=.12+.88*pow(1.-max(dot(v,N),0.),3.);
          c*=mix(.3,.92,fr);c+=vec3(.0016,.0018,.0021)*(1.+g.y*3.)*exp(-d*.045);c+=(j-.5)/900.;
          gl_FragColor=vec4(max(c,0.),1.);
          #include <colorspace_fragment>
        }`
    }
  });
  water.rotation.x = -Math.PI / 2; scene.add(water);
  // Reflector clones its uniforms, so shared ones are connected again here.
  const wu = water.material.uniforms; wu.uT = time;
  // Match the drawing, and the reflection, to the real size of the screen.
  const resize = () => {
    const d = density(), [, steps, share] = LEVELS[level], w = vw * d * share, h = vh * d * share, k = Math.min(1, 1600 / Math.max(w, h));
    if (renderer.getPixelRatio() !== d) renderer.setPixelRatio(d);
    renderer.setSize(vw, vh, false); water.getRenderTarget().setSize(Math.round(w * k), Math.round(h * k)); wu.uN.value = steps;
  };

  /* ---------- the name, made of ones, zeros and marks ---------- */
  const atlas = document.createElement('canvas'); atlas.width = 512; atlas.height = 256;
  const ag = atlas.getContext('2d'); ag.fillStyle = '#fff'; ag.textAlign = 'center'; ag.textBaseline = 'middle'; ag.font = '700 92px Montserrat, Arial, sans-serif';
  GLYPHS.forEach((c, i) => ag.fillText(c, (i % 4) * 128 + 64, (i >> 2) * 128 + 68));
  const glyphTex = new CanvasTexture(atlas); glyphTex.flipY = false; glyphTex.minFilter = LinearMipmapLinearFilter; glyphTex.anisotropy = 4;

  await Promise.race([document.fonts.load('900 100px Montserrat', 'HARISLET’TALK'), new Promise(r => setTimeout(r, 2500))]).catch(() => {});
  const cellsOf = (text, size) => {
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), f = '900 200px Montserrat, Arial, sans-serif';
    g.font = f; const w = Math.ceil(g.measureText(text).width); c.width = w + 8; c.height = 190; g.font = f; g.fillStyle = '#fff'; g.fillText(text, 4, 166);
    const step = size * w / NAMEW, d = g.getImageData(0, 0, c.width, 190).data, out = [], k = NAMEW / w;
    const on = (x, y) => d[((y | 0) * c.width + (x | 0)) * 4 + 3] > 120;
    for (let y = 2; y < 188; y += step) for (let x = 2; x < c.width; x += step) if (on(x, y)) out.push([(x - w / 2) * k, (168 - y) * k, on(x - step * 1.5, y) && on(x + step * 1.5, y) && on(x, Math.max(0, y - step * 1.5)) && on(x, Math.min(188, y + step * 1.5)) ? 0 : 1]);
    return out;
  };
  // Each letter is a grid of marks repeated in layers, so it has real depth. The front layer is the bright one.
  const LAYERS = 6, A = cellsOf('HARIS', .3), B = cellsOf('LET’S TALK', .185);
  const PER = Math.max(A.length, B.length), COUNT = PER * LAYERS;
  const nameGeo = new BufferGeometry(), pa = new Float32Array(COUNT * 3), pb = new Float32Array(COUNT * 3), rnd = new Float32Array(COUNT * 4), edge = new Float32Array(COUNT * 2);
  for (let i = 0; i < COUNT; i++) {
    const c = i % PER, l = i / PER | 0, a = A[c % A.length], b = B[c % B.length], z = .95 - l * .38, glow = l ? .3 - l * .035 : 1;
    pa.set([a[0], a[1] + .35, z], i * 3); pb.set([b[0], b[1] + .35, z * .7], i * 3);
    rnd.set([Math.random(), Math.random(), Math.random(), Math.floor(Math.random() * 7)], i * 4);
    edge.set([c < A.length ? glow * (a[2] ? 1 : .55) : 0, c < B.length ? glow * (b[2] ? 1 : .6) : 0], i * 2);
  }
  nameGeo.setAttribute('position', new BufferAttribute(pa, 3)); nameGeo.setAttribute('aB', new BufferAttribute(pb, 3)); nameGeo.setAttribute('aR', new BufferAttribute(rnd, 4)); nameGeo.setAttribute('aE', new BufferAttribute(edge, 2));
  const nameMat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uT: time, uPx: { value: 900 }, uTex: { value: glyphTex }, uForm: { value: 0 }, uSwap: { value: 0 }, uHold: { value: 0 }, uPass: { value: 0 }, uMouse: { value: new Vector3(0, -99, 0) } },
    vertexShader: `attribute vec3 aB;attribute vec4 aR;attribute vec2 aE;uniform float uT,uPx,uForm,uSwap,uHold,uPass;uniform vec3 uMouse;varying float vG,vA;
      void main(){
        vec3 p=mix(position,aB,uSwap);float e=mix(aE.x,aE.y,uSwap);vec3 d=aR.xyz*2.-1.;
        float f=clamp(uForm*1.7-aR.x*.7,0.,1.);f=1.-pow(1.-f,3.);
        vec3 far=vec3(d.x*46.,abs(d.y)*22.-6.,d.z*30.);p=mix(far,p,f);
        float tw=uT*.9+aR.y*40.;p+=vec3(sin(tw),cos(tw*1.2),sin(tw*.8))*.018;
        vec3 m=p-uMouse;m.z*=.45;float r=length(m);p+=normalize(m+.001)*exp(-r*r*.32)*1.5*(.4+aR.z)*f;
        vec3 q=normalize(vec3(p.x*.12,p.y*.1-.2,d.z)+d*.7);p+=q*uHold*(5.+aR.y*15.);
        p.xy+=normalize(p.xy-vec2(0.,3.)+d.xy*1.5)*uPass*(3.+aR.x*9.);p.z+=d.z*uPass*9.;
        vec4 v=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;
        float s=mix(.36,.235,uSwap);gl_PointSize=max(1.4,s*uPx*projectionMatrix[1][1]*.5/-v.z);
        float blink=step(.985,fract(aR.y*17.+uT*.11));
        vA=e*(.8+aR.z*.3+blink)*smoothstep(1.,6.,-v.z)*f;vG=floor(mod(aR.w+floor(uT*.35+aR.x*9.),7.));
      }`,
    fragmentShader: `uniform sampler2D uTex;varying float vG,vA;void main(){vec2 c=vec2(mod(vG,4.),floor(vG/4.));float a=texture2D(uTex,(c+gl_PointCoord)/vec2(4.,2.)).a;if(a*vA<.01)discard;gl_FragColor=vec4(vec3(1.)*a*vA,1.);
      #include <colorspace_fragment>
    }`
  });
  const name = new Points(nameGeo, nameMat); name.frustumCulled = false; name.onBeforeRender = pointSize(nameMat); scene.add(name);

  /* ---------- the ring behind the name: a gate ---------- */
  const ringMat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uT: time, uOn: { value: 0 } },
    vertexShader: 'varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 vP;uniform float uOn,uT;void main(){float r=length(vP),a=atan(vP.y,vP.x),d=abs(r-10.);
      float s=smoothstep(0.,.12,uOn*1.13-abs(mod(a+4.71239,6.28319)-3.14159)/3.14159);
      float side=.62+.38*sin(a*2.+uT*.25);float g=smoothstep(.09,.02,d)*1.6+exp(-d*2.6)*.34*side+exp(-d*.55)*.085*side;
      gl_FragColor=vec4(vec3(1.)*g*s*smoothstep(30.,16.,r),1.);
      #include <colorspace_fragment>
    }`
  });
  const ring = new Mesh(new PlaneGeometry(64, 64), ringMat); scene.add(ring);

  /* ---------- project screens ---------- */
  const loader = new TextureLoader();
  let SH = 10;
  const shapes = { face: null, halo: null };
  const shape = h => {
    SH = h; shapes.face?.dispose(); shapes.halo?.dispose();
    shapes.face = new PlaneGeometry(SW, SH, 40, 1); const p = shapes.face.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getX(i) ** 2 * .016);
    shapes.halo = new PlaneGeometry(SW * 3.2, SH + 26); shapes.face.computeBoundingSphere();
    for (const s of screens) { s.face.geometry = shapes.face; s.halo.geometry = shapes.halo; s.u.uH.value = SH / 2; }
  };
  // Phones get the phone version of each site, larger screens the desktop one, big or very sharp screens a double-size one.
  // Pictures load as they come near and are let go again after. The old picture stays up until a sharper one is ready.
  const drop = s => { s.src = null; s.u.uHas.value = 0; s.u.uMap.value?.dispose(); s.u.uMap.value = null; };
  const show = s => {
    if (s.src === s.want) return; if (!s.want) { drop(s); return; }
    const src = s.src = s.want;
    loader.load(src, t => {
      if (s.src !== src) { t.dispose(); return; }
      t.colorSpace = SRGBColorSpace; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = Math.min(finger ? 8 : 16, renderer.capabilities.getMaxAnisotropy()); renderer.initTexture(t);
      const old = s.u.uMap.value; s.u.uMap.value = t; s.u.uHas.value = 1; old?.dispose(); wake();
    }, undefined, () => { if (src === s.pic.big) s.sharp = s.pic.src; });
  };
  /* A looping clip that plays by itself while its screen is in view. If the browser refuses to play it, the still picture stays. */
  const holdBtn = document.querySelector('#hold'); let held = false;
  holdBtn.addEventListener('click', () => { held = !held; holdBtn.textContent = held ? 'Play gallery' : 'Pause gallery'; wake(); });
  const clip = (s, q) => {
    if (!s.film) {
      const v = document.createElement('video'), tex = new VideoTexture(v); s.film = { q, tex, video: v, busy: false, refused: 0 };
      v.muted = v.loop = v.playsInline = true; v.preload = 'auto'; tex.colorSpace = SRGBColorSpace; tex.generateMipmaps = true; tex.minFilter = LinearMipmapLinearFilter; tex.anisotropy = 4;
      v.addEventListener('playing', () => { if (s.film?.video !== v) return; s.u.uFilm.value = tex; s.u.uVid.value = 1; s.u.uPlay.value = 1; holdBtn.hidden = false; wake(); });
      v.src = q.clip;
    }
    const f = s.film, v = f.video, on = s.seen && !held && shown;
    if (!on) { if (!v.paused) v.pause(); } else if (v.paused && !f.busy && f.refused < 3) { f.busy = true; v.play().then(() => { f.busy = false; }, () => { f.busy = false; f.refused++; }); }
  };
  /* A banner that plays as you scroll: numbered pictures, drawn one at a time over the top of the still one. */
  const reel = s => {
    const q = s.pic.reel, near = q && !calm && s.near;
    if (s.film && (!near || s.film.q !== q)) { s.film.tex.dispose(); s.film.stop = true; if (s.film.video) { s.film.video.pause(); s.film.video.removeAttribute('src'); s.film.video.load(); holdBtn.hidden = true; } s.film = null; s.u.uFilm.value = null; s.u.uPlay.value = s.u.uVid.value = 0; }
    if (!near) return;
    if (q.clip) { clip(s, q); return; }
    if (!s.film) {
      const c = document.createElement('canvas'), f = s.film = { q, g: null, tex: null, pics: [], at: -1, stop: false };
      c.width = q.w; c.height = q.h; f.g = c.getContext('2d', { alpha: false }); f.tex = new CanvasTexture(c); f.tex.colorSpace = SRGBColorSpace; f.tex.minFilter = LinearMipmapLinearFilter; f.tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      // Every eighth picture first, then the ones between, so scrolling works almost at once.
      const order = []; for (const step of [8, 4, 2, 1]) for (let i = 0; i < q.n; i += step) if (!order.includes(i)) order.push(i);
      const next = () => { if (f.stop || !order.length) return; const i = order.shift(), im = new Image(); im.onload = () => { f.pics[i] = im; f.at = -1; wake(); next(); }; im.onerror = next; im.src = `${q.path}${String(i).padStart(2, '0')}.webp`; };
      for (let i = 0; i < 6; i++) next();
    }
    const f = s.film, to = Math.round(s.play * (q.n - 1)); if (f.at === to) return;
    let best = -1; for (let d = 0; d < q.n && best < 0; d++) best = f.pics[to - d] ? to - d : f.pics[to + d] ? to + d : -1;
    if (best < 0) return;
    f.at = to; if (f.drawn === best) return; f.drawn = best; f.g.drawImage(f.pics[best], 0, 0, q.w, q.h); f.tex.needsUpdate = true; s.u.uFilm.value = f.tex; s.u.uPlay.value = 1;
  };
  const screens = [...document.querySelectorAll('.proj')].map((el, i) => {
    const img = el.querySelector('img'), phone = el.querySelector('source'), u = { uMap: { value: null }, uOn: { value: 0 }, uScroll: { value: 0 }, uWin: { value: 1 }, uHas: { value: 0 }, uDim: { value: 1 }, uH: { value: 5 }, uBar: { value: 0 }, uAt: { value: 0 }, uFilm: { value: null }, uPlay: { value: 0 }, uVid: { value: 0 }, uTop: { value: 1 }, uT: time };
    const pics = [img, phone].map(e => {
      const [path, n, w, h] = (e.dataset.reel || '').split(' '), [clip, cw, ch] = (e.dataset.clip || '').split(' ');
      return { src: e.getAttribute('src') || e.getAttribute('srcset'), big: e.dataset.big, wide: +e.getAttribute('width'), ratio: e.getAttribute('height') / e.getAttribute('width'), reel: path ? { path, n: +n, w: +w, h: +h } : clip ? { clip, w: +cw, h: +ch } : null };
    });
    const vs = 'varying vec2 vUv;varying vec2 vP;void main(){vUv=uv;vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
    const face = new Mesh(undefined, new ShaderMaterial({
      uniforms: u, side: 2, vertexShader: vs,
      fragmentShader: `uniform sampler2D uMap,uFilm;uniform float uOn,uScroll,uWin,uHas,uDim,uH,uBar,uAt,uPlay,uVid,uTop;varying vec2 vUv,vP;
        // Reading a slightly sharper copy keeps small text crisp on the slanted screen.
        vec3 pic(vec2 t){vec3 a=texture2D(uMap,t,-.6).rgb,b=texture2D(uFilm,vec2(t.x,(t.y-1.+uTop)/uTop),-.6).rgb;if(uVid>.5)b=mix(b/12.92,pow((b+.055)/1.055,vec3(2.4)),step(.04045,b));return uPlay>.5&&t.y>1.-uTop?b:a;}
        void main(){vec2 uv=vUv;if(!gl_FrontFacing)uv.x=1.-uv.x;vec2 t=vec2(uv.x,1.-uWin+uv.y*uWin-uScroll*(1.-uWin));
        float open=smoothstep(0.,1.,uOn),line=abs(uv.y-.5)*2.,wide=abs(uv.x-.5)*2.;
        float m=step(line,max(.008,open*open*1.02))*step(wide,min(1.02,uOn*3.));
        vec3 c=uHas>.5?pic(t):vec3(.02);c=mix(vec3(1.),c,smoothstep(.15,.75,uOn));
        c*=gl_FrontFacing?1.:.12;vec2 e=vec2(8.,uH)-abs(vP);
        // scroll bar, so it is clear there is more to see
        if(uWin<.99&&gl_FrontFacing){float len=uH-.35,th=max(uWin*len,.7),y=vP.y-(len-th)*(1.-2.*uAt);vec2 q=vec2(abs(vP.x-7.76),max(abs(y)-th+.1,0.));float k=length(q);
          c=mix(c,vec3(0.),(1.-smoothstep(.09,.14,k))*.5*uBar);c=mix(c,vec3(.92),(1.-smoothstep(.045,.075,k))*uBar);}
        float b=1.-smoothstep(.0,.07,min(e.x,e.y));c=mix(c,vec3(.16),b*.6);
        gl_FragColor=vec4(c*m*uDim,1.);
        #include <colorspace_fragment>
      }`
    }));
    // Light the screen throws into the haze, coloured by the picture itself.
    const halo = new Mesh(undefined, new ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: AdditiveBlending, vertexShader: vs,
      fragmentShader: `uniform sampler2D uMap;uniform float uOn,uScroll,uWin,uHas,uDim,uH;varying vec2 vUv,vP;
        void main(){vec2 q=max(abs(vP)-vec2(7.4,uH-.6),0.);float d=length(q);vec2 s=.5+.36*vP/(vec2(9.,uH+1.)+abs(vP)*.55);s.y=1.-uWin+s.y*uWin-uScroll*(1.-uWin);
        vec3 c=uHas>.5?(textureLod(uMap,s,7.).rgb+textureLod(uMap,mix(s,vec2(.5),.5),8.).rgb)*.5:vec3(0.);float mx=max(c.r,max(c.g,c.b)),av=dot(c,vec3(.3333));c=max(c+(c-av)*1.2,0.)*(.34/(mx+.1));
        vec2 edge=1.-smoothstep(vec2(.55),vec2(1.),abs(vUv-.5)*2.);
        float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
        gl_FragColor=vec4(c*(exp(-d*.55)*.42+exp(-d*.17)*.17)*edge.x*edge.y*smoothstep(-uH-.7,-uH+6.5,vP.y)*smoothstep(.3,1.,uOn)*uDim+(n-.5)/700.,1.);
        #include <colorspace_fragment>
      }`
    }));
    halo.position.z = -.5; halo.renderOrder = -1;
    const g = new Group(); g.add(halo, face); scene.add(g);
    return { el, cap: el.querySelector('.cap'), h2: el.querySelector('h2'), g, u, face, halo, pics, side: i % 2 ? -1 : 1, src: null, want: null, near: false, film: null, play: 0, drift: 0, reel: 0, over: 0, pad: 0, pos: 0 };
  });

  /* ---------- 230 lanterns, one per person ---------- */
  const LN = 230, lp = new Float32Array(LN * 3), lr = new Float32Array(LN * 2);
  for (let i = 0; i < LN; i++) { const a = i * 2.39996, r = Math.sqrt((i + .5) / LN); lp.set([Math.cos(a) * r * 44 + (Math.random() - .5) * 3, .5, -Math.sin(a) * r * 40 + (Math.random() - .5) * 3], i * 3); lr.set([Math.random(), Math.random()], i * 2); }
  const lg = new BufferGeometry(); lg.setAttribute('position', new BufferAttribute(lp, 3)); lg.setAttribute('aR', new BufferAttribute(lr, 2));
  const lanMat = new ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending, uniforms: { uT: time, uPx: { value: 900 }, uRise: { value: 0 }, uLit: { value: 0 }, uHold: { value: 0 }, uDim: { value: 1 } },
    vertexShader: `attribute vec2 aR;uniform float uT,uPx,uRise,uLit,uHold;varying float vA;varying float vW;
      void main(){vec3 p=position;float k=smoothstep(aR.x*.45,aR.x*.45+.55,uRise);
      p.y+=sin(uT*.8+aR.x*30.)*.07*(1.-k)+k*k*(14.+aR.y*46.);p.x+=sin(uT*.25+aR.y*20.)*(.25+k*2.5);p.z+=k*(aR.x-.5)*26.;
      vec3 v0=normalize(vec3(p.x,0.,p.z)+.01);p+=v0*uHold*(4.+aR.x*8.);p.y+=uHold*aR.y*5.;
      vec4 v=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=min(uPx*.35,2.5*uPx*projectionMatrix[1][1]*.5/-v.z);
      vA=smoothstep(aR.y*.7,aR.y*.7+.3,uLit)*(.8+.2*sin(uT*(1.5+aR.x*2.)+aR.y*50.))*smoothstep(1.5,8.,-v.z);vW=aR.x;}`,
    fragmentShader: `uniform float uDim;varying float vA,vW;void main(){vec2 q=gl_PointCoord-.5;q.y*=.82;float r=length(q)*2.;if(r>1.)discard;
      vec2 l=gl_PointCoord-.5;float wd=.05-l.y*.16;vec2 b=vec2(abs(l.x)-wd,abs(l.y)-.075);float body=(1.-smoothstep(-.012,.012,max(b.x,b.y)))*(.32+.68*smoothstep(-.1,.08,l.y))*(1.-.25*smoothstep(.2,1.,abs(l.x)/wd));
      vec3 warm=mix(vec3(1.,.42,.1),vec3(1.,.66,.3),vW);float g=pow(1.-r,3.2);
      gl_FragColor=vec4((warm*g*.34+mix(warm,vec3(1.,.88,.62),smoothstep(-.02,.08,l.y)*.8)*body)*vA*uDim,1.);
      #include <colorspace_fragment>
    }`
  });
  const lanterns = new Points(lg, lanMat); lanterns.frustumCulled = false; lanterns.onBeforeRender = pointSize(lanMat); scene.add(lanterns);

  /* ---------- dust: gives speed something to act on ---------- */
  const DN = 2600, dp = new Float32Array(DN * 3); for (let i = 0; i < DN * 3; i++) dp[i] = Math.random();
  const dg = new BufferGeometry(); dg.setAttribute('position', new BufferAttribute(dp, 3));
  const dustMat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uT: time, uPx: { value: 900 }, uC: { value: new Vector3() }, uV: { value: 0 } },
    vertexShader: `uniform float uT,uPx,uV;uniform vec3 uC;varying float vA;void main(){vec3 b=vec3(80.,26.,110.);vec3 p=position*b+vec3(uT*.25,sin(uT*.2+position.x*40.)*.5,0.);
      p.xz=mod(p.xz-uC.xz+b.xz*.5,b.xz)-b.xz*.5+uC.xz;vec4 v=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=clamp(.05*uPx*projectionMatrix[1][1]*.5/-v.z,1.,5.);vA=(.16+uV*.5)*smoothstep(60.,15.,-v.z)*smoothstep(.5,3.,-v.z)*(.3+fract(position.x*91.));}`,
    fragmentShader: `varying float vA;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vec3(vA*(1.-r*r)),1.);
      #include <colorspace_fragment>
    }`
  });
  const dust = new Points(dg, dustMat); dust.frustumCulled = false; dust.onBeforeRender = pointSize(dustMat); scene.add(dust);

  /* ---------- camera stops, one for each section of the page ---------- */
  const heroCap = document.querySelector('.hero .cap'), sections = [...document.querySelectorAll('.stop')], stops = [];
  let tall = false, lanternZ = 0, talkZ = 0, ih = 0, marks = [], seen = null;
  const look = (p, t) => new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(p, t, new Vector3(0, 1, 0)));
  function layout() {
    const was = seen;
    vw = root.clientWidth; vh = ih = innerHeight; tall = vw / vh < .95;
    if (tall && canvas.clientHeight) vh = canvas.clientHeight;
    resize(); camera.aspect = vw / vh;
    const tanV = Math.tan(22.5 * Math.PI / 180), tanH = tanV * camera.aspect;
    stops.length = 0;
    const dn = NAMEW / (2 * tanH * (tall ? .92 : .74)), p0 = new Vector3(0, tall ? 3.2 : 1.7, dn + 1);
    stops.push({ p: p0, q: look(p0, new Vector3(0, tall ? 3.6 : 4.1, 0)), sx: 0, sy: tall ? .1 : .075, fov: 45 });
    ring.position.set(0, 5.2, -15);
    // On a phone the screen fills the room between the menu and the words.
    const top = 84, words = tall ? Math.min(...screens.map(s => s.h2.offsetTop)) : 0, wide = vw * .93, short = !tall && vh < 520;
    const ratio = tall ? clamp((words - top - 34) / wide, .6, 1.12) : .625; if (!shapes.face || Math.abs(SH - SW * ratio) > .01) shape(SW * ratio);
    const d = Math.max(SW / (2 * tanH * (tall ? .93 : .53)), tall ? 0 : SH / (2 * tanV * (short ? .68 : .74))), gap = d * 1.15 + 9; let z = -22 - d * Math.cos(YAW);
    for (const s of screens) {
      const x = s.side * (d * Math.sin(YAW) + 3); s.g.position.set(x, SH / 2 + .7, z); s.g.rotation.y = -s.side * YAW;
      const n = new Vector3(-s.side * Math.sin(YAW - .16), 0, Math.cos(YAW - .16)), c = new Vector3(x, SH / 2 + .4, z), p = c.clone().addScaledVector(n, d); p.y = SH * .34;
      stops.push({ p, q: look(p, c), sx: tall ? 0 : .185, sy: tall ? .5 - (top + wide * ratio / 2) / vh : short ? -.06 : 0, fov: 45 }); z -= gap;
      // One picture length of page scroll, so the site inside the screen moves with the finger.
      const pic = s.pics[tall && vw < 600 ? 1 : 0], px = SW / d / (2 * tanV) * vh; s.pic = pic; s.sharp = pic.big && px * sharp() > pic.wide * 1.05 ? pic.big : pic.src; s.u.uWin.value = Math.min(1, ratio / pic.ratio);
      s.shown = px * Math.max(0, pic.ratio - ratio); s.over = tall ? Math.min(s.shown, vh * 1.2) : s.shown * .65; s.pull = s.over / (s.shown || 1);
      // A banner holds still while it plays, then the rest of that site scrolls.
      const tip = pic.reel ? pic.reel.h / pic.reel.w : 0; s.u.uTop.value = tip ? tip / pic.ratio : 1; s.drift = tip ? clamp((tip - ratio) / (pic.ratio - ratio)) : 0; s.reel = tip && !calm ? vh * (pic.reel.clip ? .6 : tall ? 1.8 : 2.4) : 0; s.over += s.reel; s.pad = vh * .1; s.el.style.height = `calc(100svh + ${Math.round(s.over + s.pad * 2)}px)`;
    }
    lanternZ = z - 34; lanterns.position.set(0, 0, lanternZ);
    const w = new Vector3(0, 5.5, lanternZ + 40); stops.push({ p: w, q: look(w, new Vector3(0, 1.5, lanternZ)), sx: 0, sy: tall ? -.1 : -.13, fov: 45 });
    const k = new Vector3(0, 3, lanternZ + 26); stops.push({ p: k, q: look(k, new Vector3(0, 24, lanternZ - 20)), sx: 0, sy: 0, fov: 50 });
    talkZ = lanternZ - 40 - dn; const c = new Vector3(0, tall ? 3.2 : 2.1, talkZ + dn * 1.02);
    stops.push({ p: c, q: look(c, new Vector3(0, tall ? 2 : 2.6, talkZ)), sx: 0, sy: tall ? .16 : .1, fov: 45 });
    measure();
    // Keep the reader at the same place when the phone is turned.
    if (was) { const [a, b] = marks[was.i], n = marks[was.i + 1], f = was.u - was.i; scrollTo({ top: f && n ? b + f * (n[0] - b) : a + was.inner * (b - a), behavior: 'instant' }); }
    wake();
  }
  const measure = () => { marks = sections.map(s => { const t = s.offsetTop, b = t + s.offsetHeight - innerHeight; return [t, Math.max(t, b)]; }); };
  // Scroll position becomes a place on the path. While a section is pinned the camera stays with it.
  function place() {
    const y = scrollY; let i = 0; while (i < marks.length - 1 && y >= marks[i + 1][0]) i++;
    const [a, b] = marks[i], next = marks[i + 1];
    if (y <= b || !next) return { u: i, inner: b > a ? clamp((y - a) / (b - a)) : 0, i };
    return { u: i + clamp((y - b) / (next[0] - b)), inner: 1, i };
  }

  /* ---------- input ---------- */
  const ptr = new Vector2(0, 0), sm = new Vector2(0, 0), ray = new Raycaster(), ground = new Plane(new Vector3(0, 1, 0), 0), hit = new Vector3();
  let moved = false, hold = 0, holding = false, touch = 0, lastTouch = 0;
  addEventListener('pointermove', e => { moved = true; ptr.set(e.clientX / vw * 2 - 1, 1 - e.clientY / vh * 2); touch = Math.min(.5, touch + .03); wake();
    if (drag) { const dy = drag.y - e.clientY, k = drag.s.pull; scrollBy({ top: dy * k, behavior: 'instant' }); fling = mix(fling, dy * k * 60, .4); drag.y = e.clientY; }
    else if (e.pointerType === 'mouse') root.classList.toggle('grab', !!over(e));
  }, { passive: true });
  // With a mouse the site inside the screen can also be dragged.
  let drag = null, fling = 0;
  const over = e => { const s = screens[Math.round(u) - 1]; if (!s || !s.shown || Math.abs(u - Math.round(u)) > .2 || e.target.closest('a,button,dialog,header')) return null; ray.setFromCamera(ptr, camera); return ray.intersectObject(s.face, false).length ? s : null; };
  addEventListener('mousedown', e => { if (drag) e.preventDefault(); });
  addEventListener('pointerdown', e => { fling = 0; if (e.button || e.target.closest('a,button,input,textarea,label,dialog')) return; ptr.set(e.clientX / vw * 2 - 1, 1 - e.clientY / vh * 2); const s = e.pointerType === 'mouse' && over(e); if (s) { drag = { s, y: e.clientY }; root.classList.add('dragging'); return; } holding = true; touch = .8; wake(); });
  ['pointerup', 'pointercancel', 'blur'].forEach(n => addEventListener(n, () => { holding = false; if (drag) { drag = null; root.classList.remove('dragging'); wake(); } }));
  addEventListener('scroll', () => wake(), { passive: true });

  /* ---------- frame ---------- */
  // The middle value of 40 frames, so one hiccup while a picture loads does not blur the whole site.
  const pace = t => {
    if (times.push(t) < 40) return;
    const mid = times.sort((a, b) => a - b)[20]; times = [];
    late = mid > .024 ? late + 1 : 0; quick = mid < .0185 ? quick + 1 : 0;
    // Each time a level turns out too heavy, wait longer before trying it again.
    if (late > 1 && level < LEVELS.length - 1) { level++; late = 0; wait = Math.min(64, wait * 2); resize(); }
    else if (quick >= wait && level) { level--; quick = 0; resize(); }
  };
  let u = -1, inner = 0, vel = 0, raf = 0, late = 0, quick = 0, times = [], form = calm ? 1 : 0, shown = true;
  const timer = new Timer(), P = new Vector3(), Q = new Quaternion(), tilt = new Euler();
  function frame() {
    raf = 0; timer.update(); const real = timer.getDelta(), dt = Math.min(real, .2); time.value = calm ? 4 : timer.getElapsed();
    if (real < .2 && !calm) pace(real);
    if (fling && !drag) { scrollBy({ top: fling * dt, behavior: 'instant' }); fling *= Math.exp(-dt * 4); if (Math.abs(fling) < 8 || calm) fling = 0; }
    const at = place(); if (root.clientWidth === vw && (finger || innerHeight === ih)) seen = at;
    const target = calm ? Math.round(at.u) : at.u, first = u < 0;
    const e = first || calm ? 1 : 1 - Math.exp(-dt * 5.5), before = u; u = first ? target : mix(u, target, e); inner = first ? at.inner : mix(inner, at.inner, e);
    vel = mix(vel, dt ? Math.abs(u - before) / dt : 0, .12);
    const i = Math.min(stops.length - 2, Math.floor(u)), f = smooth(clamp(u - i)), a = stops[i], b = stops[i + 1], arc = Math.sin(f * Math.PI);
    sm.lerp(ptr, 1 - Math.exp(-dt * 3));
    P.lerpVectors(a.p, b.p, f); P.y += arc * (i === 0 ? 1.8 : -.9); Q.slerpQuaternions(a.q, b.q, f);
    const near = 1 - Math.min(1, Math.abs(u - Math.round(u)) * 2);
    if (!calm) { P.x += sm.x * .9; P.y += sm.y * .45; }
    if (P.y < .8) P.y = .8;
    camera.position.copy(P); camera.quaternion.copy(Q);
    if (!calm) camera.quaternion.multiply(new Quaternion().setFromEuler(tilt.set(sm.y * .012, -sm.x * .02, i > 0 && i < screens.length ? (i % 2 ? 1 : -1) * arc * .09 : 0)));
    camera.translateZ(-inner * (Math.round(u) < 1 ? 2 : .3) * near);
    camera.fov = mix(a.fov, b.fov, f) + arc * 11;
    // At the end the scene scrolls away with the page, so the form never sits on the words.
    const gone = clamp((scrollY - marks[marks.length - 1][0]) / vh, 0, 1.2);
    camera.setViewOffset(vw, vh, -mix(a.sx, b.sx, f) * vw, (mix(a.sy, b.sy, f) + gone) * vh, vw, vh);
    camera.updateMatrixWorld();

    form = Math.min(1, form + Math.min(real, .3) / 2.6);
    hold = mix(hold, holding ? 1 : 0, 1 - Math.exp(-dt * (holding ? 7 : 2.6)));
    const end = stops.length - 1, last = u > end - 1.2;
    const n = nameMat.uniforms; name.visible = u < 1.05 || last; name.position.z = last ? talkZ : 0; n.uSwap.value = last ? 1 : 0;
    n.uForm.value = last ? clamp((u - end + .75) / .75) : smooth(form); n.uPass.value = last ? 0 : smooth(clamp((u - .12) / .5)); n.uHold.value = hold;
    ray.setFromCamera(sm, camera); const o = ray.ray.origin, dir = ray.ray.direction, k = (name.position.z + .9 - o.z) / dir.z;
    n.uMouse.value.copy(k > 0 && moved && !calm ? hit.copy(dir).multiplyScalar(k).add(o).sub(name.position) : hit.set(0, -99, 0));
    heroCap.style.opacity = clamp(1 - (at.u + at.inner * .3 - .06) * 5);
    ring.visible = u < 1.3 || last; ring.position.z = last ? talkZ - 22 : -15; ringMat.uniforms.uOn.value = last ? clamp((u - end + .5) * 2) : clamp(form * 1.6 - .5);
    screens.forEach((s, j) => {
      const c = j + 1, away = u - c, far = Math.abs(target - c); if (far < 1.3) s.want = s.sharp; else if (far < 2.4) { if (!s.want || s.want !== s.sharp) s.want = s.pic.src; } else if (far > 2.6) s.want = null; if (far < 1.3) s.near = true; else if (far > 2) s.near = false; s.seen = Math.abs(away) < .85; if (!s.seen || !s.film) reel(s); show(s); s.cap.style.opacity = clamp(1.25 - Math.abs(at.u - c) * 3.2); s.g.visible = away > -2.6 && away < .9; if (!s.g.visible) { s.u.uOn.value = 0; return; }
      const on = away > -.62 ? 1 : .0; s.u.uOn.value = calm ? on : mix(s.u.uOn.value, on, 1 - Math.exp(-dt * (on ? 3.6 : 6)));
      const run = s.over + s.pad * 2, to = at.i > c ? 1 : at.i === c && s.over ? clamp((at.inner * run - s.pad) / s.over) : 0;
      s.pos = first || calm ? to : mix(s.pos, to, 1 - Math.exp(-dt * 16)); const cut = s.over ? s.reel / s.over : 0; s.play = cut ? clamp(s.pos / cut) : 0; s.u.uScroll.value = s.drift * s.play + (1 - s.drift) * (cut < 1 ? clamp((s.pos - cut) / (1 - cut)) : 0); s.u.uAt.value = s.pos; reel(s); s.u.uBar.value = clamp(1 - Math.abs(away) * 4);
      s.u.uDim.value = clamp(1 - (away - .35) * 2.2);
    });
    const wi = screens.length + 1; lanterns.visible = u > wi - 1.6;
    lanMat.uniforms.uLit.value = clamp((u - wi + .9) / .9); lanMat.uniforms.uRise.value = clamp((u - wi) * .8 + (u > wi + 1 ? (u - wi - 1) * .4 : 0)); lanMat.uniforms.uHold.value = hold; lanMat.uniforms.uDim.value = mix(1, tall ? .2 : .5, clamp(u - wi));
    dustMat.uniforms.uC.value.copy(camera.position); dustMat.uniforms.uV.value = calm ? 0 : clamp(vel);
    touch *= Math.exp(-dt * 1.6); ray.ray.intersectPlane(ground, hit) && wu.uTouch.value.set(hit.x, hit.z, calm ? 0 : touch * .22);
    wu.uCam.value.copy(camera.position); water.position.set(camera.position.x, 0, camera.position.z);
    renderer.render(scene, camera);
    if (first) root.classList.add('ready');
    if (!calm || Math.abs(u - target) > .001 || holding || fling || hold > .01 || form < 1) wake();
  }
  const wake = () => { if (!raf && shown) raf = requestAnimationFrame(frame); };
  document.addEventListener('visibilitychange', () => { shown = !document.hidden; if (!shown) screens.forEach(s => s.film?.video?.pause()); wake(); });
  canvas.addEventListener('webglcontextlost', () => { shown = false; screens.forEach(s => s.film?.video?.pause()); holdBtn.hidden = true; plain(); });
  let pend = 0; addEventListener('resize', () => { if ((tall || finger) && root.clientWidth === vw) { measure(); return; } clearTimeout(pend); pend = setTimeout(layout, 80); });
  new ResizeObserver(measure).observe(document.querySelector('main'));
  if (calm) screens.forEach(s => { const t = setInterval(() => { if (s.u.uHas.value) { clearInterval(t); wake(); } }, 200); });
  layout();
  // The page got longer, so a link straight to a section has to be followed again.
  const goal = location.hash.length > 1 && document.getElementById(location.hash.slice(1)); if (goal) goal.scrollIntoView({ behavior: 'instant' });
}
