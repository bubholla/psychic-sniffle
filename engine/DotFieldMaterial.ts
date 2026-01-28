
import * as THREE from 'three';

export const DotFieldShader = {
  uniforms: {
    uTime: { value: 0 },
    uBaseColor: { value: new THREE.Color(0x4a148c) },
    uAccentColor: { value: new THREE.Color(0xff6f00) },
    uCameraPosition: { value: new THREE.Vector3() },
    uDotScale: { value: 250.0 }, // Higher scale = smaller, finer dots
    uDensity: { value: 0.8 },
    uBrightness: { value: 1.0 },
    uShimmerAmount: { value: 0.2 },
    uShimmerSpeed: { value: 1.5 },
    uFlickerStrength: { value: 0.0 },
    uFlickerSpeed: { value: 1.0 },
    uFlickerPhase: { value: 0.0 },
    uFlickerEnabled: { value: 0.0 },
    uTransitionProgress: { value: 0.0 },
    uTransitionDirection: { value: new THREE.Vector3(0, -1, 0) },
    uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    // Point Light Uniforms
    uHasPointLight: { value: 0.0 },
    uPointLightPos: { value: new THREE.Vector3() },
    uPointLightColor: { value: new THREE.Color(0xffffff) },
    uPointLightIntensity: { value: 1.0 },
    uPointLightRadius: { value: 10.0 },
  },
  vertexShader: `
    varying vec3 vWorldPosition;
    varying vec3 vNormal;
    varying vec2 vUv;
    varying vec3 vViewDir;

    uniform vec3 uCameraPosition;

    void main() {
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vWorldPosition = worldPos.xyz;
      vNormal = normalize(normalMatrix * normal);
      vUv = uv;
      vViewDir = normalize(uCameraPosition - worldPos.xyz);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform float uTime;
    uniform vec3 uBaseColor;
    uniform vec3 uAccentColor;
    uniform float uDotScale;
    uniform float uDensity;
    uniform float uBrightness;
    uniform float uShimmerAmount;
    uniform float uShimmerSpeed;
    uniform float uFlickerStrength;
    uniform float uFlickerSpeed;
    uniform float uFlickerPhase;
    uniform float uFlickerEnabled;
    uniform float uTransitionProgress;

    uniform float uHasPointLight;
    uniform vec3 uPointLightPos;
    uniform vec3 uPointLightColor;
    uniform float uPointLightIntensity;
    uniform float uPointLightRadius;

    varying vec3 vWorldPosition;
    varying vec3 vNormal;
    varying vec2 vUv;
    varying vec3 vViewDir;

    // --- Simplex Noise Functions (for organic patterns) ---
    vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec4 permute(vec4 x) { return mod289(((x*34.0)+1.0)*x); }
    vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

    float snoise(vec3 v) {
      const vec2 C = vec2(1.0/6.0, 1.0/3.0);
      const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
      vec3 i  = floor(v + dot(v, C.yyy));
      vec3 x0 = v - i + dot(i, C.xxx);
      vec3 g = step(x0.yzx, x0.xyz);
      vec3 l = 1.0 - g;
      vec3 i1 = min(g.xyz, l.zxy);
      vec3 i2 = max(g.xyz, l.zxy);
      vec3 x1 = x0 - i1 + C.xxx;
      vec3 x2 = x0 - i2 + C.yyy;
      vec3 x3 = x0 - D.yyy;
      i = mod289(i);
      vec4 p = permute( permute( permute( i.z + vec4(0.0, i1.z, i2.z, 1.0 )) + i.y + vec4(0.0, i1.y, i2.y, 1.0 )) + i.x + vec4(0.0, i1.x, i2.x, 1.0 ));
      float n_ = 0.142857142857;
      vec3 ns = n_ * D.wyz - D.xzx;
      vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
      vec4 x_ = floor(j * ns.z);
      vec4 y_ = floor(j - 7.0 * x_);
      vec4 x = x_ * ns.x + ns.yyyy;
      vec4 y = y_ * ns.x + ns.yyyy;
      vec4 h = 1.0 - abs(x) - abs(y);
      vec4 b0 = vec4(x.xy, y.xy);
      vec4 b1 = vec4(x.zw, y.zw);
      vec4 s0 = floor(b0)*2.0 + 1.0;
      vec4 s1 = floor(b1)*2.0 + 1.0;
      vec4 sh = -step(h, vec4(0.0));
      vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
      vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
      vec3 p0 = vec3(a0.xy,h.x);
      vec3 p1 = vec3(a0.zw,h.y);
      vec3 p2 = vec3(a1.xy,h.z);
      vec3 p3 = vec3(a1.zw,h.w);
      vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
      p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
      vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
      m = m * m;
      return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
    }
    // --- End Noise ---

    float hash(vec3 p) {
      p = fract(p * 0.3183099 + 0.1);
      p *= 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }

    void main() {
      float dotProduct = dot(vNormal, vViewDir);
      float fresnel = pow(1.0 - max(dotProduct, 0.0), 4.0);
      vec3 lightDir = normalize(vec3(0.5, 1.0, 0.5));
      float shading = max(dot(vNormal, lightDir), 0.0) * 0.6 + 0.4;
      vec3 sampledPos = vWorldPosition * uDotScale;
      float dotVal = hash(floor(sampledPos));
      float noise = (snoise(vWorldPosition * 2.0) + 1.0) * 0.5;
      
      // New density logic: Sparse in the middle, dense at the edges
      float baseThreshold = 1.0 - (uDensity * 0.05); // Very sparse
      float edgeThreshold = 1.0 - (uDensity * 1.0);  // Very dense
      float threshold = mix(baseThreshold, edgeThreshold, fresnel);
      threshold -= noise * 0.1; // Reduce noise influence
      
      float softness = 0.05;
      float dotIntensity = smoothstep(threshold - softness, threshold, dotVal);

      if (dotIntensity < 0.01) discard;

      // Gradient color logic for radiance
      float gradientFactor = shading * (0.5 + dotVal * 0.5);
      vec3 surfaceColor = mix(uBaseColor, uAccentColor, smoothstep(0.3, 0.8, gradientFactor));

      // --- Lighting Model ---
      float ambientBrightness = 0.35;
      vec3 lightContribution = vec3(0.0);

      if (uHasPointLight > 0.5) {
          vec3 lightVec = uPointLightPos - vWorldPosition;
          float dist = length(lightVec);
          
          if (dist < uPointLightRadius) {
              vec3 pointLightDir = normalize(lightVec);
              float attenuation = pow(1.0 - smoothstep(0.0, uPointLightRadius, dist), 2.0);
              float diffuse = max(dot(vNormal, pointLightDir), 0.0);
              lightContribution = surfaceColor * uPointLightColor * diffuse * attenuation * uPointLightIntensity;
          }
      }

      vec3 finalColor = surfaceColor * ambientBrightness + lightContribution;

      // --- Final Effects ---
      float shimmer = sin(uTime * uShimmerSpeed + dotVal * 10.0) * uShimmerAmount;
      float flicker = 0.0;
      if (uFlickerEnabled > 0.5) {
        flicker = sin(uTime * uFlickerSpeed + uFlickerPhase) * 0.5 + 0.5;
        flicker *= uFlickerStrength;
      }
      float fade = 1.0 - uTransitionProgress;
      float edgeBoost = 1.0 + fresnel * 2.5; // Increased boost for more radiant edges
      
      gl_FragColor = vec4(finalColor * (1.0 + shimmer + flicker) * fade * edgeBoost * uBrightness, dotIntensity);
    }
  `
};

export class DotFieldMaterial extends THREE.ShaderMaterial {
  constructor(params: any = {}) {
    const uniforms = THREE.UniformsUtils.clone(DotFieldShader.uniforms);
    if (params.uniforms) {
      for (const key in params.uniforms) {
        uniforms[key] = params.uniforms[key];
      }
    }
    const { uniforms: _, ...filteredParams } = params;

    super({
      uniforms,
      vertexShader: DotFieldShader.vertexShader,
      fragmentShader: DotFieldShader.fragmentShader,
      transparent: true,
      vertexColors: true,
      ...filteredParams
    });
  }
}
