import { useEffect, useRef } from 'react';
import {
  WebGLRenderer, Scene, Camera, Mesh, PlaneGeometry, ShaderMaterial, TextureLoader, Vector2, LinearFilter,
  NoColorSpace, LinearSRGBColorSpace,
} from 'three';

/**
 * Location Finds wallpaper, drawn with three.js: the hero photo fills the
 * page background with gentle mouse parallax, a slow "breathing" zoom that
 * deepens as you scroll, and a warm light sweep across the gold doors.
 *
 * Only decoration: a CSS copy of the photo sits underneath, so the page looks
 * the same when WebGL is unavailable, and with reduced motion a single still
 * frame is drawn.
 */

const PHOTO_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const PHOTO_FRAGMENT = /* glsl */ `
  uniform sampler2D uTex;
  uniform vec2 uRes;
  uniform vec2 uImg;
  uniform vec2 uMouse;
  uniform float uTime;
  uniform float uScroll;
  varying vec2 vUv;

  // background-size: cover
  vec2 cover(vec2 uv) {
    float rs = uRes.x / uRes.y;
    float ri = uImg.x / uImg.y;
    vec2 scale = rs > ri ? vec2(1.0, ri / rs) : vec2(rs / ri, 1.0);
    return (uv - 0.5) * scale + 0.5;
  }

  void main() {
    float zoom = 1.07 + 0.012 * sin(uTime * 0.18) + uScroll * 0.08;
    vec2 uv = (cover(vUv) - 0.5) / zoom + 0.5;
    uv += uMouse * vec2(0.014, 0.01);
    vec3 col = texture2D(uTex, uv).rgb;

    // Warm, soft grade to sit with the cream palette.
    col = mix(col, col * vec3(1.05, 1.0, 0.93), 0.6);

    // A slow band of light gliding across, like a glint on the gold doors.
    float band = vUv.x * 0.85 + vUv.y * 0.35 - mod(uTime * 0.045, 2.6) + 0.7;
    col += vec3(1.0, 0.86, 0.62) * exp(-band * band * 55.0) * 0.12;

    // Gentle vignette.
    float v = smoothstep(1.15, 0.35, length((vUv - 0.5) * vec2(1.1, 1.3)));
    col *= mix(0.72, 1.0, v);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export default function LocationWallpaper({ src }) {
  const hostRef = useRef(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    let renderer;
    try {
      renderer = new WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'low-power' });
    } catch {
      return undefined; // no WebGL: the CSS photo underneath stays
    }
    // The photo's sRGB values are passed straight through.
    renderer.outputColorSpace = LinearSRGBColorSpace;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    const canvas = renderer.domElement;
    canvas.className = 'lf-wallpaper__canvas';
    host.appendChild(canvas);

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scene = new Scene();
    const camera = new Camera();

    const photoUniforms = {
      uTex: { value: null },
      uRes: { value: new Vector2(1, 1) },
      uImg: { value: new Vector2(1248, 832) },
      uMouse: { value: new Vector2() },
      uTime: { value: 0 },
      uScroll: { value: 0 },
    };
    const photo = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({ uniforms: photoUniforms, vertexShader: PHOTO_VERTEX, fragmentShader: PHOTO_FRAGMENT, depthTest: false }),
    );
    scene.add(photo);

    let ready = false;
    const draw = () => { if (ready) renderer.render(scene, camera); };

    const resize = () => {
      const { width, height } = host.getBoundingClientRect();
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      photoUniforms.uRes.value.set(width, height);
      draw();
    };

    const texture = new TextureLoader().load(src, (tex) => {
      photoUniforms.uImg.value.set(tex.image.width, tex.image.height);
      ready = true;
      resize();
      host.classList.add('lf-wallpaper--live');
    });
    texture.colorSpace = NoColorSpace;
    texture.minFilter = LinearFilter;
    texture.generateMipmaps = false;
    photoUniforms.uTex.value = texture;

    const target = new Vector2();
    const onPointer = (e) => {
      const rect = host.getBoundingClientRect();
      target.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -(((e.clientY - rect.top) / rect.height) * 2 - 1));
    };
    const onLeave = () => target.set(0, 0);
    const scrollProgress = () => Math.min(1, Math.max(0, window.scrollY / window.innerHeight));

    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    let frame = 0;
    const start = performance.now();
    const tick = (now) => {
      frame = requestAnimationFrame(tick);
      if (document.hidden || !ready) return;
      photoUniforms.uTime.value = (now - start) / 1000;
      photoUniforms.uMouse.value.lerp(target, 0.05);
      photoUniforms.uScroll.value += (scrollProgress() - photoUniforms.uScroll.value) * 0.08;
      draw();
    };

    if (reduceMotion) {
      window.addEventListener('scroll', draw, { passive: true });
    } else {
      window.addEventListener('pointermove', onPointer, { passive: true });
      document.addEventListener('pointerleave', onLeave);
      frame = requestAnimationFrame(tick);
    }

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('scroll', draw);
      photo.geometry.dispose();
      photo.material.dispose();
      texture.dispose();
      renderer.dispose();
      canvas.remove();
    };
  }, [src]);

  return <div className="lf-wallpaper__scene" ref={hostRef} />;
}
