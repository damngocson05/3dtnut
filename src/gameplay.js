import * as THREE from 'three';

/**
 * Handles missions, checkpoints, coin pickups, and Web Audio sound effects
 */
export class GameplayManager {
  constructor(scene, mapData, vehicle) {
    this.scene = scene;
    this.mapData = mapData;
    this.vehicle = vehicle;

    this.score = 0;
    this.startTime = Date.now();
    this.currentMissionIndex = 0;

    // Web Audio synthesizer
    this.audioCtx = null;

    // Define student missions based on actual OSM places
    this.missions = [
      {
        title: 'Cổng Chính Trường ĐH Kỹ Thuật Công Nghiệp (TNUT)',
        desc: 'Bắt đầu ngày học mới tại cổng trường trên Đường 3 Tháng 2',
        x: 65.7,
        z: -105.95,
        color: 0x38bdf8
      },
      {
        title: 'Cổng Nam - Đại lộ 2 Chiều (Đường Tích Lương)',
        desc: 'Đi dọc theo đại lộ bê tông 2 chiều xuống cổng Nam trường!',
        x: 255.0,
        z: 247.5,
        color: 0x10b981
      },
      {
        title: 'Đài Phun Nước & Nhà Hiệu bộ TNUT',
        desc: 'Đi vào quảng trường đài phun nước, check-in Nhà Hiệu bộ trung tâm nộp Đồ Án đúng giờ!',
        x: 92.0,
        z: 46.0,
        color: 0x10b981
      },
      {
        title: 'Hội Trường Lớn TNUT (HTL)',
        desc: 'Ghé Hội Trường Lớn tham dự Lễ Khai Giảng và nhận học bổng sinh viên!',
        x: -58.0,
        z: -27.0,
        color: 0xf59e0b
      },
      {
        title: 'Quán Cơm Sinh Viên (Đối diện cổng)',
        desc: 'Ghé quán cơm sinh viên nạp năng lượng ăn trưa',
        x: 65,
        z: 110,
        color: 0xf59e0b
      },
      {
        title: 'Cây ATM BIDV Phú Xá',
        desc: 'Rút tiền đóng lệ phí thi và chi tiêu cá nhân',
        x: 95,
        z: 60,
        color: 0x8b5cf6
      },
      {
        title: 'Bưu Điện Phú Xá (Quốc lộ 3)',
        desc: 'Gửi bưu phẩm hồ sơ thực tập doanh nghiệp',
        x: 120,
        z: 140,
        color: 0xec4899
      },
      {
        title: 'Quán Cà Phê Sinh Viên TNUT',
        desc: 'Thư giãn check-in cùng bạn bè sau giờ học',
        x: -80,
        z: 120,
        color: 0x06b6d4
      }
    ];

    // Missions / checkpoints disabled as requested for clean exploration & editing
    this.beaconGroup = new THREE.Group();
    this.beaconGroup.visible = false;
    this.scene.add(this.beaconGroup);

    this.navArrow = new THREE.Group();
    this.navArrow.visible = false;
    this.scene.add(this.navArrow);

    this.coins = [];
  }

  initAudio() {
    if (!this.audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        this.audioCtx = new AudioContext();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
  }

  playCoinSound() {
    if (!this.audioCtx) return;
    try {
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(987.77, this.audioCtx.currentTime); // B5
      osc.frequency.setValueAtTime(1318.51, this.audioCtx.currentTime + 0.08); // E6
      gain.gain.setValueAtTime(0.2, this.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start();
      osc.stop(this.audioCtx.currentTime + 0.36);
    } catch (e) {}
  }

  playSuccessSound() {
    if (!this.audioCtx) return;
    try {
      const now = this.audioCtx.currentTime;
      [523.25, 659.25, 783.99, 1046.50].forEach((freq, i) => {
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.frequency.setValueAtTime(freq, now + i * 0.09);
        gain.gain.setValueAtTime(0.2, now + i * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.25);
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.start(now + i * 0.09);
        osc.stop(now + i * 0.09 + 0.26);
      });
    } catch (e) {}
  }

  createBeaconMesh() {
    // Light cylinder pillar
    const cylinderGeo = new THREE.CylinderGeometry(1.2, 1.2, 35, 16, 1, true);
    this.beaconMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide
    });
    this.pillar = new THREE.Mesh(cylinderGeo, this.beaconMat);
    this.pillar.position.y = 17.5;
    this.beaconGroup.add(this.pillar);

    // Pulsing ground ring
    const ringGeo = new THREE.RingGeometry(2, 3.5, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.8
    });
    this.ring = new THREE.Mesh(ringGeo, ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.15;
    this.beaconGroup.add(this.ring);
  }

  createNavArrow() {
    const arrowGroup = new THREE.Group();
    const coneGeo = new THREE.ConeGeometry(0.5, 1.5, 8);
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });
    const cone = new THREE.Mesh(coneGeo, arrowMat);
    cone.rotation.x = Math.PI / 2;
    arrowGroup.add(cone);
    return arrowGroup;
  }

  spawnCoins() {
    const coinGeo = new THREE.CylinderGeometry(0.7, 0.7, 0.15, 16);
    const coinMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      metalness: 0.9,
      roughness: 0.2
    });

    // Spawn 25 coins along campus roads
    const roadPoints = [];
    this.mapData.roads.forEach(r => {
      r.points.forEach(p => roadPoints.push(p));
    });

    for (let i = 0; i < 28; i++) {
      if (roadPoints.length === 0) break;
      const pt = roadPoints[Math.floor(Math.random() * roadPoints.length)];
      const coin = new THREE.Mesh(coinGeo, coinMat);
      coin.rotation.z = Math.PI / 2;
      coin.position.set(pt.x + (Math.random() - 0.5) * 3, 1.0, pt.z + (Math.random() - 0.5) * 3);
      coin.castShadow = true;
      this.scene.add(coin);
      this.coins.push(coin);
    }
  }

  updateCurrentMission() {
    const mission = this.missions[this.currentMissionIndex];
    this.beaconGroup.position.set(mission.x, 0, mission.z);
    this.beaconMat.color.setHex(mission.color);

    // Update HUD
    const missionElem = document.getElementById('current-mission');
    if (missionElem) {
      missionElem.innerHTML = `<strong>${mission.title}</strong><br><small style="color:#94a3b8">${mission.desc}</small>`;
    }
  }

  update(delta) {
    // Mission gameplay disabled for free-roam campus exploration & editing
    return;
  }

  showToast(message) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      toast.classList.add('hidden');
    }, 2500);
  }
}
