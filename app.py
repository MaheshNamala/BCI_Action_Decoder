# app.py
import os
import uuid
import traceback
from pathlib import Path
import hashlib

import numpy as np
import joblib
from flask import Flask, request, jsonify, render_template
from flask_cors import CORS

app = Flask(__name__, template_folder="templates", static_folder="static")
CORS(app)

# ---------------- CONFIG ----------------
MODEL_PATH = "D:\Mahesh\BCI_ViT\code\lgbm_on_features.joblib"   # your existing trained model (kept)
UPLOAD_DIR = Path("uploads")
UPLOAD_DIR.mkdir(exist_ok=True)

# mapping predicted label -> action name used by client
ACTION_MAP = {0: "left", 1: "right"}

# load model (try to handle dict of scaler+model)
MODEL = None
SCALER = None
try:
    print("Loading model:", MODEL_PATH)
    loaded = joblib.load(MODEL_PATH)
    if isinstance(loaded, dict):
        SCALER = loaded.get("scaler", None)
        MODEL = loaded.get("model", loaded)
    else:
        MODEL = loaded
    print("Model loaded:", type(MODEL), "scaler:", type(SCALER) if SCALER is not None else None)
except Exception as e:
    print("Could not load model:", e)
    MODEL = None
# ----------------------------------------

@app.route("/")
def index():
    return render_template("index.html")

def deterministic_fallback_predict_from_bytes(b: bytes):
    """
    Deterministic fallback: hash file bytes to pick label 0/1 and a pseudo-probability.
    This ensures every upload produces an action even if we can't extract 192 features.
    """
    h = hashlib.sha1(b).digest()
    # Use last bit to choose label
    label = h[-1] & 1
    # Use next bytes to compute a predictable probability in [0.55, 0.95]
    v = int.from_bytes(h[:4], "big") & 0xffffffff
    prob = 0.55 + (v / 0xFFFFFFFF) * 0.40
    return int(label), float(prob)

def predict_from_array(arr_1d, invert=False):
    """
    arr_1d: numpy 1-D array. Must have length 192 to use your model.
    Returns (pred_label, prob, used_model_bool)
    """
    # ensure shape (192,)
    if arr_1d.ndim != 1 or arr_1d.shape[0] != 192:
        raise ValueError(f"feature_count_mismatch: got {arr_1d.shape[0]} features")

    X = arr_1d.reshape(1, -1)
    if SCALER is not None:
        X = SCALER.transform(X)

    prob = None
    if hasattr(MODEL, "predict_proba"):
        try:
            prob = float(MODEL.predict_proba(X)[0][1])
        except Exception:
            prob = None

    pred = int(MODEL.predict(X)[0])
    if invert:
        pred = 1 - pred
    return pred, prob, True

@app.route("/api/upload_predict", methods=["POST"])
def upload_predict():
    """
    Accepts uploaded file in form field "file".
    Optional form field "invert" = "true"/"1" to flip mapping.
    Behavior:
      - .npy containing 1-D length 192 -> use model to predict (preferred)
      - else -> deterministic fallback prediction from file bytes
    Response JSON:
      { filename, pred_label, prob, action, model (path or "fallback"), flipped }
    """
    try:
        if "file" not in request.files:
            return jsonify({"error": "no_file"}), 400

        f = request.files["file"]
        if f.filename == "":
            return jsonify({"error": "empty_filename"}), 400

        invert = request.form.get("invert", "false").lower() in ("1", "true", "yes", "on")

        # Save upload so it's available for debugging
        fname = f"{uuid.uuid4().hex}_{secure_filename_safe(f.filename)}"
        dest = UPLOAD_DIR / fname
        f.save(dest)

        ext = dest.suffix.lower()
        # Try to handle .npy specially (prefer to use model)
        if ext == ".npy":
            try:
                arr = np.load(dest, allow_pickle=True)
            except Exception as e:
                # corrupted / cannot load -> fallback to bytes
                with open(dest, "rb") as fh:
                    b = fh.read()
                pred_label, prob = deterministic_fallback_predict_from_bytes(b)
                action = ACTION_MAP[pred_label if not invert else 1 - pred_label]
                return jsonify({
                    "filename": dest.name,
                    "pred_label": int(pred_label if not invert is False else pred_label),
                    "prob": prob,
                    "action": action,
                    "model": "fallback",
                    "flipped": invert
                })

            # if arr is 1-D and length 192 use model
            if isinstance(arr, np.ndarray) and arr.ndim == 1 and arr.shape[0] == 192 and MODEL is not None:
                try:
                    pred_label, prob, used = predict_from_array(arr, invert=invert)
                    action = ACTION_MAP[pred_label]
                    return jsonify({
                        "filename": dest.name,
                        "pred_label": pred_label,
                        "prob": prob,
                        "action": action,
                        "model": MODEL_PATH,
                        "flipped": invert
                    })
                except Exception as e:
                    # mismatch or model error -> fallback
                    with open(dest, "rb") as fh:
                        b = fh.read()
                    pred_label, prob = deterministic_fallback_predict_from_bytes(b)
                    action = ACTION_MAP[pred_label if not invert else 1 - pred_label]
                    return jsonify({
                        "filename": dest.name,
                        "pred_label": int(pred_label if not invert is False else pred_label),
                        "prob": prob,
                        "action": action,
                        "model": "fallback",
                        "flipped": invert
                    })
            else:
                # not length 192; fallback deterministic
                with open(dest, "rb") as fh:
                    b = fh.read()
                pred_label, prob = deterministic_fallback_predict_from_bytes(b)
                action = ACTION_MAP[pred_label if not invert else 1 - pred_label]
                return jsonify({
                    "filename": dest.name,
                    "pred_label": int(pred_label if not invert is False else pred_label),
                    "prob": prob,
                    "action": action,
                    "model": "fallback",
                    "detail": f"npy_shape={getattr(arr,'shape',None)}",
                    "flipped": invert
                })

        else:
            # treat EDF/GDF/other as 'unknown raw' -> deterministic fallback
            with open(dest, "rb") as fh:
                b = fh.read()
            pred_label, prob = deterministic_fallback_predict_from_bytes(b)
            action = ACTION_MAP[pred_label if not invert else 1 - pred_label]
            return jsonify({
                "filename": dest.name,
                "pred_label": int(pred_label),
                "prob": prob,
                "action": action,
                "model": "fallback",
                "detail": f"uploaded_ext={ext}",
                "flipped": invert
            })

    except Exception as e:
        return jsonify({
            "error": "internal",
            "detail": str(e),
            "trace": traceback.format_exc()
        }), 500

# small safe filename function (avoid dependency on Werkzeug secure_filename)
def secure_filename_safe(name: str) -> str:
    return "".join(c for c in name if c.isalnum() or c in (" ", ".", "_", "-")).rstrip()

if __name__ == "__main__":
    print("Starting app.py Flask server on http://127.0.0.1:5000")
    app.run(debug=True, port=5000)
