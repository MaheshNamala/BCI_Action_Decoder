// static/main.js
// Requires: /static/three.min.js and /static/OrbitControls.js
(function () {
  // DOM refs
  const canvas = document.getElementById('three-canvas');
  const fileInput = document.getElementById('eegfile');
  const btnUpload = document.getElementById('btn-upload');
  const invertCheckbox = document.getElementById('invert-hand');
  const curAction = document.getElementById('current-action');
  const curProb = document.getElementById('current-prob');
  const serverRes = document.getElementById('server-res');
  const modelNameEl = document.getElementById('model-name');

  const API_UPLOAD = '/api/upload_predict';
  invertCheckbox.checked = true;

  // THREE
  const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(canvas.clientWidth || 900, canvas.clientHeight || 600, false);
  renderer.outputEncoding = THREE.sRGBEncoding;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0f2a3a);

  const camera = new THREE.PerspectiveCamera(45, canvas.clientWidth / canvas.clientHeight, 0.1, 3000);
  camera.position.set(0, 160, 380);

  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 90, 0);
  controls.update();

  // lights
  scene.add(new THREE.HemisphereLight(0xffffff, 0x222233, 0.6));
  const d = new THREE.DirectionalLight(0xffffff, 0.8);
  d.position.set(120, 300, 150);
  scene.add(d);

  // ground
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(2000, 2000),
    new THREE.MeshStandardMaterial({ color: 0x071722, roughness: 1, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0;
  scene.add(ground);

  // humanoid (boxes)
  const human = new THREE.Group();
  human.position.set(0, 0, 0);
  scene.add(human);

  const torsoMat = new THREE.MeshStandardMaterial({ color: 0x3a8ac6, flatShading: true });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xdfeaf2, flatShading: true });
  const limbMat = new THREE.MeshStandardMaterial({ color: 0x6ea9d4, flatShading: true });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(60, 90, 30), torsoMat);
  torso.position.set(0, 120, 0);
  human.add(torso);

  const head = new THREE.Mesh(new THREE.BoxGeometry(46, 46, 46), skinMat);
  head.position.set(0, 195, 0);
  human.add(head);

  // shoulders (groups)
  const leftShoulder = new THREE.Group(); leftShoulder.position.set(-45, 160, 0); human.add(leftShoulder);
  const rightShoulder = new THREE.Group(); rightShoulder.position.set(45, 160, 0); human.add(rightShoulder);

  const upperArmGeom = new THREE.BoxGeometry(16, 54, 14);
  const lowerArmGeom = new THREE.BoxGeometry(14, 48, 12);

  const leftUpper = new THREE.Mesh(upperArmGeom, limbMat); leftUpper.position.set(0, -27, 0); leftShoulder.add(leftUpper);
  const leftElbow = new THREE.Group(); leftElbow.position.set(0, -54, 0); leftShoulder.add(leftElbow);
  const leftLower = new THREE.Mesh(lowerArmGeom, limbMat); leftLower.position.set(0, -24, 0); leftElbow.add(leftLower);

  const rightUpper = new THREE.Mesh(upperArmGeom, limbMat); rightUpper.position.set(0, -27, 0); rightShoulder.add(rightUpper);
  const rightElbow = new THREE.Group(); rightElbow.position.set(0, -54, 0); rightShoulder.add(rightElbow);
  const rightLower = new THREE.Mesh(lowerArmGeom, limbMat); rightLower.position.set(0, -24, 0); rightElbow.add(rightLower);

  // hips & legs
  const leftHip = new THREE.Group(); leftHip.position.set(-18, 80, 0); human.add(leftHip);
  const rightHip = new THREE.Group(); rightHip.position.set(18, 80, 0); human.add(rightHip);

  const upperLegGeom = new THREE.BoxGeometry(18, 64, 18);
  const lowerLegGeom = new THREE.BoxGeometry(16, 56, 16);

  const leftUpperLeg = new THREE.Mesh(upperLegGeom, limbMat); leftUpperLeg.position.set(0, -32, 0); leftHip.add(leftUpperLeg);
  const leftKnee = new THREE.Group(); leftKnee.position.set(0, -64, 0); leftHip.add(leftKnee);
  const leftLowerLeg = new THREE.Mesh(lowerLegGeom, limbMat); leftLowerLeg.position.set(0, -28, 0); leftKnee.add(leftLowerLeg);

  const rightUpperLeg = new THREE.Mesh(upperLegGeom, limbMat); rightUpperLeg.position.set(0, -32, 0); rightHip.add(rightUpperLeg);
  const rightKnee = new THREE.Group(); rightKnee.position.set(0, -64, 0); rightHip.add(rightKnee);
  const rightLowerLeg = new THREE.Mesh(lowerLegGeom, limbMat); rightLowerLeg.position.set(0, -28, 0); rightKnee.add(rightLowerLeg);

  // named parts lookup
  const parts = {
    left_arm_shoulder: leftShoulder,
    left_elbow: leftElbow,
    right_arm_shoulder: rightShoulder,
    right_elbow: rightElbow,
    left_leg_hip: leftHip,
    left_knee: leftKnee,
    right_leg_hip: rightHip,
    right_knee: rightKnee,
  };

  // reset all rotations helper
  function resetAllRotations() {
    for (const k in parts) parts[k].rotation.set(0, 0, 0);
  }
  resetAllRotations();

  // ACTIVE animation: single lift animation state
  // { partKey, startTime, state: 'raising'|'hold'|'lowering', durationRaise, durationHold, durationLower, targetAngle }
  let activeAnim = null;

  function startLiftOnce(partKey, opts = {}) {
    // cancel any previous
    activeAnim = {
      partKey: partKey,
      startTime: performance.now(),
      state: 'raising',
      durationRaise: opts.durationRaise || 350,  // ms
      durationHold: opts.durationHold || 600,   // ms
      durationLower: opts.durationLower || 350, // ms
      targetAngle: (opts.targetAngle != null) ? opts.targetAngle : (partKey.includes('arm') ? -1.05 : -0.6) // radians (negative lifts arm forward/up)
    };
    // reset other parts
    for (const k in parts) if (k !== partKey) parts[k].rotation.set(0,0,0);
  }

  function stopActiveAnim() {
    activeAnim = null;
    resetAllRotations();
  }

  // map server action to partKey
  function mapActionToPart(serverAction, invert=false) {
    const s = (serverAction || '').toString().toLowerCase();
    const swap = invert ? {left:'right', right:'left'} : {left:'left', right:'right'};
    if (s.includes('left')) {
      if (s.includes('leg') || s.includes('foot')) return swap.left === 'left' ? 'left_leg_hip' : 'right_leg_hip';
      return swap.left === 'left' ? 'left_arm_shoulder' : 'right_arm_shoulder';
    }
    if (s.includes('right')) {
      if (s.includes('leg') || s.includes('foot')) return swap.right === 'right' ? 'right_leg_hip' : 'left_leg_hip';
      return swap.right === 'right' ? 'right_arm_shoulder' : 'left_arm_shoulder';
    }
    // if numeric label '0' or '1' map deterministically: 0 -> left arm, 1 -> right arm
    if (s === '0' || s === '1') {
      return s === '0' ? (invert ? 'right_arm_shoulder' : 'left_arm_shoulder') : (invert ? 'left_arm_shoulder' : 'right_arm_shoulder');
    }
    // fallback random single limb
    const fallback = ['left_arm_shoulder','right_arm_shoulder','left_leg_hip','right_leg_hip'];
    return fallback[Math.floor(Math.random() * fallback.length)];
  }

  // apply server JSON
  function applyAction(serverJson) {
    if (!serverJson) return;
    const invert = invertCheckbox.checked;
    const action = serverJson.action ?? serverJson.pred ?? serverJson.pred_label ?? serverJson.label ?? null;
    const prob = serverJson.prob == null ? (serverJson.score ?? null) : serverJson.prob;
    curAction.textContent = 'Action: ' + (action ?? '—');
    curProb.textContent = 'Confidence: ' + (prob == null ? '—' : Number(prob).toFixed(3));
    const key = mapActionToPart(String(action ?? ''), invert);
    if (key && parts[key]) {
      const target = key.includes('arm') ? -1.05 : -0.6;
      startLiftOnce(key, { targetAngle: target, durationRaise: 300, durationHold: 700, durationLower: 300 });
    } else {
      stopActiveAnim();
    }
  }

  // animation loop
  const clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    const now = performance.now();

    if (activeAnim) {
      const p = parts[activeAnim.partKey];
      if (p) {
        const elapsed = now - activeAnim.startTime;
        if (activeAnim.state === 'raising') {
          const t = Math.min(1, elapsed / activeAnim.durationRaise);
          p.rotation.x = activeAnim.targetAngle * t;
          // elbow/knee subtle bend
          if (activeAnim.partKey === 'left_arm_shoulder') parts.left_elbow.rotation.z = Math.max(0, -p.rotation.x * 0.5);
          if (activeAnim.partKey === 'right_arm_shoulder') parts.right_elbow.rotation.z = Math.max(0, p.rotation.x * 0.5);
          if (t >= 1) {
            activeAnim.state = 'hold';
            activeAnim.startTime = now;
          }
        } else if (activeAnim.state === 'hold') {
          p.rotation.x = activeAnim.targetAngle;
          if (now - activeAnim.startTime >= activeAnim.durationHold) {
            activeAnim.state = 'lowering';
            activeAnim.startTime = now;
          }
        } else if (activeAnim.state === 'lowering') {
          const t = Math.min(1, (now - activeAnim.startTime) / activeAnim.durationLower);
          p.rotation.x = activeAnim.targetAngle * (1 - t);
          if (activeAnim.partKey === 'left_arm_shoulder') parts.left_elbow.rotation.z = Math.max(0, -p.rotation.x * 0.5);
          if (activeAnim.partKey === 'right_arm_shoulder') parts.right_elbow.rotation.z = Math.max(0, p.rotation.x * 0.5);
          if (t >= 1) {
            stopActiveAnim();
          }
        }
      } else {
        stopActiveAnim();
      }
    }

    controls.update();
    renderer.render(scene, camera);
  }
  animate();

  // resize
  function onResize() {
    const w = canvas.clientWidth || canvas.parentElement.clientWidth;
    const h = canvas.clientHeight || canvas.parentElement.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = Math.max(1, w / Math.max(1, h));
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', onResize, false);
  onResize();

  // Upload & predict
  btnUpload.addEventListener('click', async () => {
    serverRes.textContent = '(uploading...)';
    const f = fileInput.files && fileInput.files[0];
    if (!f) { serverRes.textContent = 'No file selected.'; return; }
    try {
      const form = new FormData();
      form.append('file', f);
      const r = await fetch(API_UPLOAD, { method: 'POST', body: form });
      const j = await r.json();
      serverRes.textContent = JSON.stringify(j, null, 2);
      if (r.ok) applyAction(j);
      else {
        curAction.textContent = 'Action: —';
        curProb.textContent = 'Confidence: —';
      }
    } catch (err) {
      serverRes.textContent = 'Network/error: ' + String(err);
      console.error(err);
    }
  });

  // expose
  window.__applyActionFromServer = applyAction;

  // refresh model info
  (async function refreshModelInfo() {
    try {
      const r = await fetch('/api/model_info');
      if (!r.ok) return;
      const j = await r.json();
      modelNameEl.textContent = j.model || '(none)';
    } catch (e) {}
  })();

})();
