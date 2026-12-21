/**
 * Futuristic 3D Virtual Human Sign Language Avatar Engine (Three.js + Graceful 2D Fallback)
 * - Articulated 3D human upper-body model with sculpted head, expressive face/brows/mouth/blinking,
 *   natural breathing & body sway, 2 articulated arms, wrists, palms, and 5 multi-jointed 3D fingers per hand.
 * - Interactive 360-degree rotatable camera (drag/touch) + camera angle presets (front, left, right, side, hands).
 * - Slow-motion mode, variable speed (0.25x - 1.5x), play, pause, replay, and jump-to-token.
 * - Supports English, Hindi, and Marathi words + A-Z alphabets + 0-9 numbers.
 */
(function () {
  const DEG2RAD = Math.PI / 180;
  const FINGER_KEYS = ["thumb", "index", "middle", "ring", "pinky"];
  const AVATAR_THEMES = {
    cyber: {
      jacketHex: 0x162957,
      sleeveHex: 0x254896,
      accentHex: 0x38bdf8,
      emissiveHex: 0x2563eb,
      trimHex: 0xa855f7,
      trimEmissiveHex: 0x7c3aed,
      torsoTop: "#1d4ed8",
      torsoBottom: "#4c1d95",
      armStroke: "#2563eb",
      ringStroke: "rgba(56, 189, 248, 0.55)",
      palmStroke: "#38bdf8",
      glowColor: "rgba(56, 189, 248, 0.25)",
    },
    aurora: {
      jacketHex: 0x3b0764,
      sleeveHex: 0x6b21a8,
      accentHex: 0xc084fc,
      emissiveHex: 0x9333ea,
      trimHex: 0x2dd4bf,
      trimEmissiveHex: 0x0d9488,
      torsoTop: "#7e22ce",
      torsoBottom: "#0f766e",
      armStroke: "#9333ea",
      ringStroke: "rgba(192, 132, 252, 0.6)",
      palmStroke: "#2dd4bf",
      glowColor: "rgba(192, 132, 252, 0.25)",
    },
    sunny: {
      jacketHex: 0x78350f,
      sleeveHex: 0xb45309,
      accentHex: 0xfbbf24,
      emissiveHex: 0xd97706,
      trimHex: 0x38bdf8,
      trimEmissiveHex: 0x0284c7,
      torsoTop: "#d97706",
      torsoBottom: "#9a3412",
      armStroke: "#b45309",
      ringStroke: "rgba(251, 191, 36, 0.65)",
      palmStroke: "#fbbf24",
      glowColor: "rgba(251, 191, 36, 0.24)",
    },
    classic: {
      jacketHex: 0x064e3b,
      sleeveHex: 0x047857,
      accentHex: 0x34d399,
      emissiveHex: 0x059669,
      trimHex: 0xfde047,
      trimEmissiveHex: 0xca8a04,
      torsoTop: "#059669",
      torsoBottom: "#0f172a",
      armStroke: "#047857",
      ringStroke: "rgba(52, 211, 153, 0.6)",
      palmStroke: "#34d399",
      glowColor: "rgba(52, 211, 153, 0.24)",
    },
  };

  function buildDefaultJoints(extList = [0.85, 0.85, 0.85, 0.85, 0.85]) {
    const out = {};
    const baseAbd = [16, -4, 0, 4, 8];
    FINGER_KEYS.forEach((fname, idx) => {
      const ext = extList[idx] ?? 0.85;
      const curl = 1.0 - ext;
      out[fname] = {
        mcp: 4 + curl * 75,
        pip: 6 + curl * 90,
        dip: 4 + curl * 65,
        abduction: baseAbd[idx],
      };
    });
    return out;
  }

  function cloneJoints(joints) {
    const out = {};
    FINGER_KEYS.forEach((fname) => {
      const src = (joints && joints[fname]) || { mcp: 12, pip: 16, dip: 10, abduction: 0 };
      out[fname] = {
        mcp: Number(src.mcp) || 0,
        pip: Number(src.pip) || 0,
        dip: Number(src.dip) || 0,
        abduction: Number(src.abduction) || 0,
      };
    });
    return out;
  }

  function smoothstep(u) {
    const t = Math.max(0, Math.min(1, u));
    return t * t * (3 - 2 * t);
  }

  const DEFAULT_POSE = {
    label: "Ready",
    signLanguage: "ASL",
    verificationStatus: "unverified",
    // Right signing hand target in avatar-local coordinates (meters-ish, shoulder center ~ y=1.35)
    rHand: [0.24, 1.06, 0.22],
    rElbowHint: [0.34, 1.12, 0.02],
    rWristRot: [0.0, 0.0, 0.0], // [pitch, yaw, roll] radians
    // Left support hand
    lHand: [-0.26, 0.96, 0.14],
    lElbowHint: [-0.34, 1.10, -0.02],
    lWristRot: [0.0, 0.0, 0.0],
    // 5 finger extensions [thumb, index, middle, ring, pinky] in [0..1]
    rFingers: [0.85, 0.85, 0.85, 0.85, 0.85],
    lFingers: [0.75, 0.75, 0.75, 0.75, 0.75],
    rJoints: buildDefaultJoints([0.85, 0.85, 0.85, 0.85, 0.85]),
    lJoints: buildDefaultJoints([0.75, 0.75, 0.75, 0.75, 0.75]),
    rSpread: 0.25,
    lSpread: 0.2,
    rThumbOpp: 0.25,
    lThumbOpp: 0.25,
    headTilt: 0,
    headYaw: 0,
    headNod: 0,
    torsoLean: 0,
    smile: 0.35,
    browLift: 0.0,
    mouthOpen: 0.0,
    motion: "idle",
    durationMs: 1350,
    keyframes: null,
    repeatedFromPrev: false,
  };

  // Expressive word poses in 3D space (avatar faces +Z)
  const WORD_POSES = {
    "HELLO": {
      rHand: [0.34, 1.58, 0.28], rElbowHint: [0.42, 1.24, 0.06], rWristRot: [0.1, -0.2, -0.25],
      rFingers: [1, 1, 1, 1, 1], rSpread: 0.55, smile: 0.85, browLift: 0.35, headTilt: 0.06, motion: "wave"
    },
    "HI": {
      rHand: [0.34, 1.58, 0.28], rElbowHint: [0.42, 1.24, 0.06], rWristRot: [0.1, -0.2, -0.25],
      rFingers: [1, 1, 1, 1, 1], rSpread: 0.55, smile: 0.85, browLift: 0.35, headTilt: 0.06, motion: "wave"
    },
    "THANK YOU": {
      rHand: [0.06, 1.44, 0.34], rElbowHint: [0.30, 1.18, 0.10], rWristRot: [-0.45, 0.2, 0.1],
      rFingers: [1, 1, 1, 1, 1], rSpread: 0.15, smile: 0.8, headNod: 0.08, motion: "chin_out"
    },
    "THANKS": {
      rHand: [0.06, 1.44, 0.34], rElbowHint: [0.30, 1.18, 0.10], rWristRot: [-0.45, 0.2, 0.1],
      rFingers: [1, 1, 1, 1, 1], rSpread: 0.15, smile: 0.8, headNod: 0.08, motion: "chin_out"
    },
    "YES": {
      rHand: [0.22, 1.32, 0.32], rElbowHint: [0.32, 1.12, 0.06], rWristRot: [0.25, 0.0, 0.0],
      rFingers: [0.2, 0, 0, 0, 0], rSpread: 0.05, rThumbOpp: 0.7, smile: 0.6, headNod: 0.12, motion: "nod"
    },
    "NO": {
      rHand: [0.22, 1.36, 0.32], rElbowHint: [0.32, 1.14, 0.08], rWristRot: [0.15, -0.35, 0.1],
      rFingers: [0.7, 0.8, 0.8, 0, 0], rSpread: 0.15, rThumbOpp: 0.85, smile: -0.1, browLift: -0.2, headYaw: 0.15, motion: "shake_no"
    },
    "PLEASE": {
      rHand: [0.04, 1.20, 0.24], rElbowHint: [0.30, 1.08, 0.05], rWristRot: [-0.3, 0.85, 0.1],
      rFingers: [0.85, 1, 1, 1, 1], rSpread: 0.12, smile: 0.65, browLift: 0.2, motion: "circle"
    },
    "HELP": {
      rHand: [0.04, 1.20, 0.30], rElbowHint: [0.30, 1.04, 0.08], rWristRot: [0.1, 0.3, 0.0],
      lHand: [-0.02, 1.12, 0.30], lElbowHint: [-0.28, 1.02, 0.08], lWristRot: [-1.1, 0.2, 0.0],
      rFingers: [1, 0, 0, 0, 0], lFingers: [1, 1, 1, 1, 1], browLift: 0.35, smile: 0.2, torsoLean: 0.05, motion: "lift"
    },
    "LOVE": {
      rHand: [0.26, 1.38, 0.32], rElbowHint: [0.34, 1.14, 0.06], rWristRot: [0.05, 0.15, -0.1],
      rFingers: [1, 1, 0, 0, 1], rSpread: 0.45, smile: 0.95, browLift: 0.25, headTilt: -0.08, motion: "pulse"
    },
    "I LOVE YOU": {
      rHand: [0.26, 1.38, 0.32], rElbowHint: [0.34, 1.14, 0.06], rWristRot: [0.05, 0.15, -0.1],
      rFingers: [1, 1, 0, 0, 1], rSpread: 0.45, smile: 0.95, browLift: 0.25, headTilt: -0.08, motion: "pulse"
    },
    "SORRY": {
      rHand: [0.04, 1.20, 0.24], rElbowHint: [0.30, 1.08, 0.05], rWristRot: [-0.2, 0.75, 0.0],
      rFingers: [0.25, 0, 0, 0, 0], rThumbOpp: 0.7, smile: -0.15, browLift: 0.3, headTilt: 0.09, motion: "circle"
    },
    "WATER": {
      rHand: [0.10, 1.48, 0.28], rElbowHint: [0.32, 1.18, 0.08], rWristRot: [0.0, 0.35, 0.0],
      rFingers: [0.2, 1, 1, 1, 0], rSpread: 0.45, rThumbOpp: 0.7, smile: 0.4, motion: "tap"
    },
    "FOOD": {
      rHand: [0.06, 1.46, 0.29], rElbowHint: [0.30, 1.18, 0.08], rWristRot: [-0.35, 0.4, 0.0],
      rFingers: [0.55, 0.52, 0.52, 0.50, 0.48], rThumbOpp: 0.9, smile: 0.5, mouthOpen: 0.2, motion: "tap"
    },
    "GOOD": {
      rHand: [0.16, 1.40, 0.34], rElbowHint: [0.30, 1.16, 0.08], rWristRot: [-0.25, 0.2, 0.0],
      rFingers: [1, 0, 0, 0, 0], smile: 0.9, headNod: 0.1, motion: "chin_out"
    },
    "STOP": {
      rHand: [0.18, 1.28, 0.38], rElbowHint: [0.32, 1.10, 0.08], rWristRot: [0.0, 0.0, 0.0],
      lHand: [-0.14, 1.14, 0.30], lElbowHint: [-0.28, 1.04, 0.08], lWristRot: [-1.1, 0.0, 0.0],
      rFingers: [1, 1, 1, 1, 1], rSpread: 0.15, smile: -0.1, browLift: -0.25, motion: "hold"
    },
    "HOSPITAL": {
      rHand: [-0.16, 1.32, 0.16], rElbowHint: [0.18, 1.16, 0.22], rWristRot: [0.2, 0.8, -0.3],
      lHand: [-0.24, 1.14, 0.10], lElbowHint: [-0.30, 1.12, 0.0],
      rFingers: [0.2, 1, 1, 0, 0], rSpread: 0.08, browLift: 0.2, smile: 0.15, motion: "cross"
    },
    "EMERGENCY": {
      rHand: [0.30, 1.56, 0.32], rElbowHint: [0.40, 1.24, 0.08], rWristRot: [0.15, -0.15, -0.2],
      lHand: [-0.28, 1.48, 0.28], lElbowHint: [-0.38, 1.22, 0.06],
      rFingers: [1, 1, 1, 1, 1], lFingers: [1, 1, 1, 1, 1], rSpread: 0.6,
      browLift: 0.55, smile: -0.2, mouthOpen: 0.3, torsoLean: 0.08, motion: "urgent_wave"
    },
    "SCHOOL": {
      rHand: [0.06, 1.22, 0.32], rElbowHint: [0.30, 1.06, 0.08], rWristRot: [-0.9, 0.2, 0.0],
      lHand: [-0.06, 1.16, 0.32], lElbowHint: [-0.30, 1.04, 0.08], lWristRot: [-1.1, -0.2, 0.0],
      rFingers: [1, 1, 1, 1, 1], lFingers: [1, 1, 1, 1, 1], smile: 0.65, motion: "tap"
    },
    "EDUCATION": {
      rHand: [0.16, 1.54, 0.28], rElbowHint: [0.34, 1.20, 0.08], rWristRot: [-0.25, 0.4, 0.0],
      rFingers: [1, 1, 1, 1, 1], rSpread: 0.25, smile: 0.7, browLift: 0.25, motion: "lift"
    },
    "FRIEND": {
      rHand: [0.08, 1.26, 0.34], rElbowHint: [0.30, 1.10, 0.08], rWristRot: [0.1, 0.4, 0.0],
      lHand: [-0.08, 1.24, 0.34], lElbowHint: [-0.30, 1.08, 0.08], lWristRot: [0.1, -0.4, 0.0],
      rFingers: [0.2, 0.55, 0, 0, 0], lFingers: [0.2, 0.55, 0, 0, 0], smile: 0.9, motion: "tap"
    },
    "WELCOME": {
      rHand: [0.22, 1.24, 0.36], rElbowHint: [0.34, 1.10, 0.06], rWristRot: [-0.85, 0.2, 0.0],
      rFingers: [1, 1, 1, 1, 1], smile: 0.9, headNod: 0.07, motion: "chin_out"
    }
  };

  // Explicit 3D handshape adjustments for alphabets & numbers
  const LETTER_POSE_OVERRIDES = {
    "A": { rFingers: [0.85, 0, 0, 0, 0], rThumbOpp: 0.1, rSpread: 0.05 },
    "B": { rFingers: [0.1, 1, 1, 1, 1], rThumbOpp: 0.85, rSpread: 0.06 },
    "C": { rFingers: [0.65, 0.55, 0.55, 0.52, 0.50], rThumbOpp: 0.55, rWristRot: [0.1, -0.85, 0.0], rSpread: 0.15 },
    "D": { rFingers: [0.4, 1, 0.35, 0.32, 0.30], rThumbOpp: 0.85, rSpread: 0.12 },
    "E": { rFingers: [0.15, 0.25, 0.25, 0.25, 0.22], rThumbOpp: 0.85, rSpread: 0.08 },
    "F": { rFingers: [0.45, 0.45, 1, 1, 1], rThumbOpp: 0.85, rSpread: 0.35 },
    "G": { rFingers: [0.75, 1, 0, 0, 0], rWristRot: [0.0, -0.6, 1.35], rSpread: 0.1 },
    "H": { rFingers: [0.35, 1, 1, 0, 0], rWristRot: [0.0, -0.5, 1.35], rSpread: 0.08 },
    "I": { rFingers: [0.2, 0, 0, 0, 1], rThumbOpp: 0.75, rSpread: 0.1 },
    "J": { rFingers: [0.2, 0, 0, 0, 1], rThumbOpp: 0.75, motion: "circle" },
    "K": { rFingers: [0.6, 1, 1, 0, 0], rThumbOpp: 0.65, rSpread: 0.42 },
    "L": { rFingers: [1, 1, 0, 0, 0], rThumbOpp: 0.05, rSpread: 0.5 },
    "M": { rFingers: [0.25, 0.3, 0.3, 0.3, 0], rThumbOpp: 0.9, rSpread: 0.05 },
    "N": { rFingers: [0.25, 0.3, 0.3, 0, 0], rThumbOpp: 0.9, rSpread: 0.05 },
    "O": { rFingers: [0.55, 0.52, 0.50, 0.48, 0.45], rThumbOpp: 0.9, rWristRot: [0.1, -0.55, 0.0], rSpread: 0.06 },
    "P": { rFingers: [0.6, 1, 0.6, 0, 0], rWristRot: [0.85, 0.0, 0.0], rSpread: 0.3 },
    "Q": { rFingers: [0.75, 1, 0, 0, 0], rWristRot: [1.1, 0.0, 0.0], rSpread: 0.25 },
    "R": { rFingers: [0.2, 1, 0.95, 0, 0], rThumbOpp: 0.75, rSpread: 0.02 },
    "S": { rFingers: [0.2, 0, 0, 0, 0], rThumbOpp: 0.85, rSpread: 0.05 },
    "T": { rFingers: [0.45, 0.25, 0, 0, 0], rThumbOpp: 0.8, rSpread: 0.05 },
    "U": { rFingers: [0.2, 1, 1, 0, 0], rThumbOpp: 0.75, rSpread: 0.05 },
    "V": { rFingers: [0.2, 1, 1, 0, 0], rThumbOpp: 0.75, rSpread: 0.65 },
    "W": { rFingers: [0.2, 1, 1, 1, 0], rThumbOpp: 0.8, rSpread: 0.48 },
    "X": { rFingers: [0.25, 0.55, 0, 0, 0], rThumbOpp: 0.7, rSpread: 0.05 },
    "Y": { rFingers: [1, 0, 0, 0, 1], rThumbOpp: 0.1, rSpread: 0.35 },
    "Z": { rFingers: [0.2, 1, 0, 0, 0], rThumbOpp: 0.7, motion: "wave" },
    "0": { rFingers: [0.55, 0.52, 0.50, 0.48, 0.45], rThumbOpp: 0.9, rWristRot: [0.1, -0.55, 0.0], rSpread: 0.06 },
    "1": { rFingers: [0.25, 1, 0, 0, 0], rThumbOpp: 0.7, rSpread: 0.1 },
    "2": { rFingers: [0.2, 1, 1, 0, 0], rThumbOpp: 0.75, rSpread: 0.6 },
    "3": { rFingers: [1, 1, 1, 0, 0], rThumbOpp: 0.15, rSpread: 0.45 },
    "4": { rFingers: [0.1, 1, 1, 1, 1], rThumbOpp: 0.85, rSpread: 0.35 },
    "5": { rFingers: [1, 1, 1, 1, 1], rThumbOpp: 0.1, rSpread: 0.6 },
    "6": { rFingers: [0.35, 1, 1, 1, 0.35], rThumbOpp: 0.9, rSpread: 0.35 },
    "7": { rFingers: [0.35, 1, 1, 0.35, 1], rThumbOpp: 0.9, rSpread: 0.35 },
    "8": { rFingers: [0.35, 1, 0.35, 1, 1], rThumbOpp: 0.9, rSpread: 0.35 },
    "9": { rFingers: [0.45, 0.45, 1, 1, 1], rThumbOpp: 0.85, rSpread: 0.35 }
  };

  // Multilingual spoken/typed aliases -> canonical sign keys (English, Hindi, Marathi)
  const MULTILINGUAL_ALIASES = {
    // Hindi
    "नमस्ते": "HELLO",
    "नमस्कार": "HELLO",
    "धन्यवाद": "THANK YOU",
    "शुक्रिया": "THANK YOU",
    "आभार": "THANK YOU",
    "हाँ": "YES",
    "हां": "YES",
    "नहीं": "NO",
    "कृपया": "PLEASE",
    "मदद": "HELP",
    "सहायता": "HELP",
    "प्यार": "LOVE",
    "प्रेम": "LOVE",
    "माफ": "SORRY",
    "माफ़": "SORRY",
    "क्षमा": "SORRY",
    "पानी": "WATER",
    "जल": "WATER",
    "भोजन": "FOOD",
    "खाना": "FOOD",
    "अच्छा": "GOOD",
    "बढ़िया": "GOOD",
    "रुकें": "STOP",
    "रुको": "STOP",
    "अस्पताल": "HOSPITAL",
    "डॉक्टर": "HOSPITAL",
    "आपातकाल": "EMERGENCY",
    "स्कूल": "SCHOOL",
    "शिक्षा": "EDUCATION",
    "दोस्त": "FRIEND",
    "मित्र": "FRIEND",
    "स्वागत": "WELCOME",
    // Marathi
    "होय": "YES",
    "हो": "YES",
    "नाही": "NO",
    "मदत": "HELP",
    "माफ करा": "SORRY",
    "पाणी": "WATER",
    "अन्न": "FOOD",
    "जेवण": "FOOD",
    "चांगले": "GOOD",
    "छान": "GOOD",
    "थांबा": "STOP",
    "थांब": "STOP",
    "रुग्णालय": "HOSPITAL",
    "आणीबाणी": "EMERGENCY",
    "शाळा": "SCHOOL",
    "शिक्षण": "EDUCATION",
    // Common romanized
    "NAMASTE": "HELLO",
    "NAMASKAR": "HELLO",
    "DHANYAWAD": "THANK YOU",
    "MADAT": "HELP",
    "MADAD": "HELP",
    "PAANI": "WATER",
    "PANI": "WATER",
    "HOY": "YES",
    "NAHI": "NO"
  };

  const VIEW_PRESETS = {
    front: { theta: 0.0, phi: 1.42, radius: 2.35, targetY: 1.24, label: "Front" },
    left: { theta: -0.68, phi: 1.38, radius: 2.35, targetY: 1.24, label: "Left 3/4" },
    right: { theta: 0.68, phi: 1.38, radius: 2.35, targetY: 1.24, label: "Right 3/4" },
    side: { theta: 1.42, phi: 1.42, radius: 2.30, targetY: 1.24, label: "Side" },
    hands: { theta: 0.16, phi: 1.40, radius: 1.42, targetY: 1.22, label: "Hands Focus" }
  };

  function clonePose(pose) {
    return {
      ...pose,
      rHand: [...pose.rHand],
      rElbowHint: [...pose.rElbowHint],
      rWristRot: [...pose.rWristRot],
      lHand: [...pose.lHand],
      lElbowHint: [...pose.lElbowHint],
      lWristRot: [...pose.lWristRot],
      rFingers: [...pose.rFingers],
      lFingers: [...pose.lFingers],
      rJoints: cloneJoints(pose.rJoints),
      lJoints: cloneJoints(pose.lJoints),
      keyframes: Array.isArray(pose.keyframes) ? pose.keyframes.map((k) => ({ ...k })) : null,
    };
  }

  class SignAvatarPlayer {
    constructor(element, signCatalog = [], options = {}) {
      this.catalogMap = new Map();
      (signCatalog || []).forEach((s) => this.catalogMap.set(String(s.key).toUpperCase(), s));

      this.options = options || {};
      this.avatarStyle = this._resolveAvatarStyle(this.options.avatarStyle);
      this.sequence = [];
      this.lastPlan = null;
      this.currentIndex = 0;
      this.playing = false;
      this.speed = 1.0;
      this.slowMotion = false;
      this.prevSpeedBeforeSlowMo = 1.0;
      this.stepProgress = 0;
      this.lastTime = 0;
      this.onTokenChange = null;
      this.onFinish = null;
      this.onStateChange = null;

      this.startPose = clonePose(DEFAULT_POSE);
      this.currentPose = clonePose(DEFAULT_POSE);
      this.targetPose = clonePose(DEFAULT_POSE);

      // Camera spherical coordinates
      this.cam = { ...VIEW_PRESETS.front };
      this.camTarget = { ...VIEW_PRESETS.front };
      this.autoRotate = Boolean(options.autoRotate);
      this.isDragging = false;
      this.dragLast = { x: 0, y: 0 };

      this._setupHostContainer(element);
      this._initRenderer();

      if (options.initialSign) {
        const tokens = this.buildSequenceFromText(options.initialSign, true);
        this.loadSequence(tokens, { loop: Boolean(options.loopDemo) });
      }
      this.loopDemo = Boolean(options.loopDemo);

      this.rafId = requestAnimationFrame((ts) => this.loop(ts));
      if (typeof window !== "undefined") {
        window.SVAvatarInstances = window.SVAvatarInstances || [];
        window.SVAvatarInstances.push(this);
      }
    }

    _setupHostContainer(element) {
      if (!element) {
        throw new Error("SignAvatarPlayer requires a valid canvas or container element.");
      }
      if (element.tagName && element.tagName.toLowerCase() === "canvas") {
        this.fallbackCanvas = element;
        this.host = element.parentElement || element;
      } else {
        this.host = element;
        this.fallbackCanvas = null;
      }

      if (getComputedStyle(this.host).position === "static") {
        this.host.style.position = "relative";
      }

      // Create HUD overlay inside the stage
      this.hudEl = document.createElement("div");
      this.hudEl.className = "sv-avatar-hud";
      this.hudEl.innerHTML = `
        <div class="sv-avatar-hud-pill" data-avatar-pill>
          <span class="sv-avatar-dot"></span>
          <span data-avatar-label>Ready</span>
        </div>
        <div class="sv-avatar-hud-meta">
          <span class="sv-avatar-badge" data-avatar-speed-badge>1.0x</span>
          <span class="sv-avatar-badge sv-avatar-drag-hint" data-avatar-hint>
            <i class="bi bi-arrows-move me-1"></i>360° Drag
          </span>
        </div>
      `;
      this.host.appendChild(this.hudEl);
      this.hudPillEl = this.hudEl.querySelector("[data-avatar-pill]");
      this.hudLabelEl = this.hudEl.querySelector("[data-avatar-label]");
      this.hudSpeedEl = this.hudEl.querySelector("[data-avatar-speed-badge]");
      if (this.options.compactHud) {
        const meta = this.hudEl.querySelector(".sv-avatar-hud-meta");
        if (meta) meta.style.display = "none";
      }
    }

    _resolveAvatarStyle(explicitStyle) {
      let chosen = explicitStyle || "";
      if (!chosen && typeof window !== "undefined") {
        chosen = window.SV_USER_AVATAR || "";
        if (!chosen && window.SVStorage?.getGuestSettings) {
          chosen = window.SVStorage.getGuestSettings().avatar_style || "";
        }
      }
      const key = String(chosen || "cyber").trim().toLowerCase();
      return AVATAR_THEMES[key] ? key : "cyber";
    }

    setAvatarStyle(styleName) {
      const key = AVATAR_THEMES[String(styleName || "").trim().toLowerCase()]
        ? String(styleName).trim().toLowerCase()
        : "cyber";
      this.avatarStyle = key;
      const th = AVATAR_THEMES[key];
      if (this._themeMats) {
        this._themeMats.jacketMat?.color?.setHex(th.jacketHex);
        this._themeMats.sleeveMat?.color?.setHex(th.sleeveHex);
        this._themeMats.accentMat?.color?.setHex(th.accentHex);
        this._themeMats.accentMat?.emissive?.setHex(th.emissiveHex);
        this._themeMats.trimMat?.color?.setHex(th.trimHex);
        this._themeMats.trimMat?.emissive?.setHex(th.trimEmissiveHex);
        this._themeMats.ringMat1?.color?.setHex(th.accentHex);
        this._themeMats.ringMat2?.color?.setHex(th.trimHex);
      }
      return key;
    }

    _initRenderer() {
      const THREE = typeof window !== "undefined" ? window.THREE : null;
      if (!THREE) {
        this.mode = "2d";
        this._ensure2dCanvas();
        return;
      }

      try {
        const width = Math.max(300, this.host.clientWidth || 640);
        const height = Math.max(240, this.host.clientHeight || 480);

        this.renderer = new THREE.WebGLRenderer({
          antialias: true,
          alpha: true,
          powerPreference: "high-performance",
          preserveDrawingBuffer: Boolean(this.options.recordable || this.options.preserveDrawingBuffer),
        });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.renderer.setSize(width, height);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.outputEncoding = THREE.sRGBEncoding;

        if (this.fallbackCanvas) {
          this.fallbackCanvas.style.display = "none";
        }
        this.webglDom = this.renderer.domElement;
        this.webglDom.className = "sv-avatar-webgl";
        this.webglDom.style.width = "100%";
        this.webglDom.style.height = "100%";
        this.webglDom.style.display = "block";
        this.webglDom.style.touchAction = "pan-y";
        this.host.insertBefore(this.webglDom, this.hudEl);

        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 40);
        this._updateCameraPosition();

        this._buildStudioEnvironment(THREE);
        this._buildHumanoidAvatar(THREE);
        this._bindPointerOrbit(this.webglDom);
        this._observeResize();

        this.mode = "3d";
      } catch (err) {
        // WebGL unavailable (e.g. headless browser) -> graceful shaded 2D canvas
        this.mode = "2d";
        if (this.webglDom && this.webglDom.parentElement) {
          this.webglDom.remove();
        }
        if (this.fallbackCanvas) {
          this.fallbackCanvas.style.display = "block";
        }
        this._ensure2dCanvas();
      }
    }

    _ensure2dCanvas() {
      if (!this.fallbackCanvas) {
        this.fallbackCanvas = document.createElement("canvas");
        this.fallbackCanvas.width = 640;
        this.fallbackCanvas.height = 480;
        this.fallbackCanvas.style.width = "100%";
        this.fallbackCanvas.style.height = "100%";
        this.host.insertBefore(this.fallbackCanvas, this.hudEl);
      }
      this.ctx2d = this.fallbackCanvas.getContext("2d");
      this._bindPointerOrbit(this.fallbackCanvas);
    }

    _observeResize() {
      if (!("ResizeObserver" in window) || !this.renderer) return;
      this._ro = new ResizeObserver(() => {
        if (!this.host || !this.renderer || !this.camera) return;
        const w = Math.max(240, this.host.clientWidth);
        const h = Math.max(200, this.host.clientHeight);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h);
      });
      this._ro.observe(this.host);
    }

    _bindPointerOrbit(dom) {
      if (!dom) return;
      dom.tabIndex = 0;
      dom.setAttribute("role", "img");
      dom.setAttribute(
        "aria-label",
        "Interactive sign avatar. Use arrow keys to rotate the view."
      );
      dom.style.cursor = "grab";
      dom.addEventListener("keydown", (e) => {
        const step = e.shiftKey ? 0.18 : 0.08;
        let handled = true;
        if (e.key === "ArrowLeft") this.camTarget.theta -= step;
        else if (e.key === "ArrowRight") this.camTarget.theta += step;
        else if (e.key === "ArrowUp") this.camTarget.phi = Math.min(1.95, this.camTarget.phi + step);
        else if (e.key === "ArrowDown") this.camTarget.phi = Math.max(0.75, this.camTarget.phi - step);
        else handled = false;
        if (handled) {
          e.preventDefault();
          this._updateCameraPosition();
        }
      });
      dom.addEventListener("pointerdown", (e) => {
        this.isDragging = true;
        this.dragLast = { x: e.clientX, y: e.clientY };
        dom.style.cursor = "grabbing";
        try { dom.setPointerCapture(e.pointerId); } catch {}
      });
      dom.addEventListener("pointermove", (e) => {
        if (!this.isDragging) return;
        const dx = e.clientX - this.dragLast.x;
        const dy = e.clientY - this.dragLast.y;
        this.dragLast = { x: e.clientX, y: e.clientY };
        this.camTarget.theta -= dx * 0.01;
        this.camTarget.phi = Math.max(0.75, Math.min(1.95, this.camTarget.phi - dy * 0.007));
      });
      const endDrag = (e) => {
        if (!this.isDragging) return;
        this.isDragging = false;
        dom.style.cursor = "grab";
        try { dom.releasePointerCapture(e.pointerId); } catch {}
      };
      dom.addEventListener("pointerup", endDrag);
      dom.addEventListener("pointercancel", endDrag);
    }

    _buildStudioEnvironment(THREE) {
      // Lighting rig for realistic 3D sculpting + futuristic rim highlights
      const hemi = new THREE.HemisphereLight(0xcbe8ff, 0x101836, 0.85);
      this.scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xfff5eb, 1.05);
      keyLight.position.set(1.8, 3.0, 2.8);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      this.scene.add(keyLight);

      const rimCyan = new THREE.PointLight(0x38bdf8, 1.5, 8);
      rimCyan.position.set(-1.9, 1.8, -1.3);
      this.scene.add(rimCyan);

      const rimPurple = new THREE.PointLight(0xa855f7, 1.4, 8);
      rimPurple.position.set(1.9, 1.6, -1.2);
      this.scene.add(rimPurple);

      // Holographic Floor Platform
      const baseGroup = new THREE.Group();
      const discGeo = new THREE.CylinderGeometry(0.95, 1.02, 0.05, 48);
      const discMat = new THREE.MeshStandardMaterial({
        color: 0x0b1633,
        metalness: 0.65,
        roughness: 0.3,
        emissive: 0x0a1c42,
        emissiveIntensity: 0.45
      });
      const disc = new THREE.Mesh(discGeo, discMat);
      disc.position.y = 0.025;
      disc.receiveShadow = true;
      baseGroup.add(disc);

      const th = AVATAR_THEMES[this.avatarStyle] || AVATAR_THEMES.cyber;
      const ringMat1 = new THREE.MeshBasicMaterial({ color: th.accentHex, transparent: true, opacity: 0.72 });
      this.holoRing1 = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.011, 12, 64), ringMat1);
      this.holoRing1.rotation.x = Math.PI / 2;
      this.holoRing1.position.y = 0.055;
      baseGroup.add(this.holoRing1);

      const ringMat2 = new THREE.MeshBasicMaterial({ color: th.trimHex, transparent: true, opacity: 0.65 });
      this.holoRing2 = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.008, 12, 48, Math.PI * 1.4), ringMat2);
      this.holoRing2.rotation.x = Math.PI / 2;
      this.holoRing2.position.y = 0.06;
      baseGroup.add(this.holoRing2);
      this._ringMat1 = ringMat1;
      this._ringMat2 = ringMat2;

      // Subtle holographic grid
      const grid = new THREE.GridHelper(6, 16, 0x38bdf8, 0x172554);
      grid.position.y = 0.0;
      grid.material.transparent = true;
      grid.material.opacity = 0.22;
      this.scene.add(grid);
      this.scene.add(baseGroup);

      // Floating ambient light motes
      const particleCount = 48;
      const positions = new Float32Array(particleCount * 3);
      for (let i = 0; i < particleCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const rad = 0.7 + Math.random() * 1.4;
        positions[i * 3] = Math.cos(angle) * rad;
        positions[i * 3 + 1] = 0.25 + Math.random() * 1.85;
        positions[i * 3 + 2] = Math.sin(angle) * rad - 0.3;
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      const pMat = new THREE.PointsMaterial({ color: 0x7dd3fc, size: 0.024, transparent: true, opacity: 0.6 });
      this.ambientParticles = new THREE.Points(pGeo, pMat);
      this.scene.add(this.ambientParticles);
    }

    _buildHumanoidAvatar(THREE) {
      this.avatarRoot = new THREE.Group();
      this.scene.add(this.avatarRoot);

      const th = AVATAR_THEMES[this.avatarStyle] || AVATAR_THEMES.cyber;

      // Materials
      const skinMat = new THREE.MeshStandardMaterial({ color: 0xf2bf99, roughness: 0.56, metalness: 0.04 });
      const skinShadowMat = new THREE.MeshStandardMaterial({ color: 0xdf9f74, roughness: 0.62, metalness: 0.04 });
      const jacketMat = new THREE.MeshStandardMaterial({ color: th.jacketHex, roughness: 0.42, metalness: 0.25 });
      const sleeveMat = new THREE.MeshStandardMaterial({ color: th.sleeveHex, roughness: 0.45, metalness: 0.2 });
      const accentMat = new THREE.MeshStandardMaterial({
        color: th.accentHex,
        emissive: th.emissiveHex,
        emissiveIntensity: 0.55,
        roughness: 0.25,
        metalness: 0.4
      });
      const purpleTrimMat = new THREE.MeshStandardMaterial({
        color: th.trimHex,
        emissive: th.trimEmissiveHex,
        emissiveIntensity: 0.45,
        roughness: 0.3
      });
      this._themeMats = {
        jacketMat,
        sleeveMat,
        accentMat,
        trimMat: purpleTrimMat,
        ringMat1: this._ringMat1 || null,
        ringMat2: this._ringMat2 || null,
      };
      const pantsMat = new THREE.MeshStandardMaterial({ color: 0x0b1329, roughness: 0.65, metalness: 0.1 });
      const hairMat = new THREE.MeshStandardMaterial({ color: 0x182138, roughness: 0.72, metalness: 0.08 });
      const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const irisMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
      const browMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
      const lipMat = new THREE.MeshStandardMaterial({ color: 0xb45348, roughness: 0.55 });

      // Lower stand / hips so avatar stands grounded on hologram stage
      const hips = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.15, 0.26, 20), pantsMat);
      hips.position.y = 0.72;
      this.avatarRoot.add(hips);

      const legGeo = new THREE.CylinderGeometry(0.068, 0.056, 0.62, 16);
      [-0.09, 0.09].forEach((lx) => {
        const leg = new THREE.Mesh(legGeo, pantsMat);
        leg.position.set(lx, 0.34, 0);
        leg.castShadow = true;
        this.avatarRoot.add(leg);
      });

      // Upper torso group (breathes & leans)
      this.torsoGroup = new THREE.Group();
      this.torsoGroup.position.set(0, 0.84, 0);
      this.avatarRoot.add(this.torsoGroup);

      // Sculpted Jacket Torso
      const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.16, 0.50, 24), jacketMat);
      chest.position.y = 0.25;
      chest.scale.set(1.06, 1.0, 0.68);
      chest.castShadow = true;
      this.torsoGroup.add(chest);

      // Glowing cyber-seam down center & collar
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.44, 0.02), accentMat);
      seam.position.set(0, 0.24, 0.138);
      this.torsoGroup.add(seam);

      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.022, 12, 24), purpleTrimMat);
      collar.rotation.x = Math.PI / 2 - 0.18;
      collar.position.set(0, 0.50, 0.01);
      this.torsoGroup.add(collar);

      // Shoulder pads
      [-0.215, 0.215].forEach((sx) => {
        const sh = new THREE.Mesh(new THREE.SphereGeometry(0.068, 16, 16), sleeveMat);
        sh.position.set(sx, 0.47, 0);
        this.torsoGroup.add(sh);
      });

      // Neck
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.12, 16), skinShadowMat);
      neck.position.set(0, 0.55, 0);
      this.torsoGroup.add(neck);

      // Head Group (pivots at base of skull)
      this.headGroup = new THREE.Group();
      this.headGroup.position.set(0, 0.64, 0.01);
      this.torsoGroup.add(this.headGroup);

      const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.145, 28, 28), skinMat);
      cranium.scale.set(0.92, 1.08, 0.96);
      cranium.position.y = 0.09;
      cranium.castShadow = true;
      this.headGroup.add(cranium);

      // Ears
      [-0.132, 0.132].forEach((ex) => {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 12), skinShadowMat);
        ear.scale.set(0.55, 1.0, 0.8);
        ear.position.set(ex, 0.085, 0.0);
        this.headGroup.add(ear);
      });

      // Stylized Hair Cap
      const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.152, 24, 24, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
      hairTop.scale.set(0.94, 1.05, 1.0);
      hairTop.position.set(0, 0.105, -0.01);
      hairTop.rotation.x = -0.22;
      this.headGroup.add(hairTop);

      // Nose bridge
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.048, 10), skinShadowMat);
      nose.rotation.x = 0.35;
      nose.position.set(0, 0.078, 0.14);
      this.headGroup.add(nose);

      // Eyes & Blinking Eyelids
      this.eyeLids = [];
      [-0.048, 0.048].forEach((ex) => {
        const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 12), eyeWhiteMat);
        sclera.scale.set(1.0, 0.85, 0.55);
        sclera.position.set(ex, 0.105, 0.125);
        this.headGroup.add(sclera);

        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.010, 10, 10), irisMat);
        pupil.position.set(ex, 0.105, 0.136);
        this.headGroup.add(pupil);

        const lid = new THREE.Mesh(new THREE.SphereGeometry(0.020, 12, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), skinMat);
        lid.position.set(ex, 0.107, 0.126);
        lid.scale.set(1.05, 0.12, 0.65);
        this.headGroup.add(lid);
        this.eyeLids.push(lid);
      });

      // Expressive Eyebrows
      this.leftBrow = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.009, 0.012), browMat);
      this.leftBrow.position.set(-0.048, 0.136, 0.132);
      this.headGroup.add(this.leftBrow);

      this.rightBrow = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.009, 0.012), browMat);
      this.rightBrow.position.set(0.048, 0.136, 0.132);
      this.headGroup.add(this.rightBrow);

      // Expressive Mouth
      this.mouthGroup = new THREE.Group();
      this.mouthGroup.position.set(0, 0.032, 0.132);
      this.mouthMesh = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0065, 10, 20, Math.PI), lipMat);
      this.mouthMesh.rotation.z = Math.PI;
      this.mouthGroup.add(this.mouthMesh);
      this.headGroup.add(this.mouthGroup);

      // Build Articulated Right & Left Arms + 5-Finger Hands
      this.rightArmRig = this._createArmRig(THREE, true, { sleeveMat, skinMat, accentMat });
      this.leftArmRig = this._createArmRig(THREE, false, { sleeveMat, skinMat, accentMat });
      this.avatarRoot.add(this.rightArmRig.group);
      this.avatarRoot.add(this.leftArmRig.group);
    }

    _createArmRig(THREE, isRight, mats) {
      const group = new THREE.Group();

      // Upper arm (length 0.27)
      const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.038, 1, 14), mats.sleeveMat);
      upperArm.castShadow = true;
      group.add(upperArm);

      // Elbow joint
      const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.040, 14, 14), mats.sleeveMat);
      group.add(elbow);

      // Forearm
      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.028, 1, 14), mats.skinMat);
      forearm.castShadow = true;
      group.add(forearm);

      // Tech wristband cuff
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.032, 16), mats.accentMat);
      group.add(cuff);

      // Hand & 5 Multi-Jointed Fingers
      const handGroup = new THREE.Group();
      group.add(handGroup);

      // Palm
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.082, 0.026), mats.skinMat);
      palm.position.set(0, 0.042, 0);
      palm.castShadow = true;
      handGroup.add(palm);

      // Finger definitions: [xOffset, yBase, proxLen, midLen, distLen, radius]
      const signX = isRight ? 1 : -1;
      const fingerSpecs = [
        { name: "thumb", x: -0.040 * signX, y: 0.022, pLen: 0.030, mLen: 0.024, dLen: 0.018, r: 0.0095, isThumb: true },
        { name: "index", x: -0.026 * signX, y: 0.083, pLen: 0.034, mLen: 0.024, dLen: 0.018, r: 0.0080 },
        { name: "middle", x: -0.008 * signX, y: 0.086, pLen: 0.038, mLen: 0.026, dLen: 0.019, r: 0.0082 },
        { name: "ring", x: 0.010 * signX, y: 0.084, pLen: 0.035, mLen: 0.024, dLen: 0.018, r: 0.0078 },
        { name: "pinky", x: 0.027 * signX, y: 0.079, pLen: 0.027, mLen: 0.019, dLen: 0.015, r: 0.0068 }
      ];

      const fingers = fingerSpecs.map((spec) => {
        const basePivot = new THREE.Group();
        basePivot.position.set(spec.x, spec.y, 0);
        handGroup.add(basePivot);

        const proxMesh = new THREE.Mesh(new THREE.CylinderGeometry(spec.r * 0.92, spec.r, spec.pLen, 10), mats.skinMat);
        proxMesh.position.y = spec.pLen / 2;
        basePivot.add(proxMesh);

        const midPivot = new THREE.Group();
        midPivot.position.y = spec.pLen;
        basePivot.add(midPivot);

        const midMesh = new THREE.Mesh(new THREE.CylinderGeometry(spec.r * 0.85, spec.r * 0.92, spec.mLen, 10), mats.skinMat);
        midMesh.position.y = spec.mLen / 2;
        midPivot.add(midMesh);

        const distPivot = new THREE.Group();
        distPivot.position.y = spec.mLen;
        midPivot.add(distPivot);

        const distMesh = new THREE.Mesh(new THREE.CylinderGeometry(spec.r * 0.72, spec.r * 0.85, spec.dLen, 10), mats.skinMat);
        distMesh.position.y = spec.dLen / 2;
        distPivot.add(distMesh);

        const tip = new THREE.Mesh(new THREE.SphereGeometry(spec.r * 0.78, 8, 8), mats.skinMat);
        tip.position.y = spec.dLen;
        distPivot.add(tip);

        return { spec, basePivot, midPivot, distPivot };
      });

      return { group, upperArm, elbow, forearm, cuff, handGroup, fingers, isRight };
    }

    _orientLimbMesh(THREE, mesh, pA, pB) {
      const dir = new THREE.Vector3().subVectors(pB, pA);
      const len = Math.max(0.001, dir.length());
      mesh.position.copy(pA).addScaledVector(dir, 0.5);
      mesh.scale.set(1, len, 1);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    }

    _updateArmRig(THREE, rig, shoulderPos, elbowTarget, wristPos, wristRot, fingerExts, spread, thumbOpp, joints) {
      // Constrain elbow naturally along shoulder->wrist plane
      const sVec = new THREE.Vector3(...shoulderPos);
      const wVec = new THREE.Vector3(...wristPos);
      const eHint = new THREE.Vector3(...elbowTarget);

      // Keep realistic total arm reach (~0.56m)
      const reachVec = new THREE.Vector3().subVectors(wVec, sVec);
      const maxReach = 0.55;
      if (reachVec.length() > maxReach) {
        reachVec.setLength(maxReach);
        wVec.copy(sVec).add(reachVec);
      }

      // Compute anatomically natural midpoint elbow biased toward eHint
      const mid = new THREE.Vector3().addVectors(sVec, wVec).multiplyScalar(0.5);
      const eDir = new THREE.Vector3().subVectors(eHint, mid);
      const chord = reachVec.length();
      const upperLen = 0.285;
      const bendAmount = Math.sqrt(Math.max(0.002, upperLen * upperLen - (chord * 0.5) * (chord * 0.5)));
      if (eDir.lengthSq() < 0.0001) eDir.set(rig.isRight ? 0.5 : -0.5, -0.5, -0.2);
      // Orthogonalize eDir against reachVec
      const rNorm = reachVec.clone().normalize();
      eDir.addScaledVector(rNorm, -eDir.dot(rNorm)).normalize();
      const elbowPos = mid.clone().addScaledVector(eDir, bendAmount);

      this._orientLimbMesh(THREE, rig.upperArm, sVec, elbowPos);
      rig.elbow.position.copy(elbowPos);
      this._orientLimbMesh(THREE, rig.forearm, elbowPos, wVec);

      // Wrist cuff near wrist
      const wristDir = new THREE.Vector3().subVectors(wVec, elbowPos).normalize();
      rig.cuff.position.copy(wVec).addScaledVector(wristDir, -0.028);
      rig.cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), wristDir);

      // Hand orientation: align base up with forearm direction, then apply sign wrist rotation
      rig.handGroup.position.copy(wVec);
      const baseQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), wristDir);
      const localEuler = new THREE.Euler(wristRot[0] || 0, wristRot[1] || 0, wristRot[2] || 0, "XYZ");
      const localQuat = new THREE.Quaternion().setFromEuler(localEuler);
      rig.handGroup.quaternion.copy(baseQuat).multiply(localQuat);

      // Articulate each 3D finger using explicit anatomical joint angles (deg -> rad) when present
      const signX = rig.isRight ? 1 : -1;
      const spreadAngles = [-0.45, -0.18, -0.02, 0.14, 0.30];

      rig.fingers.forEach((f, idx) => {
        const fname = FINGER_KEYS[idx];
        const jData = joints && joints[fname];
        if (jData && Number.isFinite(jData.mcp) && Number.isFinite(jData.pip) && Number.isFinite(jData.dip)) {
          if (f.spec.isThumb) {
            const opp = Math.max(0, Math.min(1, thumbOpp !== undefined ? thumbOpp : 0.25));
            f.basePivot.rotation.z = (jData.abduction * DEG2RAD) * signX;
            f.basePivot.rotation.x = 0.2 + opp * 0.45 + jData.mcp * DEG2RAD;
            f.midPivot.rotation.x = jData.pip * DEG2RAD;
            f.distPivot.rotation.x = jData.dip * DEG2RAD;
          } else {
            f.basePivot.rotation.z = -(jData.abduction * DEG2RAD) * signX;
            f.basePivot.rotation.x = jData.mcp * DEG2RAD;
            f.midPivot.rotation.x = jData.pip * DEG2RAD;
            f.distPivot.rotation.x = jData.dip * DEG2RAD;
          }
          return;
        }

        const ext = Math.max(0, Math.min(1, fingerExts[idx] !== undefined ? fingerExts[idx] : 1));
        const curl = 1.0 - ext; // 0 = straight, 1 = curled into palm

        if (f.spec.isThumb) {
          const opp = Math.max(0, Math.min(1, thumbOpp !== undefined ? thumbOpp : 0.25));
          f.basePivot.rotation.z = (0.55 - opp * 0.85) * signX;
          f.basePivot.rotation.x = 0.25 + opp * 0.55 + curl * 0.55;
          f.midPivot.rotation.x = curl * 0.75;
          f.distPivot.rotation.x = curl * 0.65;
        } else {
          f.basePivot.rotation.z = spreadAngles[idx] * (0.35 + spread * 0.9) * signX;
          f.basePivot.rotation.x = curl * 1.38;
          f.midPivot.rotation.x = curl * 1.48;
          f.distPivot.rotation.x = curl * 0.95;
        }
      });
    }

    _updateCameraPosition() {
      if (!this.camera) return;
      const { theta, phi, radius, targetY } = this.cam;
      const x = radius * Math.sin(phi) * Math.sin(theta);
      const y = targetY + radius * Math.cos(phi);
      const z = radius * Math.sin(phi) * Math.cos(theta);
      this.camera.position.set(x, y, z);
      this.camera.lookAt(0, targetY, 0.08);
    }

    setViewAngle(presetName) {
      const preset = VIEW_PRESETS[presetName] || VIEW_PRESETS.front;
      this.camTarget = { ...preset };
      if (presetName === "front") this.autoRotate = false;
    }

    zoom(delta) {
      this.camTarget.radius = Math.max(1.15, Math.min(3.6, this.camTarget.radius + delta));
    }

    setAutoRotate(enabled) {
      this.autoRotate = Boolean(enabled);
    }

    setSpeed(rate) {
      const val = Number(rate) || 1.0;
      this.speed = val;
      this.slowMotion = val <= 0.55;
      this._updateHud();
    }

    setSlowMotion(enabled) {
      if (enabled) {
        if (!this.slowMotion) this.prevSpeedBeforeSlowMo = this.speed || 1.0;
        this.slowMotion = true;
        this.speed = 0.4;
      } else {
        this.slowMotion = false;
        this.speed = this.prevSpeedBeforeSlowMo > 0.55 ? this.prevSpeedBeforeSlowMo : 1.0;
      }
      this._updateHud();
      return this.slowMotion;
    }

    toggleSlowMotion() {
      return this.setSlowMotion(!this.slowMotion);
    }

    buildSequenceFromText(text, allowFingerspell = true, signLanguage = "ASL") {
      const cleaned = (text || "").trim();
      if (!cleaned) {
        this.lastPlan = null;
        return [];
      }

      if (typeof window !== "undefined" && typeof window.SVPlanTextToSigns === "function") {
        const plan = window.SVPlanTextToSigns(cleaned, {
          signLanguage,
          allowFingerspell,
          catalogPayload: {
            words: Array.from(this.catalogMap.values()).filter((s) => s.category === "word" && !String(s.key).includes(" ")),
            phrases: Array.from(this.catalogMap.values()).filter((s) => String(s.key).includes(" ")),
            numbers: Array.from(this.catalogMap.values()).filter((s) => s.category === "number"),
            alphabets: Array.from(this.catalogMap.values()).filter((s) => s.category === "alphabet"),
            isl_signs: Array.from(this.catalogMap.values()).filter((s) => s.sign_language === "ISL"),
          },
        });
        this.lastPlan = plan;
        return plan.tokens || [];
      }

      const rawWords = cleaned.split(/\s+/);
      const tokens = [];
      let prevKey = null;

      for (let i = 0; i < rawWords.length; i++) {
        if (i + 2 < rawWords.length) {
          const three = `${rawWords[i]} ${rawWords[i + 1]} ${rawWords[i + 2]}`
            .replace(/[.,!?।]/g, "")
            .toUpperCase();
          if (WORD_POSES[three] || this.catalogMap.has(three)) {
            tokens.push({ display: three, key: three, sign_key: three, type: "word", kind: "phrase", status: "signed", supported: true, repeated_from_prev: prevKey === three });
            prevKey = three;
            i += 2;
            continue;
          }
        }
        if (i + 1 < rawWords.length) {
          const twoRaw = `${rawWords[i]} ${rawWords[i + 1]}`.replace(/[.,!?।]/g, "");
          const twoUpper = twoRaw.toUpperCase();
          const twoAlias = MULTILINGUAL_ALIASES[twoRaw] || MULTILINGUAL_ALIASES[twoUpper];
          if (WORD_POSES[twoUpper] || twoAlias || this.catalogMap.has(twoUpper)) {
            const key = twoAlias || twoUpper;
            tokens.push({ display: twoRaw, key, sign_key: key, type: "word", kind: "phrase", status: "signed", supported: true, repeated_from_prev: prevKey === key });
            prevKey = key;
            i++;
            continue;
          }
        }

        const rawClean = rawWords[i].replace(/[.,!?।"'()]/g, "");
        const upper = rawClean.toUpperCase();
        const aliasKey = MULTILINGUAL_ALIASES[rawClean] || MULTILINGUAL_ALIASES[upper];
        if (!rawClean) continue;

        if (aliasKey && (WORD_POSES[aliasKey] || this.catalogMap.has(aliasKey))) {
          tokens.push({ display: rawClean, key: aliasKey, sign_key: aliasKey, type: "word", kind: "word", status: "signed", supported: true, repeated_from_prev: prevKey === aliasKey });
          prevKey = aliasKey;
        } else if (WORD_POSES[upper]) {
          tokens.push({ display: upper, key: upper, sign_key: upper, type: "word", kind: "word", status: "signed", supported: true, repeated_from_prev: prevKey === upper });
          prevKey = upper;
        } else if (this.catalogMap.has(upper) && this.catalogMap.get(upper).category !== "alphabet") {
          tokens.push({ display: upper, key: upper, sign_key: upper, type: "sign", kind: "word", status: "signed", supported: true, repeated_from_prev: prevKey === upper });
          prevKey = upper;
        } else if (allowFingerspell && /^[A-Z0-9]+$/.test(upper)) {
          for (const ch of upper) {
            tokens.push({ display: ch, key: ch, sign_key: ch, type: "char", kind: "fingerspell", status: "fingerspelled", supported: true, repeated_from_prev: prevKey === ch });
            prevKey = ch;
          }
        } else {
          tokens.push({ display: rawWords[i], key: null, sign_key: null, type: "unsupported", kind: "unavailable", status: "unavailable", supported: false });
        }
      }
      return tokens;
    }

    poseForToken(token) {
      if (!token || !token.supported) {
        return { ...clonePose(DEFAULT_POSE), label: "Translation unavailable", unsupported: true, smile: -0.2, headYaw: 0.1 };
      }
      const key = String(token.sign_key || token.key || "").toUpperCase();
      const cat = this.catalogMap.get(key);
      if (cat && cat.pose && cat.pose.right_hand && cat.pose.left_hand) {
        const sp = cat.pose;
        const rh = sp.right_hand;
        const lh = sp.left_hand;
        const rw = (rh.palm_orientation && rh.palm_orientation.wrist_rot_deg) || [0, 0, 0];
        const lw = (lh.palm_orientation && lh.palm_orientation.wrist_rot_deg) || [0, 0, 0];
        const fe = sp.facial_expression || {};
        const mv = sp.movement || {};
        return {
          ...clonePose(DEFAULT_POSE),
          label: token.display || cat.label,
          signLanguage: cat.sign_language || "ASL",
          verificationStatus: cat.verification_status || "unverified",
          rHand: [...(rh.location?.target || DEFAULT_POSE.rHand)],
          rElbowHint: [...(rh.location?.elbow_hint || DEFAULT_POSE.rElbowHint)],
          rWristRot: [rw[0] * DEG2RAD, rw[1] * DEG2RAD, rw[2] * DEG2RAD],
          lHand: [...(lh.location?.target || DEFAULT_POSE.lHand)],
          lElbowHint: [...(lh.location?.elbow_hint || DEFAULT_POSE.lElbowHint)],
          lWristRot: [lw[0] * DEG2RAD, lw[1] * DEG2RAD, lw[2] * DEG2RAD],
          rFingers: [...(rh.fingers_ext || DEFAULT_POSE.rFingers)],
          lFingers: [...(lh.fingers_ext || DEFAULT_POSE.lFingers)],
          rJoints: cloneJoints(rh.joints),
          lJoints: cloneJoints(lh.joints),
          rSpread: rh.spread ?? 0.2,
          lSpread: lh.spread ?? 0.2,
          rThumbOpp: rh.thumb_position?.opposition ?? 0.25,
          lThumbOpp: lh.thumb_position?.opposition ?? 0.25,
          headTilt: (fe.head_tilt_deg || 0) * DEG2RAD,
          headYaw: (fe.head_yaw_deg || 0) * DEG2RAD,
          headNod: (fe.head_nod_deg || 0) * DEG2RAD,
          torsoLean: (fe.torso_lean_deg || 0) * DEG2RAD,
          smile: fe.smile ?? 0.45,
          browLift: fe.brow_lift ?? 0.0,
          mouthOpen: fe.mouth_open ?? 0.0,
          motion: mv.type || cat.motion || "static",
          durationMs: mv.duration_ms || (token.type === "char" ? 1100 : 1450),
          keyframes: Array.isArray(mv.keyframes) ? mv.keyframes.map((k) => ({ ...k })) : null,
          repeatedFromPrev: Boolean(token.repeated_from_prev),
        };
      }

      if (WORD_POSES[key]) {
        const base = { ...clonePose(DEFAULT_POSE), ...WORD_POSES[key], label: token.display };
        base.rJoints = buildDefaultJoints(base.rFingers);
        base.lJoints = buildDefaultJoints(base.lFingers);
        base.repeatedFromPrev = Boolean(token.repeated_from_prev);
        return base;
      }
      const override = LETTER_POSE_OVERRIDES[key] || {};
      const res = {
        ...clonePose(DEFAULT_POSE),
        rHand: [0.24, 1.36, 0.34],
        rElbowHint: [0.34, 1.14, 0.06],
        rWristRot: [0.05, -0.1, 0.0],
        rFingers: cat && cat.fingers ? [...cat.fingers] : [1, 1, 1, 1, 1],
        motion: cat && cat.motion ? cat.motion : "hold",
        smile: 0.5,
        ...override,
        label: token.display,
        repeatedFromPrev: Boolean(token.repeated_from_prev),
      };
      res.rJoints = buildDefaultJoints(res.rFingers);
      res.lJoints = buildDefaultJoints(res.lFingers);
      return res;
    }

    _beginStep(token, idx) {
      this.currentIndex = idx;
      this.stepProgress = 0;
      this.startPose = clonePose(this.currentPose);
      this.targetPose = this.poseForToken(token);
      this.onTokenChange && this.onTokenChange(idx, token);
      this._updateHud();
    }

    loadSequence(tokens, opts = {}) {
      this.sequence = tokens || [];
      this.currentIndex = 0;
      this.stepProgress = 0;
      if (opts.loop !== undefined) this.loopDemo = Boolean(opts.loop);

      if (this.sequence.length > 0) {
        this.playing = true;
        this._beginStep(this.sequence[0], 0);
      } else {
        this.startPose = clonePose(this.currentPose);
        this.targetPose = clonePose(DEFAULT_POSE);
        this.playing = false;
        this._updateHud();
      }
    }

    demonstrateSign(text, opts = {}) {
      const tokens = this.buildSequenceFromText(text, opts.allowFingerspell !== false, opts.signLanguage || "ASL");
      this.loadSequence(tokens, opts);
      return tokens;
    }

    jumpToIndex(idx) {
      if (!this.sequence.length || idx < 0 || idx >= this.sequence.length) return;
      this.playing = true;
      this._beginStep(this.sequence[idx], idx);
    }

    play() {
      if (!this.sequence.length) return;
      const idx = this.currentIndex >= this.sequence.length ? 0 : this.currentIndex;
      this.playing = true;
      this._beginStep(this.sequence[idx], idx);
    }

    pause() {
      this.playing = false;
      this._updateHud();
    }

    replay() {
      if (!this.sequence.length) return;
      this.playing = true;
      this._beginStep(this.sequence[0], 0);
    }

    _updateHud() {
      if (this.hudLabelEl) {
        const lbl = this.targetPose?.unsupported
          ? (window.SVI18n ? window.SVI18n.t("trans_unavail_badge") : "Translation unavailable")
          : `${this.targetPose?.label || "Ready"}`;
        this.hudLabelEl.textContent = lbl;
      }
      if (this.hudPillEl) {
        this.hudPillEl.classList.toggle("is-unsupported", Boolean(this.targetPose?.unsupported));
        this.hudPillEl.classList.toggle("is-playing", Boolean(this.playing));
      }
      if (this.hudSpeedEl) {
        this.hudSpeedEl.textContent = this.slowMotion ? `${this.speed}x Slow-Mo` : `${this.speed}x`;
        this.hudSpeedEl.classList.toggle("is-slowmo", this.slowMotion);
      }
    }

    lerp(a, b, t) {
      return a + (b - a) * t;
    }

    _evalKeyframeOffsets(keyframes, kfT) {
      const zero = { rx: 0, ry: 0, rz: 0, lx: 0, ly: 0, lz: 0, rwx: 0, rwy: 0, rwz: 0, lwx: 0, lwy: 0, lwz: 0 };
      if (!Array.isArray(keyframes) || !keyframes.length) return zero;
      if (keyframes.length === 1) {
        const k = keyframes[0];
        const ro = k.right_offset || [0, 0, 0];
        const lo = k.left_offset || [0, 0, 0];
        const rw = k.right_wrist_delta_deg || [0, 0, 0];
        const lw = k.left_wrist_delta_deg || [0, 0, 0];
        return {
          rx: ro[0] || 0, ry: ro[1] || 0, rz: ro[2] || 0,
          lx: lo[0] || 0, ly: lo[1] || 0, lz: lo[2] || 0,
          rwx: (rw[0] || 0) * DEG2RAD, rwy: (rw[1] || 0) * DEG2RAD, rwz: (rw[2] || 0) * DEG2RAD,
          lwx: (lw[0] || 0) * DEG2RAD, lwy: (lw[1] || 0) * DEG2RAD, lwz: (lw[2] || 0) * DEG2RAD,
        };
      }
      const clampedT = Math.max(0, Math.min(1, kfT));
      let a = keyframes[0];
      let b = keyframes[keyframes.length - 1];
      for (let i = 0; i < keyframes.length - 1; i++) {
        if (clampedT >= (keyframes[i].t ?? 0) && clampedT <= (keyframes[i + 1].t ?? 1)) {
          a = keyframes[i];
          b = keyframes[i + 1];
          break;
        }
      }
      const span = Math.max(0.001, (b.t ?? 1) - (a.t ?? 0));
      const u = smoothstep((clampedT - (a.t ?? 0)) / span);
      const rA = a.right_offset || [0, 0, 0];
      const rB = b.right_offset || [0, 0, 0];
      const lA = a.left_offset || [0, 0, 0];
      const lB = b.left_offset || [0, 0, 0];
      const rwA = a.right_wrist_delta_deg || [0, 0, 0];
      const rwB = b.right_wrist_delta_deg || [0, 0, 0];
      const lwA = a.left_wrist_delta_deg || [0, 0, 0];
      const lwB = b.left_wrist_delta_deg || [0, 0, 0];
      return {
        rx: this.lerp(rA[0] || 0, rB[0] || 0, u),
        ry: this.lerp(rA[1] || 0, rB[1] || 0, u),
        rz: this.lerp(rA[2] || 0, rB[2] || 0, u),
        lx: this.lerp(lA[0] || 0, lB[0] || 0, u),
        ly: this.lerp(lA[1] || 0, lB[1] || 0, u),
        lz: this.lerp(lA[2] || 0, lB[2] || 0, u),
        rwx: this.lerp(rwA[0] || 0, rwB[0] || 0, u) * DEG2RAD,
        rwy: this.lerp(rwA[1] || 0, rwB[1] || 0, u) * DEG2RAD,
        rwz: this.lerp(rwA[2] || 0, rwB[2] || 0, u) * DEG2RAD,
        lwx: this.lerp(lwA[0] || 0, lwB[0] || 0, u) * DEG2RAD,
        lwy: this.lerp(lwA[1] || 0, lwB[1] || 0, u) * DEG2RAD,
        lwz: this.lerp(lwA[2] || 0, lwB[2] || 0, u) * DEG2RAD,
      };
    }

    loop(ts) {
      const dt = Math.min(0.05, (ts - (this.lastTime || ts)) / 1000);
      this.lastTime = ts;
      const timeSec = ts / 1000;

      if (this.playing && this.sequence.length > 0) {
        const currentToken = this.sequence[this.currentIndex];
        const baseDurSec = this.targetPose?.durationMs
          ? this.targetPose.durationMs / 1000
          : (currentToken && currentToken.type === "char" ? 1.15 : 1.5);
        this.stepProgress += (dt * this.speed) / Math.max(0.45, baseDurSec);
        if (this.stepProgress >= 1) {
          const nextIdx = this.currentIndex + 1;
          if (nextIdx >= this.sequence.length) {
            if (this.loopDemo) {
              this._beginStep(this.sequence[0], 0);
            } else {
              this.playing = false;
              this.stepProgress = 0;
              this.startPose = clonePose(this.currentPose);
              this.targetPose = clonePose(DEFAULT_POSE);
              this.onFinish && this.onFinish();
              this._updateHud();
            }
          } else {
            this._beginStep(this.sequence[nextIdx], nextIdx);
          }
        }
      }

      // Unified smooth transition + repeated-letter rebound + keyframe trajectory
      const transEnd = 0.28;
      let blend = 1.0;
      let repeatBump = 0.0;
      let kfT = 0.0;

      if (this.playing && this.sequence.length > 0) {
        if (this.stepProgress < transEnd) {
          const rawU = this.stepProgress / transEnd;
          blend = smoothstep(rawU);
          if (this.targetPose.repeatedFromPrev) {
            repeatBump = Math.sin(Math.PI * rawU);
          }
          kfT = 0.0;
        } else {
          blend = 1.0;
          kfT = (this.stepProgress - transEnd) / (1.0 - transEnd);
        }
      } else {
        // Gentle idle return lerp when paused/finished
        blend = Math.min(1, dt * (7.5 * Math.max(0.45, this.speed)));
      }

      const fromPose = this.playing && this.sequence.length > 0 ? this.startPose : this.currentPose;
      const kOff = this.playing && this.sequence.length > 0
        ? this._evalKeyframeOffsets(this.targetPose.keyframes, kfT)
        : { rx: 0, ry: 0, rz: 0, lx: 0, ly: 0, lz: 0, rwx: 0, rwy: 0, rwz: 0, lwx: 0, lwy: 0, lwz: 0 };

      // Blend startPose -> keyframe-0 targetPose cleanly, then layer keyframe delta & repeat rebound
      const k0Off = this.playing && this.sequence.length > 0 && blend < 1.0
        ? this._evalKeyframeOffsets(this.targetPose.keyframes, 0.0)
        : kOff;
      const activeK = blend < 1.0 ? k0Off : kOff;
      const repeatShiftX = (this.targetPose.repeatedFromPrev ? 0.022 * blend : 0) + repeatBump * 0.042;
      const repeatShiftY = repeatBump * 0.032;

      for (let i = 0; i < 3; i++) {
        const rxOff = i === 0 ? activeK.rx + repeatShiftX : i === 1 ? activeK.ry + repeatShiftY : activeK.rz;
        const lxOff = i === 0 ? activeK.lx : i === 1 ? activeK.ly : activeK.lz;
        const rwrOff = i === 0 ? activeK.rwx : i === 1 ? activeK.rwy : activeK.rwz;
        const lwrOff = i === 0 ? activeK.lwx : i === 1 ? activeK.lwy : activeK.lwz;

        this.currentPose.rHand[i] = this.lerp(fromPose.rHand[i], this.targetPose.rHand[i] + rxOff, blend);
        this.currentPose.rElbowHint[i] = this.lerp(fromPose.rElbowHint[i], this.targetPose.rElbowHint[i], blend);
        this.currentPose.rWristRot[i] = this.lerp(fromPose.rWristRot[i], this.targetPose.rWristRot[i] + rwrOff, blend);
        this.currentPose.lHand[i] = this.lerp(fromPose.lHand[i], this.targetPose.lHand[i] + lxOff, blend);
        this.currentPose.lElbowHint[i] = this.lerp(fromPose.lElbowHint[i], this.targetPose.lElbowHint[i], blend);
        this.currentPose.lWristRot[i] = this.lerp(fromPose.lWristRot[i], this.targetPose.lWristRot[i] + lwrOff, blend);
      }

      const relax = repeatBump * 0.16;
      for (let i = 0; i < 5; i++) {
        const fname = FINGER_KEYS[i];
        this.currentPose.rFingers[i] = Math.max(0, Math.min(1, this.lerp(fromPose.rFingers[i], this.targetPose.rFingers[i], blend) + (i > 0 ? relax * 0.5 : 0)));
        this.currentPose.lFingers[i] = this.lerp(fromPose.lFingers[i], this.targetPose.lFingers[i], blend);

        ["mcp", "pip", "dip", "abduction"].forEach((j) => {
          const rA = fromPose.rJoints?.[fname]?.[j] ?? 10;
          const rB = this.targetPose.rJoints?.[fname]?.[j] ?? 10;
          let rVal = this.lerp(rA, rB, blend);
          if (repeatBump > 0 && j !== "abduction") {
            rVal = Math.max(0, rVal * (1.0 - 0.22 * repeatBump));
          }
          this.currentPose.rJoints[fname][j] = rVal;

          const lA = fromPose.lJoints?.[fname]?.[j] ?? 10;
          const lB = this.targetPose.lJoints?.[fname]?.[j] ?? 10;
          this.currentPose.lJoints[fname][j] = this.lerp(lA, lB, blend);
        });
      }
      ["rSpread", "lSpread", "rThumbOpp", "lThumbOpp", "headTilt", "headYaw", "headNod", "torsoLean", "smile", "browLift", "mouthOpen"].forEach((k) => {
        this.currentPose[k] = this.lerp(fromPose[k] ?? DEFAULT_POSE[k], this.targetPose[k] ?? DEFAULT_POSE[k], blend);
      });
      this.currentPose.motion = this.targetPose.motion;
      this.currentPose.label = this.targetPose.label;
      this.currentPose.unsupported = this.targetPose.unsupported;
      this.currentPose.keyframes = this.targetPose.keyframes;

      // Update camera orbit smoothing
      if (this.autoRotate && !this.isDragging) {
        this.camTarget.theta += dt * 0.28;
      }
      const camSmooth = Math.min(1, dt * 8);
      ["theta", "phi", "radius", "targetY"].forEach((k) => {
        this.cam[k] = this.lerp(this.cam[k], this.camTarget[k], camSmooth);
      });

      if (this.mode === "3d") {
        this._render3D(timeSec, dt);
      } else {
        this._render2DFallback(timeSec);
      }

      this.rafId = requestAnimationFrame((t) => this.loop(t));
    }

    _computeDynamicOffsets(timeSec) {
      const p = this.currentPose;
      const spd = Math.max(0.35, this.speed);
      const t = timeSec * spd;
      let rx = 0, ry = 0, rz = 0, wristRoll = 0, nodExtra = 0, yawExtra = 0;

      if (p.motion === "wave") {
        rx = Math.sin(t * 5.2) * 0.065;
        wristRoll = Math.sin(t * 5.2) * 0.35;
      } else if (p.motion === "urgent_wave") {
        rx = Math.sin(t * 9.5) * 0.085;
        wristRoll = Math.sin(t * 9.5) * 0.45;
        ry = Math.cos(t * 9.5) * 0.03;
      } else if (p.motion === "chin_out") {
        const wave = (Math.sin(t * 3.8) + 1) * 0.5;
        rz = wave * 0.14;
        ry = -wave * 0.06;
        nodExtra = wave * 0.08;
      } else if (p.motion === "nod") {
        const wave = Math.sin(t * 6.0);
        ry = wave * 0.045;
        nodExtra = wave * 0.10;
      } else if (p.motion === "shake_no") {
        yawExtra = Math.sin(t * 6.2) * 0.14;
        rx = Math.sin(t * 6.2) * 0.02;
      } else if (p.motion === "circle") {
        rx = Math.cos(t * 4.5) * 0.05;
        ry = Math.sin(t * 4.5) * 0.05;
      } else if (p.motion === "lift") {
        const lift = (Math.sin(t * 3.6) + 1) * 0.5;
        ry = lift * 0.10;
      } else if (p.motion === "tap") {
        ry = Math.sin(t * 6.0) * 0.035;
        rz = Math.sin(t * 6.0) * 0.025;
      } else if (p.motion === "cross") {
        const ph = (t * 2.2) % 2;
        if (ph < 1) {
          ry = (0.5 - ph) * 0.07;
        } else {
          rz = (ph - 1.5) * 0.07;
        }
      } else if (p.motion === "pulse") {
        rz = Math.sin(t * 3.5) * 0.045;
      } else {
        ry = Math.sin(timeSec * 1.6) * 0.012;
      }

      return { rx, ry, rz, wristRoll, nodExtra, yawExtra };
    }

    _render3D(timeSec, dt) {
      const THREE = window.THREE;
      if (!THREE || !this.renderer) return;

      const p = this.currentPose;
      const hasExplicitKfs = Array.isArray(p.keyframes) && p.keyframes.length > 1;
      const off = hasExplicitKfs ? { rx: 0, ry: 0, rz: 0, wristRoll: 0, nodExtra: 0, yawExtra: 0 } : this._computeDynamicOffsets(timeSec);

      // Subtle breathing & torso posture
      const breathe = Math.sin(timeSec * 1.9) * 0.008;
      this.torsoGroup.position.y = 0.84 + breathe;
      this.torsoGroup.rotation.x = p.torsoLean;
      this.torsoGroup.rotation.y = Math.sin(timeSec * 0.9) * 0.03;

      // Head expression & movement
      this.headGroup.rotation.z = p.headTilt;
      this.headGroup.rotation.y = p.headYaw + off.yawExtra;
      this.headGroup.rotation.x = p.headNod + off.nodExtra;

      // Natural blinking every ~4 seconds
      const blinkCycle = timeSec % 4.2;
      const blinkScale = blinkCycle > 4.05 ? Math.sin(((blinkCycle - 4.05) / 0.15) * Math.PI) * 0.95 : 0.12;
      this.eyeLids.forEach((lid) => {
        lid.scale.y = Math.max(0.12, blinkScale);
      });

      // Eyebrow raise / furrow
      const browY = 0.136 + p.browLift * 0.014;
      this.leftBrow.position.y = browY;
      this.rightBrow.position.y = browY;
      this.leftBrow.rotation.z = p.browLift * 0.2;
      this.rightBrow.rotation.z = -p.browLift * 0.2;

      // Mouth smile / concern / open
      const s = p.smile;
      this.mouthMesh.rotation.z = s >= 0 ? Math.PI : 0;
      this.mouthMesh.scale.set(1, Math.max(0.25, Math.abs(s) + p.mouthOpen * 0.6), 1);

      // Update Arm Rigs (using both hands' full joint specs)
      const rightShoulder = [0.215, 1.31 + breathe, 0.0];
      const leftShoulder = [-0.215, 1.31 + breathe, 0.0];

      const rHandPos = [p.rHand[0] + off.rx, p.rHand[1] + off.ry, p.rHand[2] + off.rz];
      const rWristRot = [p.rWristRot[0], p.rWristRot[1], p.rWristRot[2] + off.wristRoll];

      this._updateArmRig(
        THREE,
        this.rightArmRig,
        rightShoulder,
        p.rElbowHint,
        rHandPos,
        rWristRot,
        p.rFingers,
        p.rSpread,
        p.rThumbOpp,
        p.rJoints
      );

      this._updateArmRig(
        THREE,
        this.leftArmRig,
        leftShoulder,
        p.lElbowHint,
        p.lHand,
        p.lWristRot,
        p.lFingers,
        p.lSpread ?? 0.2,
        p.lThumbOpp ?? 0.25,
        p.lJoints
      );

      // Rotate holographic stage rings & particles
      if (this.holoRing1) this.holoRing1.rotation.z += dt * 0.35;
      if (this.holoRing2) this.holoRing2.rotation.z -= dt * 0.55;
      if (this.ambientParticles) this.ambientParticles.rotation.y += dt * 0.08;

      this._updateCameraPosition();
      this.renderer.render(this.scene, this.camera);
    }

    _render2DFallback(timeSec) {
      const ctx = this.ctx2d;
      if (!ctx || !this.fallbackCanvas) return;
      const w = this.fallbackCanvas.width;
      const h = this.fallbackCanvas.height;
      ctx.clearRect(0, 0, w, h);

      const p = this.currentPose;
      const hasExplicitKfs = Array.isArray(p.keyframes) && p.keyframes.length > 1;
      const off = hasExplicitKfs ? { rx: 0, ry: 0 } : this._computeDynamicOffsets(timeSec);

      const th = AVATAR_THEMES[this.avatarStyle] || AVATAR_THEMES.cyber;
      // Holographic gradient backdrop
      const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.36, 20, w * 0.5, h * 0.5, w * 0.55);
      bgGrad.addColorStop(0, th.glowColor);
      bgGrad.addColorStop(0.55, "rgba(124, 58, 237, 0.16)");
      bgGrad.addColorStop(1, "rgba(6, 11, 25, 0)");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // True 3D orthographic-perspective projection around camera theta/radius so Left/Right/Side/Hands presets differ accurately
      const zoomScale = 2.35 / Math.max(1.05, this.cam.radius || 2.35);
      const theta = this.cam.theta || 0;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const cx = w * 0.5;
      const projX = (x3, z3 = 0) => cx + (-x3 * cosT + (z3 - 0.15) * sinT) * w * 0.52 * zoomScale;
      const projY = (y3) => h * 0.52 - ((y3 - (this.cam.targetY || 1.24)) * h * 0.56 * zoomScale);
      const depthZ = (x3, z3 = 0) => x3 * sinT + z3 * cosT;

      // Hologram platform ellipse
      ctx.strokeStyle = th.ringStroke;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, projY(0.75), w * 0.24 * zoomScale, 18 * zoomScale, 0, 0, Math.PI * 2);
      ctx.stroke();

      const rShX = projX(0.215, 0);
      const lShX = projX(-0.215, 0);
      const shoulderY = projY(1.31);
      const waistY = projY(0.84);
      const shSpanHalf = Math.max(18 * zoomScale, Math.abs(lShX - rShX) * 0.5);

      const torsoGrad = ctx.createLinearGradient(cx - shSpanHalf, shoulderY, cx + shSpanHalf, waistY);
      torsoGrad.addColorStop(0, th.torsoTop);
      torsoGrad.addColorStop(1, th.torsoBottom);
      ctx.fillStyle = torsoGrad;
      ctx.beginPath();
      ctx.moveTo(cx - shSpanHalf, shoulderY);
      ctx.quadraticCurveTo(cx, shoulderY - 12 * zoomScale, cx + shSpanHalf, shoulderY);
      ctx.lineTo(cx + shSpanHalf * 1.05, waistY);
      ctx.lineTo(cx - shSpanHalf * 1.05, waistY);
      ctx.closePath();
      ctx.fill();

      // Head with yaw/tilt/expression
      const headX = projX(0, 0.02);
      const headY = projY(1.56) + p.headNod * 35 * zoomScale;
      ctx.fillStyle = "#f1c29b";
      ctx.fillRect(headX - 11 * zoomScale, shoulderY - 28 * zoomScale, 22 * zoomScale, 30 * zoomScale);
      ctx.save();
      ctx.translate(headX, headY);
      ctx.scale(zoomScale, zoomScale);
      ctx.rotate(p.headTilt);
      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.arc(0, -8, 40, Math.PI, 0);
      ctx.fill();

      const faceGrad = ctx.createRadialGradient(-10, -10, 6, 0, 0, 42);
      faceGrad.addColorStop(0, "#ffd8b8");
      faceGrad.addColorStop(1, "#e5a97e");
      ctx.fillStyle = faceGrad;
      ctx.beginPath();
      ctx.ellipse(0, 4, 33, 40, 0, 0, Math.PI * 2);
      ctx.fill();

      const eyeShift = -sinT * 10 + p.headYaw * 16;
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(-12 + eyeShift, -2, 3.8, 0, Math.PI * 2);
      ctx.arc(12 + eyeShift, -2, 3.8, 0, Math.PI * 2);
      ctx.fill();

      // Expressive eyebrows & smile
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2.4;
      const browLiftPx = (p.browLift || 0) * -6;
      ctx.beginPath();
      ctx.moveTo(-18 + eyeShift, -10 + browLiftPx);
      ctx.lineTo(-6 + eyeShift, -11 + browLiftPx);
      ctx.moveTo(6 + eyeShift, -11 + browLiftPx);
      ctx.lineTo(18 + eyeShift, -10 + browLiftPx);
      ctx.stroke();

      ctx.strokeStyle = "#9a3412";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      if ((p.smile || 0) >= 0) {
        ctx.arc(eyeShift * 0.6, 12, 11, 0.15 * Math.PI, 0.85 * Math.PI);
      } else {
        ctx.arc(eyeShift * 0.6, 20, 10, 1.15 * Math.PI, 1.85 * Math.PI);
      }
      ctx.stroke();
      ctx.restore();

      const rPos = [p.rHand[0] + off.rx, p.rHand[1] + off.ry, p.rHand[2]];
      const arms = [
        {
          z: depthZ(p.lHand[0], p.lHand[2]),
          sx: lShX, sy: shoulderY + 6 * zoomScale,
          ex: projX(p.lElbowHint[0], p.lElbowHint[2]), ey: projY(p.lElbowHint[1]),
          hx: projX(p.lHand[0], p.lHand[2]), hy: projY(p.lHand[1]),
          fingers: p.lFingers, joints: p.lJoints, wristRot: p.lWristRot, primary: false, isRight: false, scale: zoomScale,
        },
        {
          z: depthZ(rPos[0], rPos[2]),
          sx: rShX, sy: shoulderY + 6 * zoomScale,
          ex: projX(p.rElbowHint[0], p.rElbowHint[2]), ey: projY(p.rElbowHint[1]),
          hx: projX(rPos[0], rPos[2]), hy: projY(rPos[1]),
          fingers: p.rFingers, joints: p.rJoints, wristRot: p.rWristRot, primary: true, isRight: true, scale: zoomScale,
        },
      ];
      arms.sort((a, b) => a.z - b.z);
      arms.forEach((a) => this._draw2DArm(ctx, a.sx, a.sy, a.ex, a.ey, a.hx, a.hy, a.fingers, a.primary, a.joints, a.wristRot, a.scale));
    }

    _draw2DArm(ctx, sx, sy, ex, ey, hx, hy, fingers, isPrimary, joints, wristRot, zoomScale = 1) {
      const th = AVATAR_THEMES[this.avatarStyle] || AVATAR_THEMES.cyber;
      ctx.save();
      ctx.lineCap = "round";
      ctx.strokeStyle = th.armStroke;
      ctx.lineWidth = 18 * Math.min(1.45, zoomScale);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      ctx.strokeStyle = "#f1c29b";
      ctx.lineWidth = 13 * Math.min(1.45, zoomScale);
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(hx, hy);
      ctx.stroke();

      const hs = Math.min(1.6, Math.max(0.85, zoomScale));
      ctx.save();
      ctx.translate(hx, hy);
      ctx.scale(hs, hs);
      const roll = wristRot && wristRot[2] ? wristRot[2] : 0;
      const yaw = wristRot && wristRot[1] ? wristRot[1] : 0;
      ctx.rotate(roll * 0.7);

      ctx.fillStyle = Math.abs(yaw) > 1.7 ? "#d99f76" : "#ffd5b4";
      ctx.strokeStyle = isPrimary ? th.palmStroke : "rgba(255,255,255,0.28)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 13, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const offsets = [-12, -7, -1, 5, 11];
      const baseAngles = [-0.85, -0.25, -0.05, 0.15, 0.35];
      const lengths = [17, 24, 27, 25, 20];
      fingers.forEach((ext, i) => {
        const fname = FINGER_KEYS[i];
        const j = joints && joints[fname];
        const abd = j ? -(j.abduction || 0) * DEG2RAD * 0.45 : baseAngles[i] * 0.5;
        const bendFactor = j ? 1 - Math.min(0.85, ((j.mcp + j.pip + j.dip) / 280) * 0.78) : 0.25 + ext * 0.75;
        const totalLen = 6 + bendFactor * (lengths[i] - 5);
        const angle = -Math.PI / 2 + abd;
        const fx = offsets[i];
        const fy = -6;
        ctx.strokeStyle = bendFactor > 0.55 ? "#ffe2c9" : "#dfb18e";
        ctx.lineWidth = 4.8;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + Math.cos(angle) * totalLen, fy + Math.sin(angle) * totalLen);
        ctx.stroke();
      });
      ctx.restore();
      ctx.restore();
    }

    getCanvasElement() {
      return this.mode === "3d" ? this.webglDom : this.fallbackCanvas;
    }

    getActiveToken() {
      return this.sequence && this.sequence[this.currentIndex] ? this.sequence[this.currentIndex] : null;
    }

    destroy() {
      if (this.rafId) cancelAnimationFrame(this.rafId);
      if (this._ro) this._ro.disconnect();
      if (this.renderer) {
        this.renderer.dispose();
      }
      if (typeof window !== "undefined" && Array.isArray(window.SVAvatarInstances)) {
        window.SVAvatarInstances = window.SVAvatarInstances.filter((inst) => inst !== this);
      }
    }
  }

  window.SignAvatarPlayer = SignAvatarPlayer;
  window.SVApplyAvatarStyle = function (styleName) {
    const clean = AVATAR_THEMES[String(styleName || "").trim().toLowerCase()]
      ? String(styleName).trim().toLowerCase()
      : "cyber";
    window.SV_USER_AVATAR = clean;
    if (Array.isArray(window.SVAvatarInstances)) {
      window.SVAvatarInstances.forEach((inst) => {
        if (inst && typeof inst.setAvatarStyle === "function") {
          inst.setAvatarStyle(clean);
        }
      });
    }
    return clean;
  };
  window.SVPlaySignOnAvatar = function (signText, signLanguage = "ASL") {
    const clean = String(signText || "").trim();
    if (!clean || !Array.isArray(window.SVAvatarInstances) || !window.SVAvatarInstances.length) {
      return false;
    }
    const preferredIds = ["vsAvatarStage", "transAvatarStage", "practiceAvatar3dStage", "homeDemoAvatarStage", "heroAvatarStage", "svAssistantMiniAvatar"];
    let target = null;
    for (const pid of preferredIds) {
      target = window.SVAvatarInstances.find(
        (inst) => inst && inst.host && inst.host.id === pid && inst.host.offsetParent !== null
      );
      if (target) break;
    }
    if (!target) {
      target = window.SVAvatarInstances.find((inst) => inst && inst.host && inst.host.offsetParent !== null) || window.SVAvatarInstances[0];
    }
    if (!target) return false;
    target.demonstrateSign(clean, { loop: false, signLanguage });
    return true;
  };

  window.SVPlaySignPlanOnAvatar = function (plan) {
    if (!plan || !Array.isArray(plan.tokens) || !Array.isArray(window.SVAvatarInstances) || !window.SVAvatarInstances.length) {
      return false;
    }
    const playable = plan.tokens.filter((tk) => tk && tk.supported && tk.sign_key);
    if (!playable.length) return false;
    const preferredIds = ["vsAvatarStage", "transAvatarStage", "practiceAvatar3dStage", "homeDemoAvatarStage", "heroAvatarStage", "svAssistantMiniAvatar"];
    let target = null;
    for (const pid of preferredIds) {
      target = window.SVAvatarInstances.find(
        (inst) => inst && inst.host && inst.host.id === pid && inst.host.offsetParent !== null
      );
      if (target) break;
    }
    if (!target) {
      target = window.SVAvatarInstances.find((inst) => inst && inst.host && inst.host.offsetParent !== null) || window.SVAvatarInstances[0];
    }
    if (!target) return false;
    target.lastPlan = plan;
    target.loadSequence(plan.tokens, { loop: false });
    return true;
  };
})();
