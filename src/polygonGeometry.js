export function clipPolygon(polygon, distance) {
  const result = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length];
    const da = distance(a), db = distance(b);
    if (da >= -1e-8) result.push(a);
    if ((da < 0) !== (db < 0)) {
      const t = da / (da - db);
      result.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    }
  }
  return result;
}

// Return non-overlapping convex pieces outside a counterclockwise convex cutter.
export function subtractPolygon(polygon, cutter) {
  let remaining = polygon;
  const pieces = [];
  for (let i = 0; i < cutter.length; i++) {
    const a = cutter[i], b = cutter[(i + 1) % cutter.length];
    const side = p => (b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x);
    const outside = clipPolygon(remaining, p => -side(p));
    if (polygonArea(outside) > 1e-7) pieces.push(outside);
    remaining = clipPolygon(remaining, side);
    if (polygonArea(remaining) < 1e-7) break;
  }
  return pieces;
}

export function polygonArea(polygon) {
  return Math.abs(polygon.reduce((sum,a,i) => {
    const b=polygon[(i+1)%polygon.length];
    return sum+a.x*b.z-b.x*a.z;
  },0))/2;
}

export function stripPolygon(a,b,width) {
  const length=Math.hypot(b.x-a.x,b.z-a.z);
  const nx=-(b.z-a.z)/length*width/2,nz=(b.x-a.x)/length*width/2;
  return [{x:a.x+nx,z:a.z+nz},{x:a.x-nx,z:a.z-nz},
    {x:b.x-nx,z:b.z-nz},{x:b.x+nx,z:b.z+nz}];
}
