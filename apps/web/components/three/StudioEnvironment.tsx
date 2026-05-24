'use client'

import { useMemo, useEffect } from 'react'
import * as THREE from 'three'
import { deriveStudioColors } from '@/lib/studioPresets'

const VERT = /* glsl */`
  varying float vGradient;
  void main() {
    vGradient = uv.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const FRAG = /* glsl */`
  uniform vec3 uFloorColor;
  uniform vec3 uWallColor;
  varying float vGradient;
  void main() {
    float t = pow(vGradient, 0.6);
    gl_FragColor = vec4(mix(uFloorColor, uWallColor, t), 1.0);
  }
`

function buildCoveGeometry(): THREE.BufferGeometry {
  const halfWidth   = 6    // ±6 m in X — wide enough for any orbit angle
  const floorDepth  = 8    // floor front at Z = +8
  const curveRadius = 2    // quarter-circle radius at floor/wall junction
  const wallHeight  = 5    // flat wall above curve top
  const curveSegs   = 12   // segments in the curved transition

  // Cross-section profile: { y, z, v }
  // v = 0 at floor front, v = 1 at wall top (drives gradient)
  const profile: Array<{ y: number; z: number; v: number }> = []

  profile.push({ y: 0, z: floorDepth, v: 0 })    // floor front
  profile.push({ y: 0, z: 0,          v: 0.05 })  // floor back / curve start

  // Quarter-circle: center at (y=0, z=-curveRadius), sweeping 0 → π/2
  // At angle 0:   z = -curveRadius + curveRadius = 0,          y = 0
  // At angle π/2: z = -curveRadius + 0 = -curveRadius,         y = curveRadius
  for (let i = 1; i <= curveSegs; i++) {
    const angle = (i / curveSegs) * (Math.PI / 2)
    profile.push({
      y: curveRadius * Math.sin(angle),
      z: -curveRadius + curveRadius * Math.cos(angle),
      v: 0.05 + (i / curveSegs) * 0.45,
    })
  }

  profile.push({ y: curveRadius + wallHeight, z: -curveRadius, v: 1.0 }) // wall top

  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  // Each profile point → two vertices (left: x=-halfWidth, right: x=+halfWidth)
  for (const { y, z, v } of profile) {
    positions.push(-halfWidth, y, z)
    uvs.push(0, v)
    positions.push(halfWidth, y, z)
    uvs.push(1, v)
  }

  // Quads between consecutive profile rows (a=left-cur, b=right-cur, c=left-next, d=right-next)
  for (let i = 0; i < profile.length - 1; i++) {
    const a = i * 2, b = i * 2 + 1, c = (i + 1) * 2, d = (i + 1) * 2 + 1
    indices.push(a, b, c)
    indices.push(b, d, c)
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv',       new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

interface Props {
  baseColor: string
}

export function StudioEnvironment({ baseColor }: Props) {
  const colors   = useMemo(() => deriveStudioColors(baseColor), [baseColor])
  const geometry = useMemo(() => buildCoveGeometry(), [])
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uFloorColor: { value: new THREE.Color(colors.floorColor) },
          uWallColor:  { value: new THREE.Color(colors.wallColor) },
        },
        vertexShader:   VERT,
        fragmentShader: FRAG,
        side: THREE.FrontSide,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [] // created once; uniforms updated imperatively below
  )

  // Update shader uniforms when colors change without recreating the material
  useEffect(() => {
    material.uniforms.uFloorColor.value.set(colors.floorColor)
    material.uniforms.uWallColor.value.set(colors.wallColor)
    material.uniformsNeedUpdate = true
  }, [material, colors])

  return <mesh geometry={geometry} material={material} receiveShadow />
}
