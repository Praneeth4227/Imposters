import * as THREE from 'three';
export { drawDefaultFace, packInto, type Expr } from './faceDraw';

export interface FaceMaterial extends THREE.MeshPhysicalMaterial {
  userData: { uPacked: { value: number } };
}

/**
 * The face surface material. It is a normal lit PBR material (so the face picks up the
 * scene's lighting and shadows like the rest of the suit) whose albedo comes from either
 *   - a "packed" live face frame: colour in the left half, soft matte in the right half, or
 *   - the RGBA cartoon face canvas.
 * Alpha is feathered, so the face melts into whatever suit colour/pattern is underneath.
 */
export function makeFaceMaterial(): FaceMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.5, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }) as FaceMaterial;
  const uPacked = { value: 0 };
  mat.userData.uPacked = uPacked;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPacked = uPacked;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uPacked;')
      .replace(
        '#include <map_fragment>',
        `
        #ifdef USE_MAP
          vec2 fuv = vMapUv;
          float fm;
          vec3 fc;
          if (uPacked > 0.5) {
            fc = texture2D(map, vec2(clamp(fuv.x, 0.01, 0.99) * 0.5, fuv.y)).rgb;
            // the matte travels through the video codec as luma; undo the sRGB decode
            fm = pow(texture2D(map, vec2(0.5 + clamp(fuv.x, 0.01, 0.99) * 0.5, fuv.y)).g, 1.0 / 2.2);
            // a firm edge: video compression softens the matte, which let the white suit show through the face
            fm = smoothstep(0.18, 0.55, fm);
            // gentle grade so webcam footage sits in the candy-coloured world
            float l = dot(fc, vec3(0.299, 0.587, 0.114));
            fc = mix(vec3(l), fc, 1.12) * 1.04;
          } else {
            vec4 t = texture2D(map, fuv);
            fc = t.rgb; fm = t.a;
          }
          diffuseColor = vec4(fc, fm * opacity);
        #endif
        `,
      )
      // a touch of self-illumination keeps faces readable when the character turns from the sun
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * (uPacked > 0.5 ? 0.22 : 0.12);');
  };
  mat.customProgramCacheKey = () => 'ig-face-v1';
  return mat;
}
