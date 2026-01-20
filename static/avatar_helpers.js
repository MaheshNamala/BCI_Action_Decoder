// static/avatar_helpers.js
(function (global) {
  const Avatar = {};
  Avatar.ready = false;

  Avatar.init = function (canvas) {
    if (typeof THREE === 'undefined') {
      console.error('three.js not loaded');
      return;
    }
    this.canvas = canvas;
    // renderer
    this.renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(window.devicePixelRatio || 1);
    this._resize();
    // scene & camera
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b2746); // darker behind avatar for contrast

    this.camera = new THREE.PerspectiveCamera(40, canvas.clientWidth / canvas.clientHeight, 1, 2000);
    this.camera.position.set(0, 160, 380);

    // controls (optional, lightweight)
    if (THREE.OrbitControls) {
      this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enablePan = false;
      this.controls.minDistance = 200;
      this.controls.maxDistance = 800;
      this.controls.target.set(0, 110, 0);
      this.controls.update();
    }

    // lights
    const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.1);
    hemi.position.set(0, 300, 0);
    this.scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 0.8);
    dir.position.set(100, 200, 100);
    this.scene.add(dir);

    // ground + grid for depth reference
    const grid = new THREE.GridHelper(600, 12, 0x274b71, 0x183443);
    grid.position.y = 0;
    this.scene.add(grid);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1200, 1200),
      new THREE.MeshBasicMaterial({ color: 0x071726, opacity: 0.2, transparent: true })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -10;
    this.scene.add(ground);

    // Build a simple faceless humanoid that is visible on dark background
    const mat = new THREE.MeshStandardMaterial({ color: 0xd6e8ff, roughness: 0.8, metalness: 0.05 });
    const body = new THREE.Group();

    // torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(60, 100, 30), mat);
    torso.position.set(0, 110, 0);
    body.add(torso);

    // head (faceless box slightly darker)
    const head = new THREE.Mesh(new THREE.BoxGeometry(40, 40, 40), new THREE.MeshStandardMaterial({ color: 0xc7dff6 }));
    head.position.set(0, 170, 0);
    body.add(head);

    // LEFT upper arm (pivot at shoulder)
    const leftUpper = new THREE.Mesh(new THREE.BoxGeometry(16, 60, 16), mat);
    leftUpper.position.set(-50, 135, 0);
    leftUpper.geometry.translate(0, -30, 0);
    leftUpper.name = 'leftUpper';
    body.add(leftUpper);

    // LEFT lower arm
    const leftLower = new THREE.Mesh(new THREE.BoxGeometry(14, 50, 14), mat);
    leftLower.position.set(-50, 90, 0);
    leftLower.geometry.translate(0, -25, 0);
    leftLower.name = 'leftLower';
    body.add(leftLower);

    // RIGHT upper arm
    const rightUpper = new THREE.Mesh(new THREE.BoxGeometry(16, 60, 16), mat);
    rightUpper.position.set(50, 135, 0);
    rightUpper.geometry.translate(0, -30, 0);
    rightUpper.name = 'rightUpper';
    body.add(rightUpper);

    // RIGHT lower arm
    const rightLower = new THREE.Mesh(new THREE.BoxGeometry(14, 50, 14), mat);
    rightLower.position.set(50, 90, 0);
    rightLower.geometry.translate(0, -25, 0);
    rightLower.name = 'rightLower';
    body.add(rightLower);

    this.body = body;
    this.scene.add(body);

    // initial state
    this.state = {
      leftUp: 0,
      rightUp: 0,
      idleT: 0
    };

    // animation loop
    const self = this;
    this._anim = function () {
      self._resize(); // keep renderer up-to-date (cheap)
      // idle breathing sway
      self.state.idleT += 0.01;
      const bob = Math.sin(self.state.idleT) * 0.5;
      self.body.rotation.y = bob * 0.02;

      // LEFT target rotation
      const LU = self.scene.getObjectByName('leftUpper');
      const LL = self.scene.getObjectByName('leftLower');
      const RU = self.scene.getObjectByName('rightUpper');
      const RL = self.scene.getObjectByName('rightLower');

      // target angles (only Z rotation used to lift sideways)
      const leftTarget = self.state.leftUp ? -1.3 : 0;   // negative = lift left arm upward
      const rightTarget = self.state.rightUp ? 1.3 : 0;  // positive = lift right arm upward

      if (LU) LU.rotation.z += (leftTarget - LU.rotation.z) * 0.16;
      if (LL) LL.rotation.z += ((leftTarget * 0.45) - LL.rotation.z) * 0.16;

      if (RU) RU.rotation.z += (rightTarget - RU.rotation.z) * 0.16;
      if (RL) RL.rotation.z += ((rightTarget * 0.45) - RL.rotation.z) * 0.16;

      self.renderer.render(self.scene, self.camera);
      requestAnimationFrame(self._anim);
    };

    this.ready = true;
    requestAnimationFrame(this._anim);

    // window resize handling
    window.addEventListener('resize', () => { this._resize(); });
  };

  Avatar._resize = function () {
    if (!this.canvas) return;
    const w = this.canvas.clientWidth || this.canvas.width || 800;
    const h = this.canvas.clientHeight || this.canvas.height || 600;
    if (this.renderer) {
      this.renderer.setSize(w, h, false);
    }
    if (this.camera) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
  };

  Avatar.applyAction = function (action) {
    if (!this.ready) return;
    // reset both then apply only the requested arm
    this.state.leftUp = 0;
    this.state.rightUp = 0;

    // Accept actions: 'left', 'right', 'none'
    if (action === 'left') {
      this.state.leftUp = 1;
    } else if (action === 'right') {
      this.state.rightUp = 1;
    } else {
      // none: keep both down
    }
  };

  window.AvatarController = Avatar;
})(window);
