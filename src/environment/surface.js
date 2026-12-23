import * as T from 'three';

const cellKey = (x,z) => Math.floor(x/6)*4096 + Math.floor(z/6);
export function inside(x,z,polygon) {
  let yes = false;
  for (let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
    const a=polygon[i], b=polygon[j];
    if ((a.z>z)!==(b.z>z) && x<(b.x-a.x)*(z-a.z)/(b.z-a.z)+a.x) yes=!yes;
  }
  return yes;
}

// Index projected triangles once. A higher hard surface masks a buried lawn.
export function createSurface(world,map,config,paint) {
  const grid = new Map(), edges = [], corners = [];
  const a=new T.Vector3(), b=a.clone(), c=a.clone(), size=a.clone();
  world.updateMatrixWorld(true);
  world.traverseVisible(mesh => {
    if (!mesh.isMesh || mesh.isInstancedMesh || mesh.material.transparent || mesh.material.wireframe) return;
    const g=mesh.geometry, p=g.attributes.position;
    if (!p) return;
    if (!g.boundingBox) g.computeBoundingBox();
    const box=g.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
    box.getSize(size);
    const role=mesh.material.name;
    const lawn=config.grassZones.includes(role) || config.grassZones.includes(mesh.name) ||
      config.grassZones.includes(mesh.parent.name);
    const road=role==='asphalt'||role==='boulevard'||role==='concrete';
    const curb=mesh.name==='road-network-curbs';
    if (!lawn && !road && !curb && (size.x*size.z<1 || box.min.y>12 ||
      (size.y>3 && size.x*size.z<40) || mesh.material.alphaTest)) return;
    if (size.y>3 && size.x*size.z>90) corners.push([box.min.x-.22,box.min.z-.22]);
    const at=(v,i)=>v.fromBufferAttribute(p,g.index?g.index.getX(i):i).applyMatrix4(mesh.matrixWorld);
    const n=g.index?.count ?? p.count;
    for(let i=0;i<n;i+=3) {
      at(a,i); at(b,i+1); at(c,i+2);
      const u=b.x-a.x,v=b.z-a.z,w=c.x-a.x,h=c.z-a.z,det=u*h-v*w;
      if(Math.abs(det)<.0001) continue;
      const dx=((b.y-a.y)*h-(c.y-a.y)*v)/det, dz=(u*(c.y-a.y)-w*(b.y-a.y))/det;
      if(Math.abs(dx)+Math.abs(dz)>2) continue;
      if (road || curb || role==='paving') paint?.(a,b,c,role,curb);
      const minX=Math.min(a.x,b.x,c.x),maxX=Math.max(a.x,b.x,c.x);
      const minZ=Math.min(a.z,b.z,c.z),maxZ=Math.max(a.z,b.z,c.z);
      const tri={x:a.x,z:a.z,y:a.y,dx,dz,lawn,road,r:h/det,s:-w/det,t:-v/det,q:u/det};
      for(let x=Math.floor(minX/6);x<=Math.floor(maxX/6);x++)
        for(let z=Math.floor(minZ/6);z<=Math.floor(maxZ/6);z++){
          const key=x*4096+z;
          if(!grid.has(key)) grid.set(key,[]);
          grid.get(key).push(tri);
        }
      if(curb) {
        const longest=Math.max(u*u+v*v,w*w+h*h,(w-u)**2+(h-v)**2);
        const angle=longest===u*u+v*v?Math.atan2(v,u):
          longest===w*w+h*h?Math.atan2(h,w):Math.atan2(h-v,w-u);
        edges.push([(a.x+b.x+c.x)/3,(a.z+b.z+c.z)/3,angle]);
      }
    }
  });
  const footprints=map.buildings.map(({points})=>({
    points, minX:Math.min(...points.map(p=>p.x)),maxX:Math.max(...points.map(p=>p.x)),
    minZ:Math.min(...points.map(p=>p.z)),maxZ:Math.max(...points.map(p=>p.z))
  }));
  function sample(x,z) {
    const list=grid.get(cellKey(x,z));
    if (!list) return null;
    let top=-Infinity, face;
    for(const f of list) {
      const X=x-f.x,Z=z-f.z, a=X*f.r+Z*f.s,b=X*f.t+Z*f.q;
      if(a<-.00001 || b<-.00001 || a+b>1.00001) continue;
      const y=f.y+X*f.dx+Z*f.dz;
      if(y>top+.001 || (y>=top-.001 && !f.lawn)) {top=y; face=f;}
    }
    if(!face) return null;
    return {y:top,dx:face.dx,dz:face.dz,lawn:face.lawn,road:face.road};
  }
  function grass(x,z) {
    const f=sample(x,z);
    if(!f?.lawn || !inside(x,z,map.campusBoundary.points)) return null;
    for(const b of footprints) if(x>=b.minX && x<=b.maxX && z>=b.minZ && z<=b.maxZ && inside(x,z,b.points)) return null;
    return f;
  }
  return {grass,sample,edges,corners};
}
