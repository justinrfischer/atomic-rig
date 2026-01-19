import { v4 as uuidv4 } from "uuid";
import { saveAvatarToCollection } from "./avatarCollection";
import type { Avatar } from "./avatarSchema";

/**
 * Populates the avatar collection with sample avatars for testing
 */
export function populateTestAvatars() {
  const now = new Date();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const testAvatars: Avatar[] = [
    {
      version: "1.0",
      avatarId: uuidv4(),
      name: "Robot Warrior",
      skeletonType: "bipedal_v1",
      createdDate: weekAgo.toISOString(),
      lastModified: yesterday.toISOString(),
      bits: [],
      metadata: {
        tags: ["warrior", "combat", "blue"],
        description: "A powerful robot warrior with metallic armor",
        thumbnail: null,
        isPublic: false,
        remixedFrom: null,
      },
    },
    {
      version: "1.0",
      avatarId: uuidv4(),
      name: "Steampunk Explorer",
      skeletonType: "bipedal_v1",
      createdDate: weekAgo.toISOString(),
      lastModified: twoDaysAgo.toISOString(),
      bits: [],
      metadata: {
        tags: ["steampunk", "explorer", "vintage"],
        description: "Victorian-era inspired mechanical explorer",
        thumbnail: null,
        isPublic: false,
        remixedFrom: null,
      },
    },
    {
      version: "1.0",
      avatarId: uuidv4(),
      name: "Neon Dancer",
      skeletonType: "bipedal_v1",
      createdDate: twoDaysAgo.toISOString(),
      lastModified: now.toISOString(),
      bits: [],
      metadata: {
        tags: ["neon", "cyberpunk", "colorful"],
        description: "A vibrant avatar with glowing neon accents",
        thumbnail: null,
        isPublic: false,
        remixedFrom: null,
      },
    },
    {
      version: "1.0",
      avatarId: uuidv4(),
      name: "Desert Nomad",
      skeletonType: "bipedal_v1",
      createdDate: weekAgo.toISOString(),
      lastModified: weekAgo.toISOString(),
      bits: [],
      metadata: {
        tags: ["desert", "nomad", "minimal"],
        description: "Minimalist design for desert exploration",
        thumbnail: null,
        isPublic: false,
        remixedFrom: null,
      },
    },
    {
      version: "1.0",
      avatarId: uuidv4(),
      name: "Space Marine",
      skeletonType: "bipedal_v1",
      createdDate: yesterday.toISOString(),
      lastModified: yesterday.toISOString(),
      bits: [],
      metadata: {
        tags: ["space", "military", "armored"],
        description: "Heavy armored space marine ready for combat",
        thumbnail: null,
        isPublic: false,
        remixedFrom: null,
      },
    },
  ];

  // Save all test avatars to collection
  testAvatars.forEach((avatar) => {
    try {
      saveAvatarToCollection(avatar);
      console.log(`✓ Created test avatar: ${avatar.name}`);
    } catch (error) {
      console.error(`✗ Failed to create avatar ${avatar.name}:`, error);
    }
  });

  console.log(`\n✓ Successfully populated ${testAvatars.length} test avatars!`);
  return testAvatars.length;
}

/**
 * Clears all test data (useful for resetting)
 */
export function clearTestAvatars() {
  console.log("Use clearCollection() from avatarCollection.ts to clear all avatars");
}
