(() => {
  const btnStart = document.getElementById("btnStart");
  const btnStop  = document.getElementById("btnStop");
  const statusEl = document.getElementById("status");
  const lastIdx  = document.getElementById("lastIdx");
  const lastPred = document.getElementById("lastPred");
  const lastProb = document.getElementById("lastProb");
  const pollMsEl = document.getElementById("pollMs");

  const avatar = document.getElementById("avatar");
  const stage  = document.getElementById("stage");
  let poller = null;
  let xPct = 50; // percent from left
  const stepBase = 0.8; // base percent step per tick

  function updateAvatar(pred, prob) {
    // pred: 0 -> move left; 1 -> move right
    // prob affects step size and opacity
    const strength = (prob == null) ? 0.6 : (0.4 + Math.min(Math.max(prob,0),1) * 1.6);
    const step = stepBase * strength;
    if (pred === 1) {
      xPct = Math.min(95, xPct + step);
      avatar.style.transform = `translate(-50%,-50%) translateX(${xPct - 50}%)`;
    } else {
      xPct = Math.max(5, xPct - step);
      avatar.style.transform = `translate(-50%,-50%) translateX(${xPct - 50}%)`;
    }
    // visual hint by opacity
    avatar.style.opacity = (prob==null ? 0.95 : (0.5 + 0.5 * Math.min(Math.max(prob,0),1)));
  }

  async function fetchNext() {
    try {
      const res = await fetch("/api/next");
      if (!res.ok) {
        statusEl.textContent = "Status: error fetching";
        return;
      }
      const j = await res.json();
      if (j.error) { statusEl.textContent = "Status: " + j.error; return; }
      lastIdx.textContent = j.idx;
      lastPred.textContent = j.pred;
      lastProb.textContent = j.prob == null ? "-" : j.prob.toFixed(3);
      updateAvatar(j.pred, j.prob);
    } catch (e) {
      console.error("fetch error", e);
      statusEl.textContent = "Status: fetch error";
    }
  }

  function startPoll() {
    if (poller) return;
    const ms = parseInt(pollMsEl.value || "200", 10);
    statusEl.textContent = "Status: running";
    btnStart.disabled = true;
    btnStop.disabled = false;
    // immediate fetch then interval
    fetchNext();
    poller = setInterval(fetchNext, Math.max(40, ms));
  }
  function stopPoll() {
    if (poller) { clearInterval(poller); poller = null; }
    statusEl.textContent = "Status: stopped";
    btnStart.disabled = false;
    btnStop.disabled = true;
  }

  btnStart.addEventListener("click", startPoll);
  btnStop.addEventListener("click", stopPoll);

  // allow arrow keys: left/right to manually move for demo
  window.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowLeft") { updateAvatar(0, 0.8); }
    if (ev.key === "ArrowRight") { updateAvatar(1, 0.8); }
  });

  // on load, ping health
  (async () => {
    try {
      const r = await fetch("/api/health"); const j = await r.json();
      statusEl.textContent = "Status: ready (rows=" + j.rows + ")";
    } catch(e) { statusEl.textContent = "Status: ready (no health)"; }
  })();
})();
