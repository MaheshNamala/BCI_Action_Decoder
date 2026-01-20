
// static/ui.js
(() => {
  // DOM
  const fileInput = document.getElementById('eegfile');
  const btnUpload = document.getElementById('btn-upload');
  const serverRes = document.getElementById('server-res');
  const currentAction = document.getElementById('current-action');
  const currentProb = document.getElementById('current-prob');
  const modelName = document.getElementById('modelVal');
  const autoToggle = document.getElementById('auto-toggle');
  const speedSlider = document.getElementById('speed');

  // avatar parts
  const leftUpper = document.getElementById('leftUpper');
  const leftLower = document.getElementById('leftLower');
  const leftHand = document.getElementById('leftHand');
  const rightUpper = document.getElementById('rightUpper');
  const rightLower = document.getElementById('rightLower');
  const rightHand = document.getElementById('rightHand');

  // helper: apply rotation around top of upper arm
  function setTransform(el, rotateDeg, translateY=0) {
    // rotate around top-left corner: use transform with translate to pivot about top middle
    el.setAttribute('transform', `rotate(${rotateDeg} 0 0) translate(0 ${translateY})`);
  }

  // initial neutral
  setTransform(leftUpper, 0);
  setTransform(rightUpper, 0);

  // animate helpers: smoothly tween
  let animFrame = null;
  function animateArm(targets /* { side:'left'|'right', angle:deg } */, duration=500) {
    // targets array of {el, from, to}
    const start = performance.now();
    function step(t) {
      const p = Math.min(1, (t - start) / duration);
      for (const obj of targets) {
        const v = obj.from + (obj.to - obj.from) * easeOutQuad(p);
        obj.el.setAttribute('transform', `rotate(${v} ${obj.pivotX || 0} ${obj.pivotY || 0})`);
      }
      if (p < 1) animFrame = requestAnimationFrame(step);
    }
    if (animFrame) cancelAnimationFrame(animFrame);
    animFrame = requestAnimationFrame(step);
  }
  function easeOutQuad(x){ return 1 - (1 - x)*(1 - x) }

  // move hands according to action
  function applyAction(action, prob=NaN) {
    currentAction.textContent = `Action: ${action || '—'}`;
    currentProb.textContent = Number.isFinite(prob) ? `Confidence: ${(prob*100).toFixed(1)}%` : 'Confidence: —';
    // MAP SERVER RESPONSE -> visual actions (ensure left -> left hand, right -> right hand)
    // action may be: 'left', 'right', 'both', 'none' (change as per server)
    const speed = Number(speedSlider.value) || 1;
    const dur = Math.max(200, 700 / speed);

    if (action === 'left') {
      // lift left arm up (rotate -60 deg), right arm neutral
      animateArm([
        { el: leftUpper, from: parseFloat(leftUpper.getAttribute('data-angle') || '0'), to: -60, pivotX: 0, pivotY: 0 },
        { el: leftLower, from: parseFloat(leftLower.getAttribute('data-angle') || '0'), to: -15, pivotX: 0, pivotY: 0 },
        { el: rightUpper, from: parseFloat(rightUpper.getAttribute('data-angle') || '0'), to: 0, pivotX: 0, pivotY: 0 },
        { el: rightLower, from: parseFloat(rightLower.getAttribute('data-angle') || '0'), to: 0, pivotX: 0, pivotY: 0 }
      ], dur);
    } else if (action === 'right') {
      animateArm([
        { el: rightUpper, from: parseFloat(rightUpper.getAttribute('data-angle') || '0'), to: -60, pivotX: 0, pivotY: 0 },
        { el: rightLower, from: parseFloat(rightLower.getAttribute('data-angle') || '0'), to: -15, pivotX: 0, pivotY: 0 },
        { el: leftUpper, from: parseFloat(leftUpper.getAttribute('data-angle') || '0'), to: 0, pivotX: 0, pivotY: 0 },
        { el: leftLower, from: parseFloat(leftLower.getAttribute('data-angle') || '0'), to: 0, pivotX: 0, pivotY: 0 }
      ], dur);
    } else if (action === 'both') {
      animateArm([
        { el: leftUpper, from: parseFloat(leftUpper.getAttribute('data-angle') || '0'), to: -50, pivotX: 0, pivotY: 0 },
        { el: rightUpper, from: parseFloat(rightUpper.getAttribute('data-angle') || '0'), to: -50, pivotX: 0, pivotY: 0 }
      ], dur);
    } else {
      // none / neutral
      animateArm([
        { el: leftUpper, from: parseFloat(leftUpper.getAttribute('data-angle') || '0'), to: 0, pivotX: 0, pivotY: 0 },
        { el: leftLower, from: parseFloat(leftLower.getAttribute('data-angle') || '0'), to: 0, pivotX: 0, pivotY: 0 },
        { el: rightUpper, from: parseFloat(rightUpper.getAttribute('data-angle') || '0'), to: 0, pivotX: 0, pivotY: 0 },
        { el: rightLower, from: parseFloat(rightLower.getAttribute('data-angle') || '0'), to: 0, pivotX: 0, pivotY: 0 }
      ], dur);
    }

    // store current angles as attributes for next tween
    setTimeout(()=> {
      leftUpper.setAttribute('data-angle', leftUpper.getAttribute('transform').match(/rotate\(([-0-9.]+)/)?.[1] || '0');
      rightUpper.setAttribute('data-angle', rightUpper.getAttribute('transform').match(/rotate\(([-0-9.]+)/)?.[1] || '0');
      // lower arms default to 0 (we animate upper mostly)
      leftLower.setAttribute('data-angle', leftLower.getAttribute('transform').match(/rotate\(([-0-9.]+)/)?.[1] || '0');
      rightLower.setAttribute('data-angle', rightLower.getAttribute('transform').match(/rotate\(([-0-9.]+)/)?.[1] || '0');
    }, dur + 30);
  }

  // default neutral state
  leftUpper.setAttribute('data-angle', '0');
  rightUpper.setAttribute('data-angle', '0');
  leftLower.setAttribute('data-angle', '0');
  rightLower.setAttribute('data-angle', '0');

  // Upload logic: send to server endpoint /api/upload_predict (POST multipart/form-data)
  const API_UPLOAD = '/api/upload_predict'; // must exist in your Flask app

  btnUpload.addEventListener('click', () => {
    const f = fileInput.files[0];
    if (!f) {
      alert('Choose a file (.edf/.gdf/.npy) first');
      return;
    }
    sendFileAndPredict(f);
  });

  async function sendFileAndPredict(file) {
    serverRes.textContent = 'Uploading...';
    try {
      const fd = new FormData();
      fd.append('file', file);
      const resp = await fetch(API_UPLOAD, { method: 'POST', body: fd });
      const json = await resp.json();
      // display raw JSON
      serverRes.textContent = JSON.stringify(json, null, 2);
      modelName.textContent = json.model ?? '(server)';
      // Translate server fields to actions:
      // Expect json.action to be 'left'|'right'|'both'|'none' or maybe label values like 0/1
      const act = mapServerToAction(json);
      applyAction(act, json.prob ?? json.confidence ?? null);
    } catch (err) {
      console.error(err);
      serverRes.textContent = 'ERROR: ' + (err.message || String(err));
    }
  }

  // Map server response to our action keywords (ensure left->left)
  function mapServerToAction(json) {
    // common possibilities:
    // - json.action: 'left'/'right'/'both'/'none'
    // - json.label: 'left_hand'/'right_hand'
    // - json.pred or json.class: 0/1 where 0->left,1->right (adjust here if your mapping differs)
    if (!json) return 'none';
    if (json.action) {
      const a = String(json.action).toLowerCase();
      if (a.includes('left')) return 'left';
      if (a.includes('right')) return 'right';
      if (a.includes('both')) return 'both';
      return 'none';
    }
    if (json.label) {
      const a = String(json.label).toLowerCase();
      if (a.includes('left')) return 'left';
      if (a.includes('right')) return 'right';
      return 'none';
    }
    // numeric predictions - adjust mapping to your setup:
    if (typeof json.pred !== 'undefined') {
      // assume pred 0 -> left, 1 -> right (change if opposite)
      if (json.pred === 0 || json.pred === '0') return 'left';
      if (json.pred === 1 || json.pred === '1') return 'right';
    }
    if (typeof json.class !== 'undefined') {
      if (json.class === 0) return 'left';
      if (json.class === 1) return 'right';
    }
    return 'none';
  }

  // Optional: auto-play demo (if server returns multiple frames, you can call applyAction repeatedly)
  autoToggle.addEventListener('change', () => {
    // no-op here; could implement polling if you want
  });

  // Expose applyAction for debugging
  window._applyAction = applyAction;
})();
