'use client'

import { useMemo, useEffect } from 'react'
import * as THREE from 'three'
import { deriveStudioColors } from '@/lib/studioPresets'

const WALL_VERT = /* glsl */`
  varying float vGradient;
  void main() {
    vGradient = uv.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
// Three-stop gradient: floor (bright) → wall (midtone) → sky (dark).
// Both smoothsteps share the same midpoint so there is no gap or plateau —
// the gradient is monotonically smooth with no double-bump artefact.
const WALL_FRAG = /* glsl */`
  uniform vec3 uFloorColor;
  uniform vec3 uWallColor;
  uniform vec3 uSkyColor;
  varying float vGradient;
  void main() {
    const float mid = 0.4;
    float tWall = smoothstep(0.0, mid, vGradient);
    float tSky  = smoothstep(mid, 1.0, vGradient);
    vec3 color  = mix(uFloorColor, uWallColor, tWall);
    color       = mix(color, uSkyColor, tSky);
    gl_FragColor = vec4(color, 1.0);
  }
`

const RADIUS       = 8    // cylinder radius; camera (~r=3.8) is always inside
const CURVE_RADIUS = 3.0  // quarter-circle transition radius
const WALL_HEIGHT  = 5    // flat wall above curve top
const CURVE_SEGS   = 20
const LATHE_SEGS   = 64
const FLOOR_RADIUS = RADIUS - CURVE_RADIUS  // floor disc matches curve base exactly

function buildWallGeometry(): THREE.LatheGeometry {
  // Profile in (r, y) — revolved around Y axis.
  // Starts at curve base (floor level) so no flat disc is included.
  // The flat disc is a separate mesh with FrontSide normals.
  const points: THREE.Vector2[] = []
  points.push(new THREE.Vector2(FLOOR_RADIUS, 0))
  for (let i = 1; i <= CURVE_SEGS; i++) {
    const angle = -Math.PI / 2 + (i / CURVE_SEGS) * (Math.PI / 2)
    points.push(new THREE.Vector2(
      FLOOR_RADIUS + CURVE_RADIUS * Math.cos(angle),
      CURVE_RADIUS + CURVE_RADIUS * Math.sin(angle),
    ))
  }
  points.push(new THREE.Vector2(RADIUS, CURVE_RADIUS + WALL_HEIGHT))
  return new THREE.LatheGeometry(points, LATHE_SEGS)
}

interface Props { baseColor: string }

export function StudioEnvironment({ baseColor }: Props) {
  const colors  = useMemo(() => deriveStudioColors(baseColor), [baseColor])
  const wallGeo = useMemo(() => buildWallGeometry(), [])
  const floorGeo = useMemo(() => new THREE.CircleGeometry(FLOOR_RADIUS, LATHE_SEGS), [])

  const wallMat = useMemo(
    () => new THREE.ShaderMaterial({
      uniforms: {
        uFloorColor: { value: new THREE.Color(colors.floorColor) },
        uWallColor:  { value: new THREE.Color(colors.wallColor) },
        uSkyColor:   { value: new THREE.Color(colors.backgroundColor) },
      },
      vertexShader: WALL_VERT, fragmentShader: WALL_FRAG,
      side: THREE.BackSide,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  const floorMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: new THREE.Color(colors.floorColor) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  const shadowMat = useMemo(() => {
    const m = new THREE.ShadowMaterial({ opacity: 0.35 })
    m.polygonOffset = true
    m.polygonOffsetFactor = -1
    return m
  }, [])

  useEffect(() => {
    wallMat.uniforms.uFloorColor.value.set(colors.floorColor)
    wallMat.uniforms.uWallColor.value.set(colors.wallColor)
    wallMat.uniforms.uSkyColor.value.set(colors.backgroundColor)
    wallMat.uniformsNeedUpdate = true
    floorMat.color.set(colors.floorColor)
  }, [wallMat, floorMat, colors])

  return (
    <group>
      {/* Curved wall + vertical wall — BackSide so camera inside sees the inner surface */}
      <mesh geometry={wallGeo} material={wallMat} />
      {/* Flat floor disc — FrontSide (normal points up, camera looks down at it) */}
      <mesh geometry={floorGeo} material={floorMat} rotation={[-Math.PI / 2, 0, 0]} />
      {/* Shadow-only overlay — ShadowMaterial darkens only where shadows fall */}
      <mesh geometry={floorGeo} material={shadowMat} rotation={[-Math.PI / 2, 0, 0]} receiveShadow />
    </group>
  )
}
