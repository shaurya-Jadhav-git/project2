/**
 * Silent Voice AI Gesture Engine (Upgraded with Rich Pose Geometry)
 * - Uses MediaPipe Hands 21 3D landmarks + TensorFlow.js RBF similarity scoring.
 * - Extracts 20-dim anatomical vector: finger extensions, pinch distances, per-finger
 *   3D joint bend angles (MCP/PIP/DIP), thumb-across-palm contact, spread, uprightness,
 *   and 3D palm orientation normal.
 * - Compiles active prototypes dynamically from SV_SIGNS_PAYLOAD entries with camera_supported === true,
 *   keeping camera_supported strictly honest (never matching visual-only / dynamic / occluded signs).
 * - Uses an interpretable landmark RBF similarity model, not a trained TensorFlow classifier.
 * - Requires a confidence threshold and a runner-up margin before emitting a recognition.
 */
(function () {
  const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20],
    [0, 17],
  ];

  // Fallback minimal static prototypes when SV_SIGNS_PAYLOAD is absent
  const FALLBACK_CAMERA_PROTOTYPES = [
    { key: "LOVE", label: "I Love You", group: "word", sign_language: "ASL", fingers: [1, 1, 0, 0, 1], thumbContact: "none", palmFacing: "forward", spread: 0.45 },
    { key: "A", label: "A", group: "alphabet", sign_language: "ASL", fingers: [0.85, 0, 0, 0, 0], thumbContact: "side_index", palmFacing: "forward", spread: 0.05 },
    { key: "B", label: "B", group: "alphabet", sign_language: "ASL", fingers: [0.1, 1, 1, 1, 1], thumbContact: "across_palm", palmFacing: "forward", spread: 0.04 },
    { key: "C", label: "C", group: "alphabet", sign_language: "ASL", fingers: [0.65, 0.56, 0.55, 0.52, 0.48], thumbContact: "none", palmFacing: "side_left", spread: 0.14 },
    { key: "D", label: "D", group: "alphabet", sign_language: "ASL", fingers: [0.4, 1, 0.34, 0.32, 0.30], thumbContact: "middle_tip", palmFacing: "forward", spread: 0.1 },
    { key: "E", label: "E", group: "alphabet", sign_language: "ASL", fingers: [0.16, 0.24, 0.24, 0.24, 0.22], thumbContact: "tucked", palmFacing: "forward", spread: 0.06 },
    { key: "F", label: "F", group: "alphabet", sign_language: "ASL", fingers: [0.46, 0.46, 1, 1, 1], thumbContact: "index_tip", palmFacing: "forward", spread: 0.4 },
    { key: "I", label: "I", group: "alphabet", sign_language: "ASL", fingers: [0.2, 0, 0, 0, 1], thumbContact: "across_palm", palmFacing: "forward", spread: 0.08 },
    { key: "L", label: "L", group: "alphabet", sign_language: "ASL", fingers: [1, 1, 0, 0, 0], thumbContact: "none", palmFacing: "forward", spread: 0.52 },
    { key: "O", label: "O", group: "alphabet", sign_language: "ASL", fingers: [0.54, 0.5, 0.48, 0.46, 0.44], thumbContact: "all_tips", palmFacing: "side_left", spread: 0.06 },
    { key: "S", label: "S", group: "alphabet", sign_language: "ASL", fingers: [0.22, 0, 0, 0, 0], thumbContact: "across_palm", palmFacing: "forward", spread: 0.04 },
    { key: "U", label: "U", group: "alphabet", sign_language: "ASL", fingers: [0.2, 1, 1, 0, 0], thumbContact: "across_palm", palmFacing: "forward", spread: 0.03 },
    { key: "V", label: "V", group: "alphabet", sign_language: "ASL", fingers: [0.2, 1, 1, 0, 0], thumbContact: "across_palm", palmFacing: "forward", spread: 0.68 },
    { key: "W", label: "W", group: "alphabet", sign_language: "ASL", fingers: [0.2, 1, 1, 1, 0], thumbContact: "pinky_tip", palmFacing: "forward", spread: 0.52 },
    { key: "Y", label: "Y", group: "alphabet", sign_language: "ASL", fingers: [1, 0, 0, 0, 1], thumbContact: "none", palmFacing: "forward", spread: 0.4 },
    { key: "0", label: "0", group: "number", sign_language: "ASL", fingers: [0.56, 0.54, 0.52, 0.5, 0.48], thumbContact: "all_tips", palmFacing: "side_left", spread: 0.05 },
    { key: "1", label: "1", group: "number", sign_language: "ASL", fingers: [0.24, 1, 0, 0, 0], thumbContact: "across_palm", palmFacing: "inward", spread: 0.08 },
    { key: "2", label: "2", group: "number", sign_language: "ASL", fingers: [0.2, 1, 1, 0, 0], thumbContact: "across_palm", palmFacing: "inward", spread: 0.6 },
    { key: "3", label: "3", group: "number", sign_language: "ASL", fingers: [1, 1, 1, 0, 0], thumbContact: "none", palmFacing: "inward", spread: 0.46 },
    { key: "4", label: "4", group: "number", sign_language: "ASL", fingers: [0.1, 1, 1, 1, 1], thumbContact: "across_palm", palmFacing: "inward", spread: 0.38 },
    { key: "5", label: "5", group: "number", sign_language: "ASL", fingers: [1, 1, 1, 1, 1], thumbContact: "none", palmFacing: "inward", spread: 0.65 },
    { key: "6", label: "6", group: "number", sign_language: "ASL", fingers: [0.36, 1, 1, 1, 0.36], thumbContact: "pinky_tip", palmFacing: "forward", spread: 0.38 },
    { key: "7", label: "7", group: "number", sign_language: "ASL", fingers: [0.36, 1, 1, 0.36, 1], thumbContact: "ring_tip", palmFacing: "forward", spread: 0.36 },
    { key: "8", label: "8", group: "number", sign_language: "ASL", fingers: [0.38, 1, 0.38, 1, 1], thumbContact: "middle_tip", palmFacing: "forward", spread: 0.36 },
    { key: "9", label: "9", group: "number", sign_language: "ASL", fingers: [0.46, 0.46, 1, 1, 1], thumbContact: "index_tip", palmFacing: "outward", spread: 0.32 },
  ];

  function dist3D(a, b) {
    const dx = (a.x || 0) - (b.x || 0);
    const dy = (a.y || 0) - (b.y || 0);
    const dz = (a.z || 0) - (b.z || 0);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  function clamp01(v) {
    return Math.max(0, Math.min(1, v));
  }

  function angleBetweenDeg(v1, v2) {
    const m1 = Math.sqrt(v1.x * v1.x + v1.y * v1.y + v1.z * v1.z);
    const m2 = Math.sqrt(v2.x * v2.x + v2.y * v2.y + v2.z * v2.z);
    if (m1 < 1e-6 || m2 < 1e-6) return 0;
    const dot = (v1.x * v2.x + v1.y * v2.y + v1.z * v2.z) / (m1 * m2);
    const c = Math.max(-1, Math.min(1, dot));
    return (Math.acos(c) * 180) / Math.PI;
  }

  function jointFlexRatio(landmarks, i0, i1, i2, i3) {
    const v1 = {
      x: landmarks[i1].x - landmarks[i0].x,
      y: landmarks[i1].y - landmarks[i0].y,
      z: (landmarks[i1].z || 0) - (landmarks[i0].z || 0),
    };
    const v2 = {
      x: landmarks[i2].x - landmarks[i1].x,
      y: landmarks[i2].y - landmarks[i1].y,
      z: (landmarks[i2].z || 0) - (landmarks[i1].z || 0),
    };
    const v3 = {
      x: landmarks[i3].x - landmarks[i2].x,
      y: landmarks[i3].y - landmarks[i2].y,
      z: (landmarks[i3].z || 0) - (landmarks[i2].z || 0),
    };
    const a1 = angleBetweenDeg(v1, v2);
    const a2 = angleBetweenDeg(v2, v3);
    return clamp01((a1 + a2) / 165.0);
  }

  function computePalmNormal(landmarks, handedness) {
    const w = landmarks[0];
    const iMcp = landmarks[5];
    const pMcp = landmarks[17];
    const u = { x: iMcp.x - w.x, y: iMcp.y - w.y, z: (iMcp.z || 0) - (w.z || 0) };
    const v = { x: pMcp.x - w.x, y: pMcp.y - w.y, z: (pMcp.z || 0) - (w.z || 0) };
    // Cross product u x v
    let nx = u.y * v.z - u.z * v.y;
    let ny = u.z * v.x - u.x * v.z;
    let nz = u.x * v.y - u.y * v.x;
    const isLeft = String(handedness || "").toLowerCase() === "left";
    if (!isLeft) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    const mag = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    // Flip sign convention so facing webcam (+toward viewer in MediaPipe negative Z -> positive nx/nz)
    return [nx / mag, ny / mag, -nz / mag];
  }

  /**
   * Extract 20-dim biomechanical + joint-angle + thumb-position + palm-orientation vector from 21 landmarks.
   */
  function extractFeatures(landmarks, handedness = "Right") {
    if (!landmarks || landmarks.length < 21) return null;
    const wrist = landmarks[0];
    const midMcp = landmarks[9];
    const palmScale = Math.max(0.04, dist3D(wrist, midMcp));

    const fingerExt = (mcpIdx, tipIdx) => {
      const mcpDist = Math.max(0.02, dist3D(wrist, landmarks[mcpIdx]));
      const tipDist = dist3D(wrist, landmarks[tipIdx]);
      return clamp01((tipDist / mcpDist - 0.92) / 1.02);
    };

    const thumbTip = landmarks[4];
    const thumbSpread = dist3D(thumbTip, landmarks[17]) / palmScale;
    const thumbExt = clamp01((thumbSpread - 0.52) / 1.15);

    const indexExt = fingerExt(5, 8);
    const middleExt = fingerExt(9, 12);
    const ringExt = fingerExt(13, 16);
    const pinkyExt = fingerExt(17, 20);

    const pinch = (tipIdx) => clamp01(1 - dist3D(thumbTip, landmarks[tipIdx]) / (palmScale * 0.92));
    const idxMidSpread = clamp01(dist3D(landmarks[8], landmarks[12]) / (palmScale * 0.9));
    const uprightness = clamp01(((wrist.y - midMcp.y) / palmScale) * 0.55 + 0.5);

    // 5 finger 3D joint flexion ratios (0=straight, 1=tightly flexed)
    const jThumb = jointFlexRatio(landmarks, 1, 2, 3, 4);
    const jIndex = jointFlexRatio(landmarks, 5, 6, 7, 8);
    const jMiddle = jointFlexRatio(landmarks, 9, 10, 11, 12);
    const jRing = jointFlexRatio(landmarks, 13, 14, 15, 16);
    const jPinky = jointFlexRatio(landmarks, 17, 18, 19, 20);

    // Thumb crossing across front vs lateral resting (A vs S vs E)
    const thumbNearMiddlePip = clamp01(1 - dist3D(thumbTip, landmarks[10]) / (palmScale * 0.85));
    const thumbNearIndexMcp = clamp01(1 - dist3D(thumbTip, landmarks[5]) / (palmScale * 0.75));
    const thumbAcrossScore = clamp01(0.5 + (thumbNearMiddlePip - thumbNearIndexMcp) * 0.9);

    const pNorm = computePalmNormal(landmarks, handedness);
    const pNx01 = clamp01(0.5 + 0.5 * pNorm[0]);
    const pNy01 = clamp01(0.5 + 0.5 * (-pNorm[1]));
    const pNz01 = clamp01(0.5 + 0.5 * pNorm[2]);

    return [
      thumbExt,
      indexExt,
      middleExt,
      ringExt,
      pinkyExt,
      pinch(8),
      pinch(12),
      pinch(16),
      pinch(20),
      jThumb,
      jIndex,
      jMiddle,
      jRing,
      jPinky,
      thumbAcrossScore,
      idxMidSpread,
      uprightness,
      pNx01,
      pNy01,
      pNz01,
    ];
  }

  function palmFacingToNormal01(facing) {
    if (facing === "inward" || facing === "body") return [0.5, 0.5, 0.14];
    if (facing === "side_left") return [0.18, 0.5, 0.62];
    if (facing === "side_right") return [0.82, 0.5, 0.62];
    if (facing === "outward") return [0.72, 0.5, 0.82];
    if (facing === "down") return [0.5, 0.15, 0.60];
    if (facing === "up") return [0.5, 0.85, 0.60];
    return [0.5, 0.5, 0.88]; // forward
  }

  function vectorFromSignEntry(sign) {
    const pose = sign.pose || {};
    const rh = pose.right_hand || {};
    const exts = rh.fingers_ext || (sign.fingers || [0.5, 0.5, 0.5, 0.5, 0.5]).map((v) => (v ? 0.95 : 0.14));
    const contact = (rh.thumb_position && rh.thumb_position.contact) || sign.thumbContact || "none";
    const palmFacing = (rh.palm_orientation && rh.palm_orientation.facing) || sign.palmFacing || "forward";
    const spread = rh.spread !== undefined ? rh.spread : (sign.spread ?? 0.25);

    const pinchIdx = contact === "index_tip" || contact === "all_tips" ? 0.88 : 0.18;
    const pinchMid = contact === "middle_tip" || contact === "all_tips" ? 0.86 : 0.18;
    const pinchRing = contact === "ring_tip" || contact === "all_tips" ? 0.84 : 0.16;
    const pinchPinky = contact === "pinky_tip" || contact === "all_tips" ? 0.82 : 0.15;

    const joints = rh.joints || {};
    const fnameList = ["thumb", "index", "middle", "ring", "pinky"];
    const jRatios = fnameList.map((fn, i) => {
      if (joints[fn]) {
        return clamp01(((joints[fn].pip || 0) + (joints[fn].dip || 0)) / 185.0);
      }
      return clamp01(1.0 - (exts[i] ?? 0.5));
    });

    let thumbAcross = 0.5;
    if (contact === "across_palm" || contact === "tucked") thumbAcross = 0.82;
    else if (contact === "side_index" || contact === "none") thumbAcross = 0.20;

    const [pNx, pNy, pNz] = palmFacingToNormal01(palmFacing);
    const uprightness = palmFacing === "down" ? 0.2 : 0.92;

    return [
      exts[0] ?? 0.5,
      exts[1] ?? 0.5,
      exts[2] ?? 0.5,
      exts[3] ?? 0.5,
      exts[4] ?? 0.5,
      pinchIdx,
      pinchMid,
      pinchRing,
      pinchPinky,
      jRatios[0],
      jRatios[1],
      jRatios[2],
      jRatios[3],
      jRatios[4],
      thumbAcross,
      clamp01(spread),
      uprightness,
      pNx,
      pNy,
      pNz,
    ];
  }

  class GestureClassifier {
    constructor() {
      this.prototypes = [];
      this.tfReady = false;
      this.model = null;
      this.frameBuffer = [];
      this.maxFrameBuffer = 24;
      this.reloadPrototypes();
      this.buildTfModel();
    }

    reloadPrototypes() {
      const payload = typeof window !== "undefined" ? window.SV_SIGNS_PAYLOAD : null;
      if (payload && Array.isArray(payload.alphabets)) {
        const all = [
          ...(payload.words || []),
          ...(payload.alphabets || []),
          ...(payload.numbers || []),
          ...(payload.phrases || []),
          ...(payload.isl_signs || []),
        ];
        // Keep camera_supported honest: compile prototypes ONLY for camera_supported === true signs
        this.prototypes = all
          .filter((s) => Boolean(s.camera_supported))
          .map((s) => ({
            key: s.key,
            label: s.label,
            group: s.category || "custom",
            sign_language: s.sign_language || "ASL",
            verification_status: s.verification_status || "unverified",
            vec: vectorFromSignEntry(s),
          }));
        return;
      }

      this.prototypes = FALLBACK_CAMERA_PROTOTYPES.map((item) => ({
        key: item.key,
        label: item.label,
        group: item.group,
        sign_language: item.sign_language || "ASL",
        verification_status: "unverified",
        vec: vectorFromSignEntry(item),
      }));
    }

    buildTfModel() {
      if (typeof window === "undefined" || !window.tf) {
        this.tfReady = false;
        return;
      }
      this.tfReady = true;
    }

    getStatus() {
      return {
        engine: "landmark-rbf",
        trained_model: false,
        tf_acceleration_available: this.tfReady,
        prototypes: this.prototypes.length,
      };
    }

    registerCustomSign(key, label, group, featureVec) {
      let vec = Array.isArray(featureVec) ? [...featureVec] : [];
      if (vec.length === 12) {
        // Pad legacy 12-dim vector cleanly into 20-dim space
        vec = vec.slice(0, 9).concat([1 - vec[0], 1 - vec[1], 1 - vec[2], 1 - vec[3], 1 - vec[4], 0.5, vec[9], vec[10], 0.5, 0.5, 0.85]);
      }
      while (vec.length < 20) vec.push(0.5);
      const entry = {
        key,
        label,
        group: group || "custom",
        sign_language: "ASL",
        verification_status: "unverified",
        vec: vec.slice(0, 20),
      };
      const idx = this.prototypes.findIndex((p) => p.key === key);
      if (idx >= 0) this.prototypes[idx] = entry;
      else this.prototypes.push(entry);
    }

    loadCustomSigns(items) {
      if (!Array.isArray(items)) return;
      items.forEach((item) => {
        this.registerCustomSign(
          item.sign_key,
          item.label,
          "custom",
          item.feature_vector
        );
      });
    }

    classify(landmarks, mode = "all", targetKey = null, handedness = "Right") {
      if (!this.prototypes.length) this.reloadPrototypes();
      const features = extractFeatures(landmarks, handedness);
      if (!features) {
        this.frameBuffer = [];
        return { recognized: false, label: "No hand detected", key: null, confidence: 0, features: null };
      }
      this.frameBuffer.push({
        wrist: landmarks[0],
        middleMcp: landmarks[9],
        features,
      });
      if (this.frameBuffer.length > this.maxFrameBuffer) {
        this.frameBuffer.shift();
      }

      const candidates = this.prototypes.filter((p) => {
        if (targetKey) return p.key === targetKey || p.group === "word" || p.group === "alphabet" || p.group === "number";
        if (mode === "all") return true;
        return p.group === mode;
      });

      if (!candidates.length) {
        return { recognized: false, label: "Sign not recognized", key: null, confidence: 0, features };
      }

      let scores = [];
      if (this.tfReady && window.tf) {
        const tf = window.tf;
        scores = tf.tidy(() => {
          const inputTensor = tf.tensor2d([features]); // [1, 20]
          const protoTensor = tf.tensor2d(candidates.map((c) => c.vec)); // [N, 20]
          const diff = tf.sub(protoTensor, inputTensor);
          const sqDist = tf.sum(tf.square(diff), 1);
          const similarities = tf.exp(tf.mul(sqDist, -1.35));
          return Array.from(similarities.dataSync());
        });
      } else {
        scores = candidates.map((c) => {
          let sumSq = 0;
          for (let i = 0; i < features.length; i++) {
            const d = (c.vec[i] ?? 0.5) - features[i];
            sumSq += d * d;
          }
          return Math.exp(-1.35 * sumSq);
        });
      }

      const ranked = candidates
        .map((candidate, idx) => ({ candidate, score: scores[idx] }))
        .sort((a, b) => b.score - a.score);
      const best = ranked[0];
      const runnerUp = ranked[1];
      const threshold = 0.52;
      const requiredMargin = 0.035;
      const margin = runnerUp ? best.score - runnerUp.score : 1;
      if (!best || best.score < threshold) {
        return {
          recognized: false,
          label: "Sign not recognized",
          key: null,
          confidence: best ? best.score : 0,
          margin,
          candidate_count: ranked.length,
          features,
        };
      }
      if (margin < requiredMargin) {
        return {
          recognized: false,
          label: "Sign ambiguous; hold it steady",
          key: null,
          confidence: best.score,
          margin,
          candidate_count: ranked.length,
          features,
        };
      }

      return {
        recognized: true,
        key: best.candidate.key,
        label: best.candidate.label,
        group: best.candidate.group,
        sign_language: best.candidate.sign_language,
        verification_status: best.candidate.verification_status,
        confidence: best.score,
        margin,
        candidate_count: ranked.length,
        features,
      };
    }

    scoreSpecificSign(landmarks, targetKey, handedness = "Right") {
      if (!this.prototypes.length) this.reloadPrototypes();
      const features = extractFeatures(landmarks, handedness);
      if (!features) return { matched: false, confidence: 0 };
      const proto = this.prototypes.find((p) => p.key === String(targetKey || "").toUpperCase());
      if (!proto) return { matched: false, confidence: 0, unsupported: true };
      let sumSq = 0;
      for (let i = 0; i < features.length; i++) {
        const d = (proto.vec[i] ?? 0.5) - features[i];
        sumSq += d * d;
      }
      const confidence = Math.exp(-1.30 * sumSq);
      const otherScores = this.prototypes
        .filter((p) => p.key !== proto.key)
        .map((p) => {
          let otherSq = 0;
          for (let i = 0; i < features.length; i++) {
            const d = (p.vec[i] ?? 0.5) - features[i];
            otherSq += d * d;
          }
          return Math.exp(-1.30 * otherSq);
        });
      const runnerUp = otherScores.length ? Math.max(...otherScores) : 0;
      const margin = confidence - runnerUp;
      return {
        matched: confidence >= 0.52 && margin >= 0.035,
        confidence,
        margin,
        runner_up_confidence: runnerUp,
        unsupported: false,
        features,
      };
    }
  }

  function drawHandLandmarks(ctx, landmarks, width, height) {
    if (!landmarks || !landmarks.length) return;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    ctx.strokeStyle = "rgba(56, 189, 248, 0.85)";
    ctx.lineWidth = 3;
    HAND_CONNECTIONS.forEach(([i, j]) => {
      const a = landmarks[i];
      const b = landmarks[j];
      ctx.beginPath();
      ctx.moveTo(a.x * width, a.y * height);
      ctx.lineTo(b.x * width, b.y * height);
      ctx.stroke();
    });

    landmarks.forEach((pt, idx) => {
      const isTip = idx === 4 || idx === 8 || idx === 12 || idx === 16 || idx === 20;
      ctx.beginPath();
      ctx.arc(pt.x * width, pt.y * height, isTip ? 5.5 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = isTip ? "#c084fc" : "#ffffff";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#0b142c";
      ctx.stroke();
    });
    ctx.restore();
  }

  window.SVSignClassifier = new GestureClassifier();
  window.SVExtractHandFeatures = extractFeatures;
  window.SVDrawHandLandmarks = drawHandLandmarks;
})();
