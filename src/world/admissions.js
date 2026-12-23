import * as THREE from 'three';

// Nhà Tuyển sinh cạnh cổng chính. Tọa độ gốc của mẫu tính từ mép trụ bên trái.
export const ADMISSIONS_ID = 'custom-bld-1793355427269';
let prototype;

export function admissionsBuilding(width, depth, levels) {
  prototype ??= buildTuyenSinh();
  const model = prototype.clone();
  // The facade follows the editor's long axis. Yard and sign are separate parts.
  model.rotation.y = -Math.PI/2;
  model.scale.set(depth / 16.9, levels, width / 11.6);
  return model;
}

const rnd = Math.random;
function tex(w, h, draw, rx, ry) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx || 1, ry || 1);
  t.anisotropy = 8;
  return t;
}
function blots(g, w, h, n, cols, r0, r1, a0, a1) {
  for (let i = 0; i < n; i++) {
    g.globalAlpha = 0.26 * (a0 + rnd() * (a1 - a0));
    g.fillStyle = cols[rnd() * cols.length | 0];
    g.beginPath();
    g.ellipse(rnd() * w, rnd() * h, r0 + rnd() * (r1 - r0), r0 + rnd() * (r1 - r0), rnd() * 3.14, 0, 6.29);
    g.fill();
  }
  g.globalAlpha = 1;
}
function streaks(g, w, h, n, col, a) {
  g.fillStyle = col;
  for (let i = 0; i < n; i++) {
    g.globalAlpha = a * (0.4 + rnd() * 0.6);
    g.fillRect(rnd() * w, rnd() * h * 0.5, 1 + rnd() * 3, h * (0.15 + rnd() * 0.5));
  }
  g.globalAlpha = 1;
}
function grain(g, w, h, n, cols, a) {
  for (let i = 0; i < n; i++) {
    g.globalAlpha = a * rnd();
    g.fillStyle = cols[rnd() * cols.length | 0];
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  g.globalAlpha = 1;
}
function signTex(w, h, bg, fg, lines) {
  return tex(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = fg;
    g.textAlign = "center";
    g.textBaseline = "middle";
    lines.forEach((l) => {
      g.font = "bold " + l[1] + "px Arial, sans-serif";
      g.fillText(l[0], w / 2, l[2], w - 16);
    });
    g.globalAlpha = 0.08;
    g.fillStyle = "#000";
    g.fillRect(0, 0, w, 3);
    g.globalAlpha = 1;
  });
}
function glassTex(kind) {
  return tex(256, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    if (kind === "blue") {
      gr.addColorStop(0, "#2f78b8");
      gr.addColorStop(0.5, "#0f5399");
      gr.addColorStop(1, "#0a3a76");
    } else {
      gr.addColorStop(0, "#8fa7a0");
      gr.addColorStop(0.55, "#3d5a56");
      gr.addColorStop(1, "#1d2b2c");
    }
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 0.16;
    g.fillStyle = "#fff";
    g.beginPath();
    g.moveTo(w * 0.1, 0);
    g.lineTo(w * 0.35, 0);
    g.lineTo(w * 0.05, h);
    g.lineTo(-w * 0.2, h);
    g.fill();
    g.beginPath();
    g.moveTo(w * 0.55, 0);
    g.lineTo(w * 0.65, 0);
    g.lineTo(w * 0.35, h);
    g.lineTo(w * 0.25, h);
    g.fill();
    g.globalAlpha = 1;
    if (kind === "blue") {
      blots(g, w, h, 10, ["#0a2a48"], 6, 26, 0.1, 0.25);
    } else {
      g.fillStyle = "#14201f";
      g.globalAlpha = 0.5;
      g.fillRect(w * 0.1, h * 0.5, w * 0.2, h * 0.45);
      g.fillRect(w * 0.6, h * 0.55, w * 0.25, h * 0.4);
      g.globalAlpha = 1;
    }
  });
}
function buildTuyenSinh() {
  const group = new THREE.Group(), building = new THREE.Group();
  building.position.set(-8.4, 0, 3.25);
  group.add(building);
  const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.85, metalness: 0 }, o));
  const materials = {
    orange: std({ map: tex(512, 512, (g, w, h) => {
      g.fillStyle = "#c96b3b";
      g.fillRect(0, 0, w, h);
      blots(g, w, h, 260, ["#9a4e2a", "#b25d33", "#d98450", "#8c4424"], 4, 34, 0.15, 0.5);
      blots(g, w, h, 150, ["#e8b08a", "#e3c4a8", "#f0d6c0"], 5, 26, 0.2, 0.5);
      streaks(g, w, h, 70, "#7a3a1c", 0.25);
      grain(g, w, h, 1500, ["#6e3418", "#e9a070"], 0.4);
    }), roughness: 0.9 }),
    peel: std({ map: tex(512, 512, (g, w, h) => {
      g.fillStyle = "#e8e0d2";
      g.fillRect(0, 0, w, h);
      blots(g, w, h, 140, ["#cf8a5a", "#c47b4c", "#b86d3f"], 8, 48, 0.35, 0.8);
      blots(g, w, h, 60, ["#f2ece0"], 8, 30, 0.4, 0.7);
      streaks(g, w, h, 60, "#8a7a66", 0.18);
      grain(g, w, h, 1200, ["#9b8a78"], 0.35);
    }) }),
    brown: std({ map: tex(256, 256, (g, w, h) => {
      g.fillStyle = "#7c4f36";
      g.fillRect(0, 0, w, h);
      blots(g, w, h, 40, ["#6a4029", "#8d5d44"], 6, 30, 0.2, 0.4);
      streaks(g, w, h, 30, "#4d2c1a", 0.2);
    }) }),
    white: std({ map: tex(256, 256, (g, w, h) => {
      g.fillStyle = "#ecebe5";
      g.fillRect(0, 0, w, h);
      grain(g, w, h, 800, ["#c9c5b9", "#fff"], 0.5);
      streaks(g, w, h, 24, "#a29d90", 0.12);
    }, 3, 1) }),
    cream: std({ map: tex(256, 256, (g, w, h) => {
      g.fillStyle = "#dcd3bf";
      g.fillRect(0, 0, w, h);
      blots(g, w, h, 40, ["#c8bda4", "#e8e0cd"], 6, 24, 0.2, 0.4);
      streaks(g, w, h, 40, "#8f846e", 0.22);
      grain(g, w, h, 800, ["#a79c84"], 0.4);
    }) }),
    claddingF: std({ roughness: 0.5, map: tex(128, 64, (g, w, h) => {
      g.fillStyle = "#e9e9e5";
      g.fillRect(0, 0, w, h);
      streaks(g, w, h, 8, "#9c9c96", 0.15);
      g.strokeStyle = "#9d9e9a";
      g.lineWidth = 3;
      g.strokeRect(0, 0, w, h);
    }, 12, 1) }),
    claddingC: std({ roughness: 0.5, map: tex(128, 64, (g, w, h) => {
      g.fillStyle = "#e6e6e2";
      g.fillRect(0, 0, w, h);
      streaks(g, w, h, 10, "#8f8f88", 0.18);
      blots(g, w, h, 4, ["#b8b4a8"], 4, 14, 0.2, 0.35);
      g.strokeStyle = "#9d9e9a";
      g.lineWidth = 3;
      g.strokeRect(0, 0, w, h);
    }, 1, 6) }),
    glassBlue: std({ map: glassTex("blue"), roughness: 0.1, metalness: 0.4 }),
    glassClear: std({ map: glassTex("clear"), roughness: 0.1, metalness: 0.3 }),
    frame: std({ color: 3159610, metalness: 0.6, roughness: 0.35 }),
    steel: std({ color: 13225681, metalness: 0.8, roughness: 0.3 }),
    step: std({ map: tex(256, 64, (g, w, h) => {
      g.fillStyle = "#733f38";
      g.fillRect(0, 0, w, h);
      grain(g, w, h, 500, ["#5a2e29", "#8b5148"], 0.5);
      g.strokeStyle = "#4a2622";
      g.lineWidth = 2;
      for (let i = 0; i <= 8; i++) {
        g.beginPath();
        g.moveTo(i * w / 8, 0);
        g.lineTo(i * w / 8, h);
        g.stroke();
      }
    }, 4, 1) }),
    ceiling: std({ color: 13683648 }),
    roof: std({ map: tex(256, 256, (g, w, h) => {
      g.fillStyle = "#8d8a84";
      g.fillRect(0, 0, w, h);
      blots(g, w, h, 50, ["#6f6c66", "#a39f97", "#5f5d58"], 10, 40, 0.2, 0.45);
      grain(g, w, h, 1500, ["#55534f", "#b8b4ab"], 0.4);
    }) }),
    light: new THREE.MeshBasicMaterial({ color: 16775132 })
  };
  const box = (x0, x1, y0, y1, z0, z1, m, name) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m);
    o.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    o.castShadow = o.receiveShadow = true;
    if (name) o.name = name;
    building.add(o);
    return o;
  };
  const panel = (w, h, x, y, z, m, name) => {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m.isTexture ? new THREE.MeshStandardMaterial({ map: m }) : m);
    o.position.set(x, y, z);
    o.name = name || "Plane";
    building.add(o);
    return o;
  };
  box(0, 6.1, 0, 4.9, -9, -0.2, materials.cream, "Left_Wing_Body");
  box(-0.05, 6.15, 4.9, 5, -9.05, 2.25, materials.roof, "Left_Roof_Slab");
  box(-0.05, 0.2, 5, 5.35, -9.05, 2.25, materials.cream);
  box(-0.05, 6.15, 5, 5.35, -9.05, -8.75, materials.cream);
  box(5.9, 6.15, 5, 5.35, -9.05, 2.25, materials.cream);
  box(0, 0.9, 0, 2.85, -0.2, 2.2, materials.peel, "Left_Pier_Low");
  box(0, 2.3, 2.85, 4.9, -0.2, 2.2, materials.peel, "Left_Pier_High");
  box(2.3, 6.1, 2.85, 5.7, -3.9, 2.2, materials.orange, "Orange_Block");
  box(2.25, 6.15, 5.7, 5.8, -3.95, 2.25, materials.roof, "Orange_Cap");
  box(5.1, 6.1, 0, 2.85, -0.2, 2.2, materials.brown, "Brown_Panel");
  box(0.9, 5.1, 0, 2.85, -0.2, 2.1, materials.white, "Left_Window_Fill");
  panel(4.2, 2.3, 3, 1.55, 2.16, materials.glassBlue, "Glass_Left_Blue");
  for (let i = 0; i <= 4; i++) box(0.9 + i * 1.05 - 0.04, 0.9 + i * 1.05 + 0.04, 0.38, 2.72, 2.1, 2.23, materials.frame, "Mullion_L" + i);
  box(0.9, 5.1, 2.66, 2.74, 2.1, 2.23, materials.frame);
  box(0.9, 5.1, 0.34, 0.42, 2.1, 2.23, materials.frame);
  box(0.9, 5.1, 2, 2.07, 2.1, 2.23, materials.frame, "Transom_L");
  box(0.9, 5.1, 0, 0.4, -0.2, 2.22, materials.peel, "Left_Base_Band");
  box(0.7, 5.3, 2.76, 2.88, 1.7, 2.55, materials.white, "Left_Awning");
  box(6.1, 16.2, 0, 3.9, -9, 0, materials.white, "Main_Wall");
  box(6.1, 16.2, 3.9, 4.4, -9, 0, materials.cream, "Roof_Parapet");
  box(6.1, 16.2, 4.4, 4.45, -9, 0, materials.roof, "Main_Roof_Slab");
  box(16, 16.2, 4.45, 4.9, -9, 0, materials.cream, "Right_Parapet");
  box(15.2, 16.2, 4.45, 6, -9, -6, materials.cream, "Rear_Tower_Right");
  box(4.3, 16.4, 3.3, 3.9, 0, 2.24, materials.claddingF, "Canopy_Fascia_Slab");
  box(4.9, 16.3, 3.25, 3.3, 0, 2.1, materials.ceiling, "Canopy_Underside");
  [6, 8.5, 11, 13.3, 15.2].forEach((x, i) => {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 16), materials.light);
    l.position.set(x, 3.23, 1.3);
    building.add(l);
  });
  box(15, 16.4, 0, 3.3, 0, 2.2, materials.claddingC, "Right_Clad_Column");
  box(16.2, 16.27, 0.6, 2.6, -3.2, -0.8, materials.glassBlue, "Side_Window_Right");
  box(16.2, 16.3, 0.55, 0.65, -3.25, -0.75, materials.frame);
  box(16.2, 16.3, 2.55, 2.65, -3.25, -0.75, materials.frame);
  box(16.2, 16.8, 2.3, 3.1, -4.9, -3.7, materials.cream, "AC_Unit_1");
  box(16.8, 16.85, 2.4, 3, -4.8, -3.8, materials.frame);
  box(16.2, 16.8, 2.3, 3.1, -6.3, -5.1, materials.cream, "AC_Unit_2");
  box(16.8, 16.85, 2.4, 3, -6.2, -5.2, materials.frame);
  const pane = (x0, x1, y0, y1, m, name) => {
    panel(x1 - x0, y1 - y0, (x0 + x1) / 2, (y0 + y1) / 2, 0.06, m, name);
    box(x0 - 0.06, x0 + 0.06, y0 - 0.06, y1 + 0.06, 0, 0.16, materials.frame);
    box(x1 - 0.06, x1 + 0.06, y0 - 0.06, y1 + 0.06, 0, 0.16, materials.frame);
    box(x0, x1, y1 - 0.04, y1 + 0.08, 0, 0.16, materials.frame);
    box(x0, x1, y0 - 0.06, y0 + 0.06, 0, 0.16, materials.frame);
  };
  pane(6.3, 8.2, 0.35, 2.55, materials.glassClear, "Door_Left_Glass");
  box(6.55, 6.95, 0.9, 1.9, 0.07, 0.12, materials.brown, "Notice_Board");
  box(7.75, 7.8, 0.9, 1.7, 0.07, 0.14, materials.steel);
  pane(8.9, 11.5, 0.5, 2.55, materials.glassBlue, "Window_Blue_Center");
  box(10.17, 10.23, 0.5, 2.55, 0.06, 0.14, materials.frame);
  pane(12.1, 13.8, 0.35, 2.55, materials.glassClear, "Door_Double_Right");
  box(12.92, 12.98, 0.35, 2.55, 0.06, 0.18, materials.frame);
  box(12.78, 12.82, 0.9, 1.7, 0.18, 0.24, materials.steel);
  box(13.08, 13.12, 0.9, 1.7, 0.18, 0.24, materials.steel);
  box(12.4, 13.5, 0, 0.01, 0.1, 0.9, materials.step);
  panel(1.2, 0.54, 7.2, 3.6, 2.255, signTex(256, 120, "#244c85", "#fff", [["TT TUYỂN SINH", 26, 36], ["PHÒNG 01", 22, 80]]), "Sign_Small_Left");
  panel(2, 0.56, 13.5, 3.6, 2.255, signTex(512, 150, "#244c85", "#fff", [["TRUNG TÂM TUYỂN SINH", 28, 30], ["VĂN PHÒNG", 44, 78], ["TƯ VẤN, TUYỂN SINH ĐẠI HỌC VÀ SAU ĐẠI HỌC", 17, 124]]), "Sign_Van_Phong");
  panel(0.93, 1.225, 5.6, 1.6, 2.215, signTex(256, 300, "#e3dccd", "#1f3f7a", [["TRUNG TÂM KHẢO THÍ", 22, 60], ["TOEFL ITP", 34, 110], ["ỦY QUYỀN BỞI IIG", 20, 165], ["VIỆT NAM", 22, 200], ["AUTHORIZED TOEFL ITP", 15, 250]]), "Sign_TOEFL");
  box(5.9, 15.3, 0, 0.3, 0, 1, materials.step, "Porch_Floor");
  box(5.9, 15.3, 0, 0.2, 1, 1.5, materials.step, "Step_1");
  box(5.9, 15.3, 0, 0.1, 1.5, 2, materials.step, "Step_2");
  return group;
}


