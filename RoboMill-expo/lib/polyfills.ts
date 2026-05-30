// Polyfill localStorage for shared lib compatibility
// This must be imported first in app/_layout.tsx before any other modules
if (typeof (global as any).localStorage === 'undefined') {
  (global as any).localStorage = {
    getItem: (_key: string) => null,
    setItem: (_key: string, _value: string) => {},
    removeItem: (_key: string) => {},
  };
}
