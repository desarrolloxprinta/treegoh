/**
 * FluidMeshShaderCanvas.tsx — Shader Orgánico Fluid Mesh + Film Grain (Metal iOS Nativo + WebGL Web)
 *
 * Reproduce fielmente el shader fBm domain-warped de Gradient Lab adaptado dinámicamente
 * a la hora del día (fase circadiana) y el clima exterior en vivo:
 * - iOS nativo (TestFlight / Xcode): GPU Apple Metal (`TreegohMeshShaderView.m`) con lerp suave de colores.
 * - Web: HTML5 WebGL `<canvas>` con el mismo fragment shader GLSL.
 * - Expo Go / Android sin módulo nativo: devuelve `false` en `isHardwareMeshShaderAvailable()` para que
 *   `CircadianBackground` muestre su respaldo fluido con `LinearGradient` + `BlurView`.
 */

import React, { useEffect, useRef } from 'react';
import {
  Platform,
  StyleSheet,
  UIManager,
  requireNativeComponent,
  ViewStyle,
  StyleProp,
} from 'react-native';
import { DynamicMeshShaderConfig } from '../utils/circadianTheme';

interface NativeMeshShaderProps {
  style?: StyleProp<ViewStyle>;
  colors: string[];
  speed: number;
  scale: number;
  warp: number;
  grain: number;
  grainSize: number;
  intensity: number;
  vignette: number;
  contrast: number;
  seed: number;
  shape: number;
  paused: boolean;
  onFirstFrame?: () => void;
}

const NATIVE_VIEW_NAME = 'TreegohMeshShaderView';

let cachedNativeCheck: boolean | null = null;
let NativeMeshShaderView: React.ComponentType<NativeMeshShaderProps> | null = null;

function hasNativeMetalMeshView(): boolean {
  if (Platform.OS !== 'ios') return false;
  if (cachedNativeCheck !== null) return cachedNativeCheck;
  try {
    const config = (UIManager as any)?.getViewManagerConfig?.(NATIVE_VIEW_NAME);
    cachedNativeCheck = Boolean(config);
    if (cachedNativeCheck && !NativeMeshShaderView) {
      NativeMeshShaderView = requireNativeComponent<NativeMeshShaderProps>(NATIVE_VIEW_NAME);
    }
  } catch (_e) {
    cachedNativeCheck = false;
  }
  return cachedNativeCheck;
}

export function isHardwareMeshShaderAvailable(): boolean {
  if (Platform.OS === 'web') return true;
  return hasNativeMetalMeshView();
}

const WEBGL_FRAGMENT_SHADER = `precision highp float;
uniform vec2 r;
uniform float t;
uniform vec3 c0;
uniform vec3 c1;
uniform vec3 c2;
uniform vec3 c3;
uniform vec3 c4;
uniform float sc;
uniform float wp;
uniform float gr;
uniform float gs;
uniform float it;
uniform float md;
uniform float sd;
uniform float vg;
uniform float ct;

float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y);}
float hg(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float fb(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<4;i++){v+=a*n(p);p=m*p;a*=.5;}return v;}

void main(){
  vec2 FC=gl_FragCoord.xy;
  float mn=min(r.x,r.y);
  float asp=r.x/r.y;
  vec2 s0=(FC-.5*r)/mn;
  vec2 p=s0*vec2(-1.,-1.);
  vec2 uv=p*mn/r+.5;
  float T=t;
  vec2 q=p*sc+sd;
  vec2 w=vec2(fb(q+vec2(0.,T*.07)),fb(q+vec2(5.2,1.3)-T*.05));
  vec2 z=vec2(fb(q+wp*w+vec2(1.7,9.2)+T*.09),fb(q+wp*w+vec2(8.3,2.8)-T*.06));
  float f=fb(q+wp*z);
  float m=0.;
  if(md<1.5){
    float y=uv.y-.5+.18*sin(uv.x*3.+T*.25+f*3.)+(f-.5)*.45;
    m=exp(-pow(y*3.2,2.))*1.15+.35*exp(-pow((y+.28)*5.,2.));
  } else if(md<3.5){
    m=.55+.45*f;
  } else {
    vec2 o=(uv-.5)*vec2(asp,1.);
    m=smoothstep(.78,0.,length(o)+(.45-f)*.6);
  }
  m=clamp(m*it,0.,1.5);
  vec3 tint=mix(c1,c2,smoothstep(.2,.8,z.x));
  tint=mix(tint,c3,smoothstep(.45,.95,z.y));
  vec3 col=mix(c0,tint,clamp(m,0.,1.));
  col=mix(col,c4,smoothstep(.55,1.,clamp(m,0.,1.)*f*1.25)*.85);
  col+=tint*max(m-1.,0.)*.5;
  col=pow(max(col,0.),vec3(ct));
  vec2 vv=uv-.5;
  vv.x*=min(asp,1.);
  col*=1.-vg*pow(length(vv)*1.4,2.);
  vec2 gp=floor(FC/max(gs,.5))+floor(fract(T*8.)*64.)*vec2(17.,43.);
  float g=(hg(gp)+hg(gp+vec2(53.,97.))-1.)*.75;
  float lum=dot(col,vec3(.299,.587,.114));
  col+=g*gr*(1.-.4*lum);
  gl_FragColor=vec4(clamp(col,0.,1.),1.);
}`;

const WEBGL_VERTEX_SHADER = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

