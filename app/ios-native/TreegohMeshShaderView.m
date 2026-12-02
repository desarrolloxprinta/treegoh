//
//  TreegohMeshShaderView.m
//  Treegoh Dynamic Fluid Mesh & Film Grain Metal Shader (iOS Native)
//
//  Implementa en Apple Metal (GPU 100% nativo) el shader orgánico fBm domain-warped
//  con grano cinematográfico y viñeta suave, con interpolación fluida de los 5 colores
//  vinculados en tiempo real al ciclo circadiano y al clima exterior.
//

#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import <Metal/Metal.h>
#import <MetalKit/MetalKit.h>
#import <simd/simd.h>
#import <React/RCTViewManager.h>
#import <React/RCTComponent.h>

typedef struct {
  simd_float4 c0;
  simd_float4 c1;
  simd_float4 c2;
  simd_float4 c3;
  simd_float4 c4;
  simd_float4 resolutionAndTime;   // x: width, y: height, z: time, w: shape (md)
  simd_float4 paramsA;             // x: scale, y: warp, z: grain, w: grainSize
  simd_float4 paramsB;             // x: intensity, y: vignette, z: contrast, w: seed
} TreegohMeshUniforms;

static NSString *const kTreegohMeshMetalShaderSource = @""
"#include <metal_stdlib>\n"
"using namespace metal;\n"
"\n"
"struct VertexOut {\n"
"  float4 position [[position]];\n"
"};\n"
"\n"
"struct Uniforms {\n"
"  float4 c0;\n"
"  float4 c1;\n"
"  float4 c2;\n"
"  float4 c3;\n"
"  float4 c4;\n"
"  float4 resolutionAndTime;\n"
"  float4 paramsA;\n"
"  float4 paramsB;\n"
"};\n"
"\n"
"inline float glSmoothstep(float e0, float e1, float x) {\n"
"  float t = clamp((x - e0) / (e1 - e0), 0.0f, 1.0f);\n"
"  return t * t * (3.0f - 2.0f * t);\n"
"}\n"
"\n"
"inline float hash21(float2 p) {\n"
"  p = fract(p * float2(123.34f, 456.21f));\n"
"  p += dot(p, p + 45.32f);\n"
"  return fract(p.x * p.y);\n"
"}\n"
"\n"
"inline float valueNoise(float2 p) {\n"
"  float2 i = floor(p);\n"
"  float2 f = fract(p);\n"
"  float2 u = f * f * (3.0f - 2.0f * f);\n"
"  float a = hash21(i);\n"
"  float b = hash21(i + float2(1.0f, 0.0f));\n"
"  float c = hash21(i + float2(0.0f, 1.0f));\n"
"  float d = hash21(i + float2(1.0f, 1.0f));\n"
"  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);\n"
"}\n"
"\n"
"inline float hashGrain(float2 p) {\n"
"  float3 p3 = fract(float3(p.x, p.y, p.x) * 0.1031f);\n"
"  p3 += dot(p3, p3.yzx + 33.33f);\n"
"  return fract((p3.x + p3.y) * p3.z);\n"
"}\n"
"\n"
"inline float fbm(float2 p) {\n"
"  float v = 0.0f;\n"
"  float a = 0.5f;\n"
"  for (int i = 0; i < 4; i++) {\n"
"    v += a * valueNoise(p);\n"
"    p = float2(1.6f * p.x - 1.2f * p.y, 1.2f * p.x + 1.6f * p.y);\n"
"    a *= 0.5f;\n"
"  }\n"
"  return v;\n"
"}\n"
"\n"
"vertex VertexOut treegohMeshVertex(uint vid [[vertex_id]]) {\n"
"  float2 positions[3] = {\n"
"    float2(-1.0f, -1.0f),\n"
"    float2( 3.0f, -1.0f),\n"
"    float2(-1.0f,  3.0f)\n"
"  };\n"
"  VertexOut out;\n"
"  out.position = float4(positions[vid], 0.0f, 1.0f);\n"
"  return out;\n"
"}\n"
"\n"
"fragment float4 treegohMeshFragment(VertexOut in [[stage_in]],\n"
"                                    constant Uniforms &u [[buffer(0)]]) {\n"
"  float2 r = max(u.resolutionAndTime.xy, float2(1.0f, 1.0f));\n"
"  float T = u.resolutionAndTime.z;\n"
"  float md = u.resolutionAndTime.w;\n"
"\n"
"  float sc = u.paramsA.x;\n"
"  float wp = u.paramsA.y;\n"
"  float gr = u.paramsA.z;\n"
"  float gs = max(u.paramsA.w, 0.5f);\n"
"\n"
"  float it = u.paramsB.x;\n"
"  float vg = u.paramsB.y;\n"
"  float ct = u.paramsB.z;\n"
"  float sd = u.paramsB.w;\n"
"\n"
"  // Coordenada estilo WebGL (y=0 abajo) con flip fx=1, fy=1 del preset Gradient Lab\n"
"  float2 FC = float2(in.position.x, r.y - in.position.y);\n"
"  float mn = min(r.x, r.y);\n"
"  float asp = r.x / r.y;\n"
"  float2 s0 = (FC - 0.5f * r) / mn;\n"
"  float2 p = s0 * float2(-1.0f, -1.0f);\n"
"  float2 uv = p * mn / r + 0.5f;\n"
"\n"
"  float2 q = p * sc + sd;\n"
"  float2 w = float2(fbm(q + float2(0.0f, T * 0.07f)),\n"
"                    fbm(q + float2(5.2f, 1.3f) - T * 0.05f));\n"
"  float2 z = float2(fbm(q + wp * w + float2(1.7f, 9.2f) + T * 0.09f),\n"
"                    fbm(q + wp * w + float2(8.3f, 2.8f) - T * 0.06f));\n"
"  float f = fbm(q + wp * z);\n"
"\n"
"  float m = 0.0f;\n"
"  if (md < 1.5f) {\n"
"    float y = uv.y - 0.5f + 0.18f * sin(uv.x * 3.0f + T * 0.25f + f * 3.0f) + (f - 0.5f) * 0.45f;\n"
"    m = exp(-pow(y * 3.2f, 2.0f)) * 1.15f + 0.35f * exp(-pow((y + 0.28f) * 5.0f, 2.0f));\n"
"  } else if (md < 3.5f) {\n"
"    m = 0.55f + 0.45f * f;\n"
"  } else {\n"
"    // Shape 5 (Gradient Lab preset: nube orgánica radial con domain warping)\n"
"    float2 o = (uv - 0.5f) * float2(asp, 1.0f);\n"
"    m = glSmoothstep(0.78f, 0.0f, length(o) + (0.45f - f) * 0.6f);\n"
"  }\n"
"\n"
"  m = clamp(m * it, 0.0f, 1.5f);\n"
"\n"
"  float3 c0 = u.c0.xyz;\n"
"  float3 c1 = u.c1.xyz;\n"
"  float3 c2 = u.c2.xyz;\n"
"  float3 c3 = u.c3.xyz;\n"
"  float3 c4 = u.c4.xyz;\n"
"\n"
"  float3 tint = mix(c1, c2, glSmoothstep(0.20f, 0.80f, z.x));\n"
"  tint = mix(tint, c3, glSmoothstep(0.45f, 0.95f, z.y));\n"
"  float3 col = mix(c0, tint, clamp(m, 0.0f, 1.0f));\n"
"  col = mix(col, c4, glSmoothstep(0.55f, 1.0f, clamp(m, 0.0f, 1.0f) * f * 1.25f) * 0.85f);\n"
"  col += tint * max(m - 1.0f, 0.0f) * 0.5f;\n"
"  col = pow(max(col, float3(0.0f)), float3(ct));\n"
"\n"
"  // Viñeta orgánica suave\n"
"  float2 vv = uv - 0.5f;\n"
"  vv.x *= min(asp, 1.0f);\n"
"  col *= 1.0f - vg * pow(length(vv) * 1.4f, 2.0f);\n"
"\n"
"  // Grano fílmico sutil en vivo\n"
"  float2 gp = floor(FC / gs) + floor(fract(T * 8.0f) * 64.0f) * float2(17.0f, 43.0f);\n"
"  float g = (hashGrain(gp) + hashGrain(gp + float2(53.0f, 97.0f)) - 1.0f) * 0.75f;\n"
"  float lum = dot(col, float3(0.299f, 0.587f, 0.114f));\n"
"  col += g * gr * (1.0f - 0.4f * lum);\n"
"\n"
"  return float4(clamp(col, 0.0f, 1.0f), 1.0f);\n"
"}\n";

