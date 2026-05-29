// RoboMill-expo/lib/bitUrlRegistry.ts
const registry: Record<string, string> = {};

export function registerBitUrl(bitId: string, modelUrl: string): void {
  registry[bitId] = modelUrl;
}

export function getBitModelUrl(bitId: string): string | undefined {
  return registry[bitId];
}

export function resolveModelUrl(modelPath: string, apiUrl: string): string {
  return modelPath.startsWith('/') ? `${apiUrl}${modelPath}` : modelPath;
}
