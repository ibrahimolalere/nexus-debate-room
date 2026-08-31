/* Nexus Atmosphere — GhostCursor WebGL Ethereal Smoke Shader Background
 * Inspired by ReactBits / Kokonut UI GhostCursor component
 * Ethereal fluid smoke cursor trail with FBM turbulence, inertia & fade-out dynamics.
 */
(function () {
  if (document.getElementById('nxAtmosphere')) return;

  const root = document.createElement('div');
  root.id = 'nxAtmosphere';
  root.className = 'ghost-cursor';
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = `
    <div class="nx-atm-gradient-bg"></div>
  `;

  // Curated Dark Atmospheric Blurred Glass Palettes for Random Refresh
  const ATMOSPHERE_PALETTES = [
    {
      name: 'Deep Purple & Neon Violet',
      bg: '#080414',
      grad: 'radial-gradient(circle at 18% 18%, rgba(147, 51, 234, 0.48) 0%, transparent 60%), radial-gradient(circle at 82% 82%, rgba(88, 28, 135, 0.52) 0%, transparent 65%), linear-gradient(165deg, #070312 0%, #16082b 45%, #250d44 80%, #0c051a 100%)',
      aura1: 'rgba(168, 85, 247, 0.42)',
      aura2: 'rgba(99, 102, 241, 0.45)'
    },
    {
      name: 'Cosmic Indigo & Sky Bloom',
      bg: '#040914',
      grad: 'radial-gradient(circle at 20% 20%, rgba(3, 105, 161, 0.48) 0%, transparent 60%), radial-gradient(circle at 80% 80%, rgba(30, 58, 138, 0.55) 0%, transparent 65%), linear-gradient(165deg, #030712 0%, #0c1a36 45%, #172a54 80%, #060e20 100%)',
      aura1: 'rgba(14, 165, 233, 0.45)',
      aura2: 'rgba(124, 58, 237, 0.42)'
    },
    {
      name: 'Midnight Emerald & Teal Wash',
      bg: '#031412',
      grad: 'radial-gradient(circle at 25% 15%, rgba(13, 148, 136, 0.45) 0%, transparent 60%), radial-gradient(circle at 75% 85%, rgba(6, 78, 59, 0.55) 0%, transparent 65%), linear-gradient(165deg, #020f0d 0%, #092620 45%, #0f3d34 80%, #041411 100%)',
      aura1: 'rgba(45, 212, 191, 0.42)',
      aura2: 'rgba(59, 130, 246, 0.40)'
    },
    {
      name: 'Crimson Rose & Dark Violet',
      bg: '#14040a',
      grad: 'radial-gradient(circle at 20% 20%, rgba(225, 29, 72, 0.45) 0%, transparent 60%), radial-gradient(circle at 80% 80%, rgba(136, 19, 55, 0.55) 0%, transparent 65%), linear-gradient(165deg, #120308 0%, #290816 45%, #420d24 80%, #17040c 100%)',
      aura1: 'rgba(244, 63, 94, 0.42)',
      aura2: 'rgba(147, 51, 234, 0.42)'
    },
    {
      name: 'Electric Cyan & Royal Blue',
      bg: '#050a18',
      grad: 'radial-gradient(circle at 15% 25%, rgba(14, 165, 233, 0.45) 0%, transparent 60%), radial-gradient(circle at 85% 75%, rgba(37, 99, 235, 0.52) 0%, transparent 65%), linear-gradient(165deg, #040814 0%, #0e1c3a 45%, #182e5c 80%, #060c1b 100%)',
      aura1: 'rgba(56, 189, 248, 0.45)',
      aura2: 'rgba(168, 85, 247, 0.38)'
    }
  ];

  // Light mode: soft but clearly visible color blooms (sky / violet / rose / teal)
  const ATMOSPHERE_PALETTES_LIGHT = [
    {
      name: 'Sky & Lavender',
      bg: '#e8f1fc',
      grad: 'radial-gradient(circle at 14% 18%, rgba(56, 189, 248, 0.58) 0%, transparent 48%), radial-gradient(circle at 86% 14%, rgba(167, 139, 250, 0.5) 0%, transparent 46%), radial-gradient(circle at 72% 78%, rgba(244, 114, 182, 0.36) 0%, transparent 50%), linear-gradient(145deg, #dbeafe 0%, #ede9fe 45%, #fce7f3 100%)',
      aura1: 'rgba(56, 189, 248, 0.55)',
      aura2: 'rgba(167, 139, 250, 0.48)'
    },
    {
      name: 'Mint & Cyan',
      bg: '#e8f7f4',
      grad: 'radial-gradient(circle at 20% 20%, rgba(45, 212, 191, 0.5) 0%, transparent 50%), radial-gradient(circle at 80% 75%, rgba(56, 189, 248, 0.48) 0%, transparent 48%), radial-gradient(circle at 50% 40%, rgba(125, 211, 252, 0.32) 0%, transparent 55%), linear-gradient(145deg, #ecfeff 0%, #d1fae5 50%, #e0f2fe 100%)',
      aura1: 'rgba(45, 212, 191, 0.5)',
      aura2: 'rgba(14, 165, 233, 0.45)'
    },
    {
      name: 'Rose & Soft Violet',
      bg: '#f5eefc',
      grad: 'radial-gradient(circle at 18% 22%, rgba(244, 114, 182, 0.48) 0%, transparent 48%), radial-gradient(circle at 82% 78%, rgba(167, 139, 250, 0.5) 0%, transparent 48%), radial-gradient(circle at 55% 30%, rgba(251, 207, 232, 0.55) 0%, transparent 50%), linear-gradient(145deg, #fdf2f8 0%, #f3e8ff 50%, #eff6ff 100%)',
      aura1: 'rgba(244, 114, 182, 0.5)',
      aura2: 'rgba(139, 92, 246, 0.45)'
    }
  ];

  function isLightMode() {
    return document.documentElement.getAttribute('data-theme') === 'light';
  }

  function applyRandomPalette() {
    try {
      const list = isLightMode() ? ATMOSPHERE_PALETTES_LIGHT : ATMOSPHERE_PALETTES;
      const palette = list[Math.floor(Math.random() * list.length)];
      const docEl = document.documentElement;
      docEl.style.setProperty('--nx-atm-bg', palette.bg);
      docEl.style.setProperty('--nx-atm-grad', palette.grad);
      docEl.style.setProperty('--nx-atm-aura1', palette.aura1);
      docEl.style.setProperty('--nx-atm-aura2', palette.aura2);
    } catch (e) {}
  }
  applyRandomPalette();

  // Re-roll light/dark atmosphere when theme toggles
  try {
    new MutationObserver(() => applyRandomPalette()).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
  } catch (e) {}

  function mount() {
    const host = document.body || document.documentElement;
    if (document.getElementById('nxAtmosphere')) return;
    host.prepend(root);
  }
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount);

  // Mouse trail smoke animation disabled per user request


  function initGhostCursor(container) {
    const THREE = window.THREE;
    if (!THREE) return;

    function isLightMode() {
      return document.documentElement.getAttribute('data-theme') === 'light';
    }

    const darkColorHex = '#0e14af';  // Deep royal indigo/blue for dark mode
    const lightColorHex = '#0284c7'; // Vibrant sky blue for light mode

    const config = {
      trailLength: 32,
      inertia: 0.5,
      brightness: 2.0,
      edgeIntensity: 0.0,
      fadeDelayMs: 1000,
      fadeDurationMs: 1500,
      mixBlendMode: 'screen'
    };

    const maxTrail = Math.max(1, Math.floor(config.trailLength));
    const trailBuf = Array.from({ length: maxTrail }, () => new THREE.Vector2(0.5, 0.5));
    let head = 0;

    const baseVertexShader = `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position, 1.0);
      }
    `;

    const fragmentShader = `
      precision highp float;

      uniform float iTime;
      uniform vec3  iResolution;
      uniform vec2  iMouse;
      uniform vec2  iPrevMouse[MAX_TRAIL_LENGTH];
      uniform float iOpacity;
      uniform float iScale;
      uniform vec3  iBaseColor;
      uniform float iBrightness;
      uniform float iEdgeIntensity;
      varying vec2  vUv;

      float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7))) * 43758.5453123); }
      float noise(vec2 p){
        vec2 i = floor(p), f = fract(p);
        f *= f * (3. - 2. * f);
        return mix(mix(hash(i + vec2(0.,0.)), hash(i + vec2(1.,0.)), f.x),
                   mix(hash(i + vec2(0.,1.)), hash(i + vec2(1.,1.)), f.x), f.y);
      }
      float fbm(vec2 p){
        float v = 0.0;
        float a = 0.5;
        mat2 m = mat2(cos(0.5), sin(0.5), -sin(0.5), cos(0.5));
        for(int i=0;i<5;i++){
          v += a * noise(p);
          p = m * p * 2.0;
          a *= 0.5;
        }
        return v;
      }
      vec3 tint1(vec3 base){ return mix(base, vec3(1.0), 0.15); }
      vec3 tint2(vec3 base){ return mix(base, vec3(0.8, 0.9, 1.0), 0.25); }

      vec4 blob(vec2 p, vec2 mousePos, float intensity, float activity) {
        vec2 q = vec2(fbm(p * iScale + iTime * 0.1), fbm(p * iScale + vec2(5.2,1.3) + iTime * 0.1));
        vec2 r = vec2(fbm(p * iScale + q * 1.5 + iTime * 0.15), fbm(p * iScale + q * 1.5 + vec2(8.3,2.8) + iTime * 0.15));

        float smoke = fbm(p * iScale + r * 0.8);
        float radius = 0.5 + 0.3 * (1.0 / iScale);
        float distFactor = 1.0 - smoothstep(0.0, radius * activity, length(p - mousePos));
        float alpha = pow(smoke, 2.5) * distFactor;

        vec3 c1 = tint1(iBaseColor);
        vec3 c2 = tint2(iBaseColor);
        vec3 color = mix(c1, c2, sin(iTime * 0.5) * 0.5 + 0.5);

        return vec4(color * alpha * intensity, alpha * intensity);
      }

      void main() {
        vec2 uv = (gl_FragCoord.xy / iResolution.xy * 2.0 - 1.0) * vec2(iResolution.x / iResolution.y, 1.0);
        vec2 mouse = (iMouse * 2.0 - 1.0) * vec2(iResolution.x / iResolution.y, 1.0);

        vec3 colorAcc = vec3(0.0);
        float alphaAcc = 0.0;

        vec4 b = blob(uv, mouse, 1.0, iOpacity);
        colorAcc += b.rgb;
        alphaAcc += b.a;

        for (int i = 0; i < MAX_TRAIL_LENGTH; i++) {
          vec2 pm = (iPrevMouse[i] * 2.0 - 1.0) * vec2(iResolution.x / iResolution.y, 1.0);
          float t = 1.0 - float(i) / float(MAX_TRAIL_LENGTH);
          t = pow(t, 2.0);
          if (t > 0.01) {
            vec4 bt = blob(uv, pm, t * 0.8, iOpacity);
            colorAcc += bt.rgb;
            alphaAcc += bt.a;
          }
        }

        colorAcc *= iBrightness;

        vec2 uv01 = gl_FragCoord.xy / iResolution.xy;
        float edgeDist = min(min(uv01.x, 1.0 - uv01.x), min(uv01.y, 1.0 - uv01.y));
        float distFromEdge = clamp(edgeDist * 2.0, 0.0, 1.0);
        float k = clamp(iEdgeIntensity, 0.0, 1.0);
        float edgeMask = mix(1.0 - k, 1.0, distFromEdge);

        float outAlpha = clamp(alphaAcc * iOpacity * edgeMask, 0.0, 1.0);
        gl_FragColor = vec4(colorAcc, outAlpha);
      }
    `;

    const canvas = document.createElement('canvas');
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance'
    });
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.position = 'absolute';
    renderer.domElement.style.inset = '0';
    renderer.domElement.style.pointerEvents = 'none';
    renderer.domElement.style.mixBlendMode = config.mixBlendMode;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    container.appendChild(renderer.domElement);

    const initialColor = new THREE.Color(isLightMode() ? lightColorHex : darkColorHex);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const geom = new THREE.PlaneGeometry(2, 2);

    const material = new THREE.ShaderMaterial({
      defines: { MAX_TRAIL_LENGTH: maxTrail },
      uniforms: {
        iTime: { value: 0 },
        iResolution: { value: new THREE.Vector3(window.innerWidth * dpr, window.innerHeight * dpr, 1) },
        iMouse: { value: new THREE.Vector2(0.5, 0.5) },
        iPrevMouse: { value: trailBuf.map(v => v.clone()) },
        iOpacity: { value: 1.0 },
        iScale: { value: 1.0 },
        iBaseColor: { value: new THREE.Vector3(initialColor.r, initialColor.g, initialColor.b) },
        iBrightness: { value: config.brightness },
        iEdgeIntensity: { value: config.edgeIntensity }
      },
      vertexShader: baseVertexShader,
      fragmentShader,
      transparent: true,
      depthTest: false,
      depthWrite: false
    });

    const mesh = new THREE.Mesh(geom, material);
    scene.add(mesh);

    function calculateScale() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const base = 600;
      const current = Math.min(Math.max(1, w), Math.max(1, h));
      return Math.max(0.5, Math.min(2.0, current / base));
    }

    const setSize = () => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      renderer.setSize(w, h, false);
      const curDPR = renderer.getPixelRatio();
      const wpx = Math.max(1, Math.floor(w * curDPR));
      const hpx = Math.max(1, Math.floor(h * curDPR));
      material.uniforms.iResolution.value.set(wpx, hpx, 1);
      material.uniforms.iScale.value = calculateScale();
    };
    setSize();
    window.addEventListener('resize', setSize);

    const currentMouse = new THREE.Vector2(0.5, 0.5);
    const velocity = new THREE.Vector2(0, 0);
    let fadeOpacity = 1.0;
    let lastMoveTime = performance.now();
    let pointerActive = false;

    const onPointerMove = (e) => {
      const x = Math.min(Math.max(e.clientX / window.innerWidth, 0), 1);
      const y = Math.min(Math.max(1 - (e.clientY / window.innerHeight), 0), 1);
      currentMouse.set(x, y);
      pointerActive = true;
      lastMoveTime = performance.now();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('touchmove', (e) => {
      if (e.touches.length === 1) {
        onPointerMove(e.touches[0]);
      }
    }, { passive: true });

    // Dynamic light/dark mode color observer
    const themeObserver = new MutationObserver(() => {
      const c = new THREE.Color(isLightMode() ? lightColorHex : darkColorHex);
      material.uniforms.iBaseColor.value.set(c.r, c.g, c.b);
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    const startTime = performance.now();
    let animateId;

    function loop() {
      animateId = requestAnimationFrame(loop);
      if (document.hidden) return;

      const now = performance.now();
      const t = (now - startTime) / 1000;

      if (pointerActive) {
        velocity.set(
          currentMouse.x - material.uniforms.iMouse.value.x,
          currentMouse.y - material.uniforms.iMouse.value.y
        );
        material.uniforms.iMouse.value.copy(currentMouse);
        fadeOpacity = 1.0;
      } else {
        velocity.multiplyScalar(config.inertia);
        if (velocity.lengthSq() > 1e-6) {
          material.uniforms.iMouse.value.add(velocity);
        }
        const dt = now - lastMoveTime;
        if (dt > config.fadeDelayMs) {
          const k = Math.min(1, (dt - config.fadeDelayMs) / config.fadeDurationMs);
          fadeOpacity = Math.max(0, 1 - k);
        }
      }

      const N = trailBuf.length;
      head = (head + 1) % N;
      trailBuf[head].copy(material.uniforms.iMouse.value);
      const arr = material.uniforms.iPrevMouse.value;
      for (let i = 0; i < N; i++) {
        const srcIdx = (head - i + N) % N;
        arr[i].copy(trailBuf[srcIdx]);
      }

      material.uniforms.iOpacity.value = fadeOpacity;
      material.uniforms.iTime.value = t;

      renderer.render(scene, camera);
    }

    loop();
  }
})();
