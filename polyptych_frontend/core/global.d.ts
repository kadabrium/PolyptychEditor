// Non-TS imports that esbuild bundles. TS 6 checks side-effect imports
// (noUncheckedSideEffectImports defaults to true), so `import './main.css'` needs this.
declare module '*.css';
