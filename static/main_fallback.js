// static/main_fallback.js
// Frontend app: builds a faceless humanoid avatar and wires upload -> server -> avatar animation.
// Requires three.js + OrbitControls (we assume they're included via CDN in index.html)

(function(){
  // ---- DOM ----
  const canvas = document.getElementById('three-canvas');
  const fileInput = document.getElementById('eegfile');
  const btnUpload = document.getElementById('btn-upload');
  const btnNext = document.getElementById('btn-next');
  const serverRes = document.getElementById('server-res');
  const curAction = document.getElementById('current-action');
  const curProb = document.getElementById('current-prob');
  const modelNameEl = document.getElementById('model-name');

  // ---- three.js setup ----
  if (typeof THREE === 'undefined') {
    console.error('three.js not loaded — include CDN or static file');
    serverRes.textContent = "Error: three.js not loaded. Check index.html includes three.js.";
    return;
  }

  const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(window.devicePixelRatio || 1);
  renderer.setSize(canvas.clientWidth || 960, canvas.clientHeight || 600, false); // We'll update on resize

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf7fbfd);

  const camera = new THREE.PerspectiveCamera(45, canvas.clientWidth / canvas.clientHeight, 0.1, 3000);
  camera.position.set(0, 140, 380);

  // Controls (OrbitControls expected)
  let controls;
  try { controls = new THREE.OrbitControls(camera, renderer.domElement); controls.target.set(0,90,0); controls.update(); }
  catch(e){ console.warn('OrbitControls not loaded or available.'); }

  // lighting
  const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 0.9);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight(0xffffff, 0.6);
  dir.position.set(120, 200, 100);
  scene.add(dir);

  // floor subtle plane
  const floorGeo = new THREE.PlaneGeometry(2000, 2000);
  const floorMat = new THREE.MeshStandardMaterial({ color: 0xf3f7fa, roughness: 1, metalness: 0 });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI/2;
  floor.position.y = -1;
  scene.add(floor);

  // ---- Avatar builder (faceless humanoid) ----
  // We'll create a group with named parts: torso, neck, headSphere (small), leftArm, rightArm, leftFore, rightFore, leftHand, rightHand, legs
  function buildAvatar(){
    const g = new THREE.Group();

    const matBody = new THREE.MeshStandardMaterial({ color: 0x2b6b8f, roughness: 0.6, metalness: 0.05 });
    const matLimb = new THREE.MeshStandardMaterial({ color: 0x1f4f63, roughness: 0.6 });
    const matAccent = new THREE.MeshStandardMaterial({ color: 0xbfdff3, roughness: 0.7 });

    // torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(60, 90, 36), matBody);
    torso.position.set(0, 100, 0);
    torso.name = "torso";
    g.add(torso);

    // neck (short)
    const neck = new THREE.Mesh(new THREE.BoxGeometry(18, 10, 18), matAccent);
    neck.position.set(0, 150, 0);
    neck.name = "neck";
    g.add(neck);

    // head (faceless indicator small dome) — the user wanted faceless; we'll make a smooth cap but no features
    const head = new THREE.Mesh(new THREE.SphereGeometry(18, 16, 12), new THREE.MeshStandardMaterial({ color: 0xe6eef6, roughness: 0.8 }));
    head.scale.set(1, 1.12, 1);
    head.position.set(0, 170, 0);
    head.name = "head";
    g.add(head);

    // left upper arm (create as group so rotation pivot is at shoulder)
    const leftShoulder = new THREE.Group();
    leftShoulder.position.set(-46, 140, 0); // shoulder pivot
    leftShoulder.name = "leftShoulder";
    const leftUpper = new THREE.Mesh(new THREE.BoxGeometry(14, 48, 14), matLimb);
    leftUpper.position.set(0, -24, 0);
    leftUpper.name = "leftUpper";
    leftShoulder.add(leftUpper);

    // left forearm
    const leftElbow = new THREE.Group(); leftElbow.position.set(0, -48, 0);
    const leftFore = new THREE.Mesh(new THREE.BoxGeometry(12, 42, 12), matLimb);
    leftFore.position.set(0, -21, 0);
    leftFore.name = "leftFore";
    leftElbow.add(leftFore);
    // left hand (small)
    const leftHand = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), matAccent);
    leftHand.position.set(0, -42, 0);
    leftHand.name="leftHand";
    leftElbow.add(leftHand);
    leftShoulder.add(leftElbow);
    g.add(leftShoulder);

    // right arm mirrored
    const rightShoulder = new THREE.Group();
    rightShoulder.position.set(46, 140, 0);
    rightShoulder.name = "rightShoulder";
    const rightUpper = new THREE.Mesh(new THREE.BoxGeometry(14, 48, 14), matLimb);
    rightUpper.position.set(0, -24, 0);
    rightUpper.name = "rightUpper";
    rightShoulder.add(rightUpper);

    const rightElbow = new THREE.Group(); rightElbow.position.set(0, -48, 0);
    const rightFore = new THREE.Mesh(new THREE.BoxGeometry(12, 42, 12), matLimb);
    rightFore.position.set(0, -21, 0);
    rightFore.name = "rightFore";
    const rightHand = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), matAccent);
    rightHand.position.set(0, -42, 0);
    rightHand.name="rightHand";
    rightElbow.add(rightFore); rightElbow.add(rightHand);
    rightShoulder.add(rightElbow);
    g.add(rightShoulder);

    // legs (simple)
    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(16, 70, 16), matLimb);
    leftLeg.position.set(-14, 50, 0);
    const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(16, 70, 16), matLimb);
    rightLeg.position.set(14, 50, 0);
    leftLeg.name="leftLeg"; rightLeg.name="rightLeg";
    g.add(leftLeg); g.add(rightLeg);

    // subtle rotation so avatar faces camera nicely
    g.rotation.y = Math.PI; // optional flip to face camera as "front"
    g.name = "avatarRoot";

    // add part refs for convenience
    g.parts = {
      torso, neck, head,
      leftShoulder, leftUpper, leftFore, leftHand,
      rightShoulder, rightUpper, rightFore, rightHand,
      leftLeg, rightLeg
    };

    // initial pose: arms relaxed slightly down
    leftShoulder.rotation.z = 0.25;
    rightShoulder.rotation.z = -0.25;
    leftElbow.rotation.z = 0.2;
    rightElbow.rotation.z = -0.2;

    return g;
  }

  // create avatar and add to scene
  const avatar = buildAvatar();
  avatar.position.set(0, -10, 0);
  scene.add(avatar);

  // attach to global so outside scripts can call applyAction
  window.__bci_avatar = window.__bci_avatar || {};
  window.__bci_avatar.avatar = avatar;

  // create helper function applyAction(action) where action in {'left','right','both','none'}
  // It will animate raising the appropriate forearm and hand rotation.
  window.__bci_avatar.applyAction = function(action, prob){
    // honor invert flag if set
    if (window.__bci_invert_hand) {
      if (action === 'left') action = 'right';
      else if (action === 'right') action = 'left';
    }

    // clamp and normalize
    if (!action) action = 'none';

    // store timestamp for potential cancel
    const now = performance.now();

    // animation parameters
    const raiseAngle = -1.5;   // shoulder rotation X to lift forward (-1.5 rad ~ 86°)
    const elbowCurl = 0.8;     // elbow bend
    const raiseTime = 300;     // ms to raise
    const holdTime = 700;      // hold ms
    const releaseTime = 300;   // ms to release

    // helper to tween simple linear
    function tween(part, prop, from, to, t){
      part[prop] = from + (to - from) * t;
    }

    // We'll animate using requestAnimationFrame and a small closure
    const leftSh = avatar.parts.leftShoulder;
    const leftEl = leftSh.children.find(c=>c.children && c.children.length); // not used; we track groups earlier
    // But we know our structure: leftShoulder -> leftUpper & leftElbow (second child is leftElbow)
    const leftElbowGroup = leftSh.children[1];
    const rightSh = avatar.parts.rightShoulder;
    const rightElbowGroup = rightSh.children[1];

    // store current rotations as base
    const base = {
      l_sh_z: leftSh.rotation.z, l_sh_x: leftSh.rotation.x, l_el_z: leftElbowGroup.rotation.z,
      r_sh_z: rightSh.rotation.z, r_sh_x: rightSh.rotation.x, r_el_z: rightElbowGroup.rotation.z
    };

    // compute which arms to animate
    const doLeft = (action === 'left' || action === 'both');
    const doRight = (action === 'right' || action === 'both');

    const startT = performance.now();

    function animateFrame(tms){
      const elapsed = tms - startT;

      // Left arm animation
      if (doLeft){
        if (elapsed <= raiseTime){
          const p = elapsed/raiseTime;
          leftSh.rotation.x = base.l_sh_x + (raiseAngle - base.l_sh_x) * p;
          leftElbowGroup.rotation.x = base.l_el_z + (elbowCurl - base.l_el_z) * p;
        } else if (elapsed <= raiseTime + holdTime){
          leftSh.rotation.x = raiseAngle;
          leftElbowGroup.rotation.x = elbowCurl;
        } else if (elapsed <= raiseTime + holdTime + releaseTime){
          const p = (elapsed - raiseTime - holdTime) / releaseTime;
          leftSh.rotation.x = raiseAngle + (base.l_sh_x - raiseAngle) * p;
          leftElbowGroup.rotation.x = elbowCurl + (base.l_el_z - elbowCurl) * p;
        } else {
          // finished, restore exactly
          leftSh.rotation.x = base.l_sh_x;
          leftElbowGroup.rotation.x = base.l_el_z;
        }
      }

      // Right arm animation (mirror)
      if (doRight){
        if (elapsed <= raiseTime){
          const p = elapsed/raiseTime;
          rightSh.rotation.x = base.r_sh_x + (-raiseAngle - base.r_sh_x) * p; // negative to lift other side
          rightElbowGroup.rotation.x = base.r_el_z + (-elbowCurl - base.r_el_z) * p;
        } else if (elapsed <= raiseTime + holdTime){
          rightSh.rotation.x = -raiseAngle;
          rightElbowGroup.rotation.x = -elbowCurl;
        } else if (elapsed <= raiseTime + holdTime + releaseTime){
          const p = (elapsed - raiseTime - holdTime) / releaseTime;
          rightSh.rotation.x = -raiseAngle + (base.r_sh_x + raiseAngle) * p;
          rightElbowGroup.rotation.x = -elbowCurl + (base.r_el_z + elbowCurl) * p;
        } else {
          rightSh.rotation.x = base.r_sh_x;
          rightElbowGroup.rotation.x = base.r_el_z;
        }
      }

      // stop condition: after full duration
      if (elapsed < raiseTime + holdTime + releaseTime){
        requestAnimationFrame(animateFrame);
      } else {
        // final restore to exact base values (safety)
        leftSh.rotation.x = base.l_sh_x; leftElbowGroup.rotation.x = base.l_el_z;
        rightSh.rotation.x = base.r_sh_x; rightElbowGroup.rotation.x = base.r_el_z;
      }
    }

    // kickstart
    requestAnimationFrame(animateFrame);
  };

  // expose simple helper to set status text
  function setStatus(action, prob, model){
    curAction.textContent = "Action: " + (action || "—");
    curProb.textContent = "Confidence: " + (prob == null ? "—" : (prob*100).toFixed(1) + "%");
    if (model) modelNameEl.textContent = model;
  }

  // ---- render loop ----
  function resizeRendererToDisplaySize() {
    const width = canvas.clientWidth || canvas.width;
    const height = canvas.clientHeight || canvas.height;
    const needResize = canvas.width !== width || canvas.height !== height;
    if (needResize) {
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }
    return needResize;
  }

  function renderLoop(t){
    resizeRendererToDisplaySize();
    if (controls && controls.update) controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(renderLoop);
  }
  requestAnimationFrame(renderLoop);

  // ---- server integration: upload & predict ----
  const API_UPLOAD = '/api/upload_predict';

  async function uploadAndPredict(file){
    serverRes.textContent = "(uploading...)";
    // Build form
    const fd = new FormData();
    fd.append('file', file);

    try {
      const r = await fetch(API_UPLOAD, { method: 'POST', body: fd });
      const text = await r.text();

      // If server didn't return JSON, show raw server HTML/text for debugging
      let data;
      try { data = JSON.parse(text); }
      catch(e){
        serverRes.textContent = "Server did not return JSON. Raw response:\n" + text;
        console.warn("Upload response not JSON:", text);
        return null;
      }

      // Expecting JSON like: {"action":"left","prob":0.78,"model":"...","pred_label":0}
      serverRes.textContent = JSON.stringify(data, null, 2);
      setStatus(data.action, data.prob, data.model || "(none)");
      return data;
    } catch (err) {
      serverRes.textContent = "Network error: " + String(err);
      console.error(err);
      return null;
    }
  }

  // Hook Upload button
  btnUpload.addEventListener('click', async ()=>{
    const f = fileInput.files && fileInput.files[0];
    if (!f) {
      serverRes.textContent = "No file selected. Choose a file first.";
      return;
    }

    btnUpload.disabled = true;
    const data = await uploadAndPredict(f);
    btnUpload.disabled = false;

    if (data && data.action) {
      // normalize action token (server might send numeric labels)
      let action = data.action;
      if (!action && typeof data.pred_label !== 'undefined') {
        // map numeric to action: assume 0->left,1->right (if different, change mapping in backend)
        action = data.pred_label === 0 ? 'left' : (data.pred_label === 1 ? 'right' : 'none');
      }
      // call avatar animate
      if (window.__bci_avatar && window.__bci_avatar.applyAction) {
        window.__bci_avatar.applyAction(action, data.prob);
      }
    }
  });

  // quick sample: click Next to apply a random action (for testing)
  btnNext.addEventListener('click', ()=> {
    const choices = ['left','right','both','none'];
    const pick = choices[Math.floor(Math.random()*choices.length)];
    setStatus(pick, null, "(local)");
    window.__bci_avatar.applyAction(pick, null);
  });

  // allow drag & drop file on canvas for convenience
  ;(function enableDragDrop(){
    const area = canvas;
    area.addEventListener('dragover', ev => { ev.preventDefault(); area.style.opacity = 0.9; });
    area.addEventListener('dragleave', ev => { ev.preventDefault(); area.style.opacity = 1; });
    area.addEventListener('drop', ev => {
      ev.preventDefault();
      area.style.opacity = 1;
      const f = ev.dataTransfer.files && ev.dataTransfer.files[0];
      if (f) {
        fileInput.files = ev.dataTransfer.files;
        serverRes.textContent = "File dropped: " + f.name + " — click Upload & Predict";
      }
    });
  })();

  // default UI text
  serverRes.textContent = "(no responses)";
  modelNameEl.textContent = "(none)";
  curAction.textContent = "Action: —";
  curProb.textContent = "Confidence: —";

  // make the avatar accessible for debugging in console
  window.__bci_avatar.scene = scene;
  window.__bci_avatar.camera = camera;
  window.__bci_avatar.renderer = renderer;

  // small helpful console output
  console.log("BCI avatar frontend initialized. Avatar object:", window.__bci_avatar);

})();
