/*
  MapLibre ships its stylesheet beside its JavaScript, and the web map imports
  it for its side effect alone. Metro turns that into a real CSS asset; the
  compiler only needs to be told the module exists.

  It lives under src rather than beside assets.d.ts because tsconfig's
  "include" lists the src tree and not the project root.
*/
declare module '*.css';