function hexToFloatRgb(hex: string): [number, number, number] {
  const clean = (hex || '#2A4557').replace('#', '');
  if (clean.length !== 6) return [0.16, 0.27, 0.34];
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

interface FluidMeshShaderCanvasProps {
  config: DynamicMeshShaderConfig;
  paused?: boolean;
  onReady?: () => void;
}

const WebMeshCanvas: React.FC<FluidMeshShaderCanvasProps> = ({
  config,
  paused = false,
  onReady,
}) => {
  const canvasRef = useRef<any>(null);
  const configRef = useRef<DynamicMeshShaderConfig>(config);
  const pausedRef = useRef<boolean>(paused);
  const onReadyRef = useRef<(() => void) | undefined>(onReady);
  const notifiedReadyRef = useRef<boolean>(false);
  const resumeLoopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    pausedRef.current = paused;
    if (!paused) {
      resumeLoopRef.current?.();
    }
  }, [paused]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl', { premultipliedAlpha: false });
    if (!gl) return;

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };

    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, WEBGL_VERTEX_SHADER));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, WEBGL_FRAGMENT_SHADER));
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const u = (name: string) => gl.getUniformLocation(prog, name);
    const uC = [u('c0'), u('c1'), u('c2'), u('c3'), u('c4')];
    const uR = u('r');
    const uT = u('t');
    const uSc = u('sc');
    const uWp = u('wp');
    const uGr = u('gr');
    const uGs = u('gs');
    const uIt = u('it');
    const uMd = u('md');
    const uSd = u('sd');
    const uVg = u('vg');
    const uCt = u('ct');

    const currentColors = configRef.current.colors.map(hexToFloatRgb);
    let shaderTime = 224.625;
    let lastTs = performance.now();
    let lastDrawTs = 0;
    let rafId = 0;
    let isLoopRunning = false;

    const renderFrame = (now: number) => {
      if (pausedRef.current) {
        isLoopRunning = false;
        rafId = 0;
        return;
      }

      // Límite a ~30fps igual que Metal iOS para fluidez sin gasto innecesario en pantallas de 120Hz
      if (now - lastDrawTs < 32) {
        rafId = requestAnimationFrame(renderFrame);
        return;
      }
      lastDrawTs = now;

      const dt = Math.min(0.08, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const cfg = configRef.current;
      const w = Math.max(1, canvas.clientWidth || window.innerWidth);
      const h = Math.max(1, canvas.clientHeight || window.innerHeight);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      shaderTime += dt * cfg.speed;
      const lerp = Math.min(1, dt * 1.8);
      for (let i = 0; i < 5; i++) {
        const target = hexToFloatRgb(cfg.colors[i]);
        currentColors[i][0] += (target[0] - currentColors[i][0]) * lerp;
        currentColors[i][1] += (target[1] - currentColors[i][1]) * lerp;
        currentColors[i][2] += (target[2] - currentColors[i][2]) * lerp;
        gl.uniform3fv(uC[i], currentColors[i]);
      }

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uR, canvas.width, canvas.height);
      gl.uniform1f(uT, shaderTime);
      gl.uniform1f(uSc, cfg.scale);
      gl.uniform1f(uWp, cfg.warp);
      gl.uniform1f(uGr, cfg.grain);
      gl.uniform1f(uGs, cfg.grainSize);
      gl.uniform1f(uIt, cfg.intensity);
      gl.uniform1f(uMd, cfg.shape);
      gl.uniform1f(uSd, cfg.seed);
      gl.uniform1f(uVg, cfg.vignette);
      gl.uniform1f(uCt, cfg.contrast);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (!notifiedReadyRef.current) {
        notifiedReadyRef.current = true;
        onReadyRef.current?.();
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    const startLoop = () => {
      if (isLoopRunning || pausedRef.current) return;
      isLoopRunning = true;
      lastTs = performance.now();
      rafId = requestAnimationFrame(renderFrame);
    };

    resumeLoopRef.current = startLoop;
    startLoop();
    return () => {
      resumeLoopRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  return React.createElement('canvas', {
    ref: canvasRef,
    'aria-hidden': true,
    style: {
      position: 'absolute',
      inset: 0,
      width: '100%',
      height: '100%',
      display: 'block',
      pointerEvents: 'none',
    },
  });
};

export const FluidMeshShaderCanvas: React.FC<FluidMeshShaderCanvasProps> = React.memo(
  ({ config, paused = false, onReady }) => {
    const notifiedNativeRef = useRef<boolean>(false);
    const onReadyRef = useRef<(() => void) | undefined>(onReady);

    useEffect(() => {
      onReadyRef.current = onReady;
    }, [onReady]);

    useEffect(() => {
      if (Platform.OS === 'web') return;
      const timer = setTimeout(() => {
        if (!notifiedNativeRef.current) {
          notifiedNativeRef.current = true;
          onReadyRef.current?.();
        }
      }, 450);
      return () => clearTimeout(timer);
    }, []);

    const handleFirstFrame = () => {
      if (!notifiedNativeRef.current) {
        notifiedNativeRef.current = true;
        onReadyRef.current?.();
      }
    };

    if (Platform.OS === 'web') {
      return <WebMeshCanvas config={config} paused={paused} onReady={onReady} />;
    }

    if (hasNativeMetalMeshView() && NativeMeshShaderView) {
      return (
        <NativeMeshShaderView
          style={StyleSheet.absoluteFill}
          colors={config.colors}
          speed={config.speed}
          scale={config.scale}
          warp={config.warp}
          grain={config.grain}
          grainSize={config.grainSize}
          intensity={config.intensity}
          vignette={config.vignette}
          contrast={config.contrast}
          seed={config.seed}
          shape={config.shape}
          paused={paused}
          onFirstFrame={handleFirstFrame}
        />
      );
    }

    return null;
  }
);
