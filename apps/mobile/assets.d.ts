declare module '*.png' {
  const asset: number;
  export default asset;
}

declare module '*.jpg' {
  const asset: number;
  export default asset;
}

declare module '*.jpeg' {
  const asset: number;
  export default asset;
}

/*
  MapLibre ships its stylesheet beside its JavaScript, and the web map imports
  it for its side effect. Metro turns that into a real CSS asset; TypeScript
  only needs to be told the module exists.
*/
declare module '*.css';