static simd_float4 TreegohColorFromHexString(NSString *hex, simd_float4 fallback) {
  if (![hex isKindOfClass:[NSString class]] || hex.length < 6) {
    return fallback;
  }
  NSString *clean = [hex stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
  if ([clean hasPrefix:@"#"]) {
    clean = [clean substringFromIndex:1];
  }
  if (clean.length != 6) {
    return fallback;
  }
  unsigned int rgb = 0;
  NSScanner *scanner = [NSScanner scannerWithString:clean];
  if (![scanner scanHexInt:&rgb]) {
    return fallback;
  }
  float r = ((rgb >> 16) & 0xFF) / 255.0f;
  float g = ((rgb >> 8) & 0xFF) / 255.0f;
  float b = (rgb & 0xFF) / 255.0f;
  return simd_make_float4(r, g, b, 1.0f);
}

@interface TreegohMeshCanvasView : MTKView <MTKViewDelegate>

@property (nonatomic, strong, nullable) id<MTLCommandQueue> commandQueue;
@property (nonatomic, strong, nullable) id<MTLRenderPipelineState> pipelineState;
@property (nonatomic, assign) CFTimeInterval lastDrawTime;
@property (nonatomic, assign) float shaderTime;
@property (nonatomic, assign) BOOL userPaused;
@property (nonatomic, assign) BOOL appInBackground;

@property (nonatomic, assign) float speed;
@property (nonatomic, assign) float scale;
@property (nonatomic, assign) float warp;
@property (nonatomic, assign) float grain;
@property (nonatomic, assign) float grainSize;
@property (nonatomic, assign) float intensity;
@property (nonatomic, assign) float vignette;
@property (nonatomic, assign) float contrast;
@property (nonatomic, assign) float seed;
@property (nonatomic, assign) float shape;
@property (nonatomic, copy, nullable) RCTDirectEventBlock onFirstFrame;

- (void)applyHexColors:(NSArray<NSString *> *)hexColors;
- (void)updatePauseState;
- (void)updatePauseStateWithWindow:(UIWindow * _Nullable)targetWindow;

@end

@implementation TreegohMeshCanvasView {
  simd_float4 _currentColors[5];
  simd_float4 _targetColors[5];
  BOOL _hasInitializedColors;
  BOOL _hasRenderedFirstFrame;
  BOOL _hasNotifiedFirstFrame;
}

- (instancetype)initWithFrame:(CGRect)frame {
  id<MTLDevice> device = MTLCreateSystemDefaultDevice();
  self = [super initWithFrame:frame device:device];
  if (self) {
    self.userInteractionEnabled = NO;
    self.opaque = YES;
    self.framebufferOnly = YES;
    self.colorPixelFormat = MTLPixelFormatBGRA8Unorm;
    self.preferredFramesPerSecond = 30;
    // Renderizado a 1x puntos lógicos: 9x menos carga GPU y grano fílmico nítido
    self.contentScaleFactor = 1.0;
    self.autoResizeDrawable = YES;
    self.enableSetNeedsDisplay = NO;

    _speed = 0.55f;
    _scale = 1.1f;
    _warp = 1.6f;
    _grain = 0.09f;
    _grainSize = 1.0f;
    _intensity = 1.35f;
    _vignette = 0.35f;
    _contrast = 1.0f;
    _seed = 1.3f;
    _shape = 5.0f;
    _shaderTime = 224.625f;
    _lastDrawTime = CACurrentMediaTime();

    simd_float4 defaults[5] = {
      simd_make_float4(0.17f, 0.27f, 0.35f, 1.0f),
      simd_make_float4(0.34f, 0.50f, 0.56f, 1.0f),
      simd_make_float4(0.52f, 0.66f, 0.65f, 1.0f),
      simd_make_float4(0.66f, 0.78f, 0.73f, 1.0f),
      simd_make_float4(0.74f, 0.82f, 0.76f, 1.0f),
    };
    for (int i = 0; i < 5; i++) {
      _currentColors[i] = defaults[i];
      _targetColors[i] = defaults[i];
    }

    if (device) {
      [self setupMetalWithDevice:device];
    }
    self.delegate = self;

    [[NSNotificationCenter defaultCenter] addObserver:self
                                             selector:@selector(onAppResignActive)
                                                 name:UIApplicationWillResignActiveNotification
                                               object:nil];
    [[NSNotificationCenter defaultCenter] addObserver:self
                                             selector:@selector(onAppBecomeActive)
                                                 name:UIApplicationDidBecomeActiveNotification
                                               object:nil];
  }
  return self;
}

- (void)dealloc {
  [[NSNotificationCenter defaultCenter] removeObserver:self];
}

- (void)onAppResignActive {
  self.appInBackground = YES;
  [self updatePauseState];
}

- (void)onAppBecomeActive {
  self.appInBackground = NO;
  self.lastDrawTime = CACurrentMediaTime();
  [self updatePauseState];
}

- (void)willMoveToWindow:(UIWindow *)newWindow {
  [super willMoveToWindow:newWindow];
  // IMPORTANTE: En willMoveToWindow:, self.window aún es el valor anterior (nil al montar).
  // Debemos evaluar newWindow en lugar de self.window para no dejar el MTKView pausado al arrancar.
  [self updatePauseStateWithWindow:newWindow];
}

- (void)didMoveToWindow {
  [super didMoveToWindow];
  [self updatePauseStateWithWindow:self.window];
  if (self.window != nil && !self.paused && self.bounds.size.width > 1.0 && self.bounds.size.height > 1.0) {
    [self draw];
  }
}

- (void)layoutSubviews {
  [super layoutSubviews];
  if (self.window != nil && self.bounds.size.width > 1.0 && self.bounds.size.height > 1.0) {
    [self updatePauseStateWithWindow:self.window];
    if (!_hasRenderedFirstFrame && !self.paused) {
      [self draw];
    }
  }
}

- (void)updatePauseState {
  [self updatePauseStateWithWindow:self.window];
}

- (void)updatePauseStateWithWindow:(UIWindow * _Nullable)targetWindow {
  BOOL shouldPause = self.userPaused || self.appInBackground || (targetWindow == nil);
  self.paused = shouldPause;
  if (!shouldPause) {
    self.lastDrawTime = CACurrentMediaTime();
  }
}

- (void)setupMetalWithDevice:(id<MTLDevice>)device {
  static id<MTLRenderPipelineState> sSharedPipeline = nil;
  static id<MTLCommandQueue> sSharedCommandQueue = nil;
  static id<MTLDevice> sPipelineDevice = nil;

  if (sSharedCommandQueue && sPipelineDevice == device) {
    self.commandQueue = sSharedCommandQueue;
  } else {
    sSharedCommandQueue = [device newCommandQueue];
    self.commandQueue = sSharedCommandQueue;
  }

  if (sSharedPipeline && sPipelineDevice == device) {
    self.pipelineState = sSharedPipeline;
    return;
  }

  NSError *libError = nil;
  id<MTLLibrary> library = [device newLibraryWithSource:kTreegohMeshMetalShaderSource
                                                options:nil
                                                  error:&libError];
  if (!library || libError) {
    return;
  }

  id<MTLFunction> vertFunc = [library newFunctionWithName:@"treegohMeshVertex"];
  id<MTLFunction> fragFunc = [library newFunctionWithName:@"treegohMeshFragment"];
  if (!vertFunc || !fragFunc) {
    return;
  }

  MTLRenderPipelineDescriptor *desc = [[MTLRenderPipelineDescriptor alloc] init];
  desc.vertexFunction = vertFunc;
  desc.fragmentFunction = fragFunc;
  desc.colorAttachments[0].pixelFormat = self.colorPixelFormat;

  NSError *pipeError = nil;
  id<MTLRenderPipelineState> pipeline = [device newRenderPipelineStateWithDescriptor:desc error:&pipeError];
  if (pipeline && !pipeError) {
    sSharedPipeline = pipeline;
    sPipelineDevice = device;
    self.pipelineState = pipeline;
  }
}

- (void)applyHexColors:(NSArray<NSString *> *)hexColors {
  if (![hexColors isKindOfClass:[NSArray class]] || hexColors.count == 0) {
    return;
  }
  for (int i = 0; i < 5; i++) {
    NSUInteger idx = (NSUInteger)MIN(i, (int)hexColors.count - 1);
    simd_float4 parsed = TreegohColorFromHexString(hexColors[idx], _targetColors[i]);
    _targetColors[i] = parsed;
    if (!_hasInitializedColors) {
      _currentColors[i] = parsed;
    }
  }
  _hasInitializedColors = YES;
  if (!_hasRenderedFirstFrame && self.window != nil && !self.paused &&
      self.bounds.size.width > 1.0 && self.bounds.size.height > 1.0) {
    [self draw];
  }
}

- (void)mtkView:(MTKView *)view drawableSizeWillChange:(CGSize)size {
  if (!_hasRenderedFirstFrame && size.width > 1.0 && size.height > 1.0 && self.window != nil && !self.paused) {
    [self draw];
  }
}

- (void)drawInMTKView:(MTKView *)view {
  if (self.appInBackground || !self.pipelineState || !self.commandQueue) {
    return;
  }

  id<CAMetalDrawable> drawable = view.currentDrawable;
  MTLRenderPassDescriptor *passDesc = view.currentRenderPassDescriptor;
  if (!drawable || !passDesc) {
    return;
  }

  CFTimeInterval now = CACurrentMediaTime();
  float dt = (float)MIN(0.08, MAX(0.001, now - self.lastDrawTime));
  self.lastDrawTime = now;
  self.shaderTime += dt * self.speed;

  // Transición suave entre paletas cuando cambia la hora o el clima
  float colorLerp = MIN(1.0f, dt * 1.8f);
  for (int i = 0; i < 5; i++) {
    _currentColors[i] = _currentColors[i] + (_targetColors[i] - _currentColors[i]) * colorLerp;
  }

  CGSize dSize = view.drawableSize;
  TreegohMeshUniforms uniforms;
  uniforms.c0 = _currentColors[0];
  uniforms.c1 = _currentColors[1];
  uniforms.c2 = _currentColors[2];
  uniforms.c3 = _currentColors[3];
  uniforms.c4 = _currentColors[4];
  uniforms.resolutionAndTime = simd_make_float4((float)MAX(1.0, dSize.width),
                                                (float)MAX(1.0, dSize.height),
                                                self.shaderTime,
                                                self.shape);
  uniforms.paramsA = simd_make_float4(self.scale, self.warp, self.grain, self.grainSize);
  uniforms.paramsB = simd_make_float4(self.intensity, self.vignette, self.contrast, self.seed);

  id<MTLCommandBuffer> cmdBuf = [self.commandQueue commandBuffer];
  id<MTLRenderCommandEncoder> encoder = [cmdBuf renderCommandEncoderWithDescriptor:passDesc];
  [encoder setRenderPipelineState:self.pipelineState];
  [encoder setFragmentBytes:&uniforms length:sizeof(TreegohMeshUniforms) atIndex:0];
  [encoder drawPrimitives:MTLPrimitiveTypeTriangle vertexStart:0 vertexCount:3];
  [encoder endEncoding];

  [cmdBuf presentDrawable:drawable];
  [cmdBuf commit];

  if (!_hasRenderedFirstFrame) {
    _hasRenderedFirstFrame = YES;
  }
  if (!_hasNotifiedFirstFrame && self.onFirstFrame != nil) {
    _hasNotifiedFirstFrame = YES;
    RCTDirectEventBlock cb = self.onFirstFrame;
    dispatch_async(dispatch_get_main_queue(), ^{
      cb(@{ @"ready": @YES });
    });
  }
}

@end

@interface TreegohMeshShaderViewManager : RCTViewManager
@end

@implementation TreegohMeshShaderViewManager

RCT_EXPORT_MODULE(TreegohMeshShaderView)

- (UIView *)view {
  return [[TreegohMeshCanvasView alloc] initWithFrame:CGRectZero];
}

RCT_CUSTOM_VIEW_PROPERTY(colors, NSArray, TreegohMeshCanvasView) {
  if ([json isKindOfClass:[NSArray class]]) {
    [view applyHexColors:json];
  }
}

RCT_CUSTOM_VIEW_PROPERTY(paused, BOOL, TreegohMeshCanvasView) {
  view.userPaused = json ? [json boolValue] : NO;
  [view updatePauseState];
}

RCT_EXPORT_VIEW_PROPERTY(onFirstFrame, RCTDirectEventBlock)

RCT_EXPORT_VIEW_PROPERTY(speed, float)
RCT_EXPORT_VIEW_PROPERTY(scale, float)
RCT_EXPORT_VIEW_PROPERTY(warp, float)
RCT_EXPORT_VIEW_PROPERTY(grain, float)
RCT_EXPORT_VIEW_PROPERTY(grainSize, float)
RCT_EXPORT_VIEW_PROPERTY(intensity, float)
RCT_EXPORT_VIEW_PROPERTY(vignette, float)
RCT_EXPORT_VIEW_PROPERTY(contrast, float)
RCT_EXPORT_VIEW_PROPERTY(seed, float)
RCT_EXPORT_VIEW_PROPERTY(shape, float)

@end
