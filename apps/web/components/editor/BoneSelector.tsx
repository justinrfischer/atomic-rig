'use client'

import { useMemo } from 'react'
import { MixamoAttachmentMapping, type AttachmentType } from '@/lib/skeletonMapping'

interface BoneSelectorProps {
  onBoneSelected: (boneName: string) => void
  selectedBone: string | null
}

interface BoneGroup {
  label: string
  bones: { name: string; displayName: string }[]
}

const BONE_GROUPS: BoneGroup[] = [
  {
    label: 'Common',
    bones: [
      { name: 'Head', displayName: 'Head' },
      { name: 'Spine2', displayName: 'Chest' },
      { name: 'Hips', displayName: 'Hips' },
    ],
  },
  {
    label: 'Arms',
    bones: [
      { name: 'LeftShoulder', displayName: 'L Shoulder' },
      { name: 'RightShoulder', displayName: 'R Shoulder' },
      { name: 'LeftHand', displayName: 'L Hand' },
      { name: 'RightHand', displayName: 'R Hand' },
    ],
  },
  {
    label: 'Legs',
    bones: [
      { name: 'LeftUpLeg', displayName: 'L Leg' },
      { name: 'RightUpLeg', displayName: 'R Leg' },
      { name: 'LeftFoot', displayName: 'L Foot' },
      { name: 'RightFoot', displayName: 'R Foot' },
    ],
  },
]

// All bones for the "full list" dropdown
const ALL_BONES = [
  'Hips', 'Spine', 'Spine1', 'Spine2',
  'Neck', 'Head',
  'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand',
  'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase',
  'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase',
]

export default function BoneSelector({ onBoneSelected, selectedBone }: BoneSelectorProps) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-400">Select attachment bone:</p>

      {/* Quick-select groups */}
      {BONE_GROUPS.map((group) => (
        <div key={group.label}>
          <p className="text-xs text-gray-500 mb-1.5">{group.label}</p>
          <div className="flex flex-wrap gap-1.5">
            {group.bones.map((bone) => (
              <button
                key={bone.name}
                onClick={() => onBoneSelected(bone.name)}
                className={`px-3 py-1.5 text-xs rounded-md border transition-colors ${
                  selectedBone === bone.name
                    ? 'bg-blue-600/30 border-blue-500/50 text-blue-300'
                    : 'bg-gray-800/50 border-gray-700 text-gray-400 hover:bg-gray-800 hover:text-gray-300'
                }`}
              >
                {bone.displayName}
              </button>
            ))}
          </div>
        </div>
      ))}

      {/* Full bone list dropdown */}
      <div>
        <p className="text-xs text-gray-500 mb-1.5">All Bones</p>
        <select
          value={selectedBone || ''}
          onChange={(e) => {
            if (e.target.value) onBoneSelected(e.target.value)
          }}
          className="w-full bg-gray-800 border border-gray-700 rounded-md px-3 py-2 text-sm text-gray-300 focus:border-blue-500 focus:outline-none"
        >
          <option value="">Select a bone...</option>
          {ALL_BONES.map((bone) => (
            <option key={bone} value={bone}>
              {bone}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
