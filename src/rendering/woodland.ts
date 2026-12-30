import * as T from "three";

// Original shared ground-cover meshes, mixed with the established photographic
// vegetation. Tree canopies use their original assets at every viewing distance.
export function woodland(time: { value: number }, wet: { value: number }, range = { value: new T.Vector2(65, 90) }) {
  const leaf = new T.MeshStandardMaterial({ vertexColors: true, roughness: .82, side: T.DoubleSide });
  leaf.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { woodlandTime: time, woodlandWet: wet, coverRange: range });
    s.vertexShader = "uniform float woodlandTime; varying float coverDistance;\n" + s.vertexShader.replace("#include <begin_vertex>",
      `#include <begin_vertex>
      coverDistance=distance(cameraPosition.xz,instanceMatrix[3].xz);
      transformed.x+=sin(woodlandTime*1.4+instanceMatrix[3].x+position.y*5.)*.004*position.y;
      transformed.z+=cos(woodlandTime+instanceMatrix[3].z+position.x*8.)*.003*position.y;`);
    s.fragmentShader = "uniform float woodlandWet; varying float coverDistance; uniform vec2 coverRange;\n" + s.fragmentShader
      .replace("#include <color_fragment>", "#include <color_fragment>\nif(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>1.-smoothstep(coverRange.x,coverRange.y,coverDistance))discard; diffuseColor.rgb*=1.-woodlandWet*.22;")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n roughnessFactor*=1.-woodlandWet*.35;")
      .replace("#include <opaque_fragment>", "outgoingLight+=diffuseColor.rgb*irradiance*.13;\n#include <opaque_fragment>");
  };
  function groundCover(fern: boolean) {
    const positions: number[] = [], colors: number[] = [];
    const count = fern ? 7 : 11;
    function triangle(a: number[], b: number[], c: number[], shade: number) {
      positions.push(...a, ...b, ...c);
      for (let j = 0; j < 3; j++) colors.push(.19 * shade, .30 * shade, .075 * shade);
    }
    for (let i = 0; i < count; i++) {
      const angle = i * 2.39996, dx = Math.cos(angle), dz = Math.sin(angle);
      const height = .42 + .38 * Math.sin(i * 17 + 2) ** 2;
      if (fern) {
        for (let j = 1; j < 7; j++) {
          const t = j / 7, r = t * .46, y = Math.sin(t * 2) * height * .65;
          const w = .13 * (1 - t);
          for (const side of [-1, 1]) triangle(
            [dx * r, y, dz * r],
            [dx * (r + .055) - dz * w * side, y + .025, dz * (r + .055) + dx * w * side],
            [dx * (r + .09), y + .02, dz * (r + .09)], .85 + .2 * t);
        }
      } else {
        const x = dx * .15, z = dz * .15;
        triangle([x - dz * .018, 0, z + dx * .018], [x + dz * .018, 0, z - dx * .018], [x + dx * .07, height * .6, z + dz * .07], .85);
        triangle([x - dz * .018, 0, z + dx * .018], [x + dx * .07, height * .6, z + dz * .07], [x + dx * .22, height, z + dz * .22], 1.2);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }
  const cover = [groundCover(true), groundCover(false)];
  return { cover, coverMaterial: leaf, dispose() {
    for (const g of cover) g.dispose();
    leaf.dispose();
  } };
}
