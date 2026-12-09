import * as THREE from "three";
import type { WoodParams } from "@/lib/domain/materials";
import {
  WOOD_FRAGMENT_COLOR,
  WOOD_FRAGMENT_NORMAL,
  WOOD_FRAGMENT_PARS,
  WOOD_FRAGMENT_ROUGHNESS,
  WOOD_VERTEX_MAIN,
  WOOD_VERTEX_PARS,
} from "./shaders/wood.glsl";

const COLOR_PARAMS = ["colorLight", "colorDark"] as const satisfies readonly (keyof WoodParams)[];

const FLOAT_PARAMS = [
  "ringScale",
  "ringContrast",
  "ringSharpness",
  "ringDistortion",
  "taper",
  "crown",
  "leafWidth",
  "match",
  "seam",
  "toneVariation",
  "fiberStrength",
  "fiberScale",
  "mottle",
  "poreStrength",
  "poreScale",
  "poreDensity",
  "roughness",
  "bump",
] as const satisfies readonly (keyof WoodParams)[];

const uniformName = (param: string) => `wood${param[0].toUpperCase()}${param.slice(1)}`;

function insertAfter(source: string, anchor: string, code: string): string {
  if (!source.includes(anchor)) {
    throw new Error(`Wood shader: "${anchor}" not found in three r${THREE.REVISION}`);
  }
  return source.replace(anchor, `${anchor}\n${code}`);
}

export class WoodMaterial extends THREE.MeshPhysicalMaterial {
  private readonly woodUniforms: Record<string, THREE.IUniform> = {};

  constructor(params: WoodParams) {
    super();
    for (const param of COLOR_PARAMS) this.woodUniforms[uniformName(param)] = { value: new THREE.Color() };
    for (const param of FLOAT_PARAMS) this.woodUniforms[uniformName(param)] = { value: 0 };
    this.setParams(params);
  }

  setParams(params: WoodParams): void {
    for (const param of COLOR_PARAMS) this.woodUniforms[uniformName(param)].value.set(params[param]);
    for (const param of FLOAT_PARAMS) this.woodUniforms[uniformName(param)].value = params[param];
    this.clearcoat = params.clearcoat;
    this.clearcoatRoughness = params.clearcoatRoughness;
  }

  onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms): void {
    Object.assign(shader.uniforms, this.woodUniforms);

    shader.vertexShader = insertAfter(shader.vertexShader, "#include <common>", WOOD_VERTEX_PARS);
    shader.vertexShader = insertAfter(shader.vertexShader, "#include <begin_vertex>", WOOD_VERTEX_MAIN);

    shader.fragmentShader = insertAfter(shader.fragmentShader, "#include <common>", WOOD_FRAGMENT_PARS);
    shader.fragmentShader = insertAfter(shader.fragmentShader, "#include <map_fragment>", WOOD_FRAGMENT_COLOR);
    shader.fragmentShader = insertAfter(
      shader.fragmentShader,
      "#include <roughnessmap_fragment>",
      WOOD_FRAGMENT_ROUGHNESS,
    );
    shader.fragmentShader = insertAfter(
      shader.fragmentShader,
      "#include <normal_fragment_maps>",
      WOOD_FRAGMENT_NORMAL,
    );
  }

  customProgramCacheKey(): string {
    return "wood";
  }
}
