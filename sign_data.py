"""
Structured Sign Language Vocabulary & Lesson Definitions for Silent Voice.
Provides:
- Explicit sign_language tagging ('ASL' or 'ISL') on every entry
- Extended anatomical pose schema (finger joint angles, thumb position, palm orientation,
  body location, left & right hands, movement keyframes, facial expression) alongside
  backward-compatible legacy fields (fingers, motion, camera_supported, etc.)
- Verification status ('unverified' by default until a human reviewer verifies) + reference_source
"""
from copy import deepcopy
import json

SIGN_LANGUAGES = ("ASL", "ISL")
VERIFICATION_STATUSES = ("unverified", "verified")
FINGER_NAMES = ("thumb", "index", "middle", "ring", "pinky")

JOINT_ANGLE_LIMITS = {
    "mcp": (-15.0, 100.0),
    "pip": (0.0, 115.0),
    "dip": (0.0, 90.0),
    "abduction": (-30.0, 50.0),
}

_HAND_DEFAULT_LOC = {
    "right": {"zone": "neutral_space", "target": [0.24, 1.06, 0.22], "elbow_hint": [0.34, 1.12, 0.02], "contact": False},
    "left": {"zone": "neutral_space", "target": [-0.26, 0.96, 0.14], "elbow_hint": [-0.34, 1.10, -0.02], "contact": False},
}


def _clamp(val: float, lo: float, hi: float) -> float:
    return round(max(lo, min(hi, float(val))), 2)


def _norm_vec(v) -> list:
    x, y, z = float(v[0]), float(v[1]), float(v[2])
    mag = (x * x + y * y + z * z) ** 0.5
    if mag < 1e-6:
        return [0.0, 0.0, 1.0]
    return [round(x / mag, 3), round(y / mag, 3), round(z / mag, 3)]


def _palm_orientation(facing: str, wrist_rot_deg: list) -> dict:
    normal_map = {
        "forward": [0.0, 0.0, 1.0],
        "inward": [0.0, 0.0, -1.0],
        "body": [0.0, -0.25, -0.97],
        "outward": [0.45, 0.0, 0.89],
        "side_left": [-0.94, 0.0, 0.34],
        "side_right": [0.94, 0.0, 0.34],
        "down": [0.0, -0.96, 0.28],
        "up": [0.0, 0.96, 0.28],
        "neutral": [-0.15, 0.15, 0.98],
    }
    return {
        "facing": facing,
        "normal": _norm_vec(normal_map.get(facing, [0.0, 0.0, 1.0])),
        "wrist_rot_deg": [round(float(wrist_rot_deg[0]), 2), round(float(wrist_rot_deg[1]), 2), round(float(wrist_rot_deg[2]), 2)],
    }


def _joints_from_extensions(
    fingers_ext: list,
    spread: float = 0.2,
    thumb_opp: float = 0.25,
    *,
    curved: bool = False,
    o_pinch: bool = False,
    ok_pinch: bool = False,
    overrides: dict = None,
) -> dict:
    """Convert normalized [thumb, index, middle, ring, pinky] extensions to anatomical MCP/PIP/DIP/abduction angles."""
    base_abd = [0.0, -11.0, -1.5, 8.0, 17.0]
    joints = {}
    for idx, fname in enumerate(FINGER_NAMES):
        ext = _clamp(fingers_ext[idx] if idx < len(fingers_ext) else 0.75, 0.0, 1.0)
        curl = 1.0 - ext
        if fname == "thumb":
            mcp = 8.0 + curl * 38.0 + thumb_opp * 24.0
            pip = 6.0 + curl * 42.0 + thumb_opp * 16.0
            dip = 4.0 + curl * 34.0 + thumb_opp * 10.0
            abd = 34.0 * ext - thumb_opp * 28.0 + 4.0
        else:
            abd = base_abd[idx] * (0.18 + spread * 0.95)
            if o_pinch:
                mcp = 46.0 - ext * 10.0
                pip = 64.0 - ext * 10.0
                dip = 48.0 - ext * 8.0
            elif curved:
                mcp = 30.0 + curl * 22.0
                pip = 52.0 + curl * 28.0
                dip = 40.0 + curl * 24.0
            elif ok_pinch and idx == 1:
                mcp = 48.0
                pip = 66.0
                dip = 52.0
            else:
                mcp = 2.0 + curl * 86.0
                pip = 3.0 + curl * 101.0
                dip = 2.0 + curl * 76.0
        joints[fname] = {
            "mcp": _clamp(mcp, *JOINT_ANGLE_LIMITS["mcp"]),
            "pip": _clamp(pip, *JOINT_ANGLE_LIMITS["pip"]),
            "dip": _clamp(dip, *JOINT_ANGLE_LIMITS["dip"]),
            "abduction": _clamp(abd, *JOINT_ANGLE_LIMITS["abduction"]),
        }

    if overrides:
        for fname, ov in overrides.items():
            if fname in joints and isinstance(ov, dict):
                for jname, val in ov.items():
                    if jname in JOINT_ANGLE_LIMITS:
                        joints[fname][jname] = _clamp(val, *JOINT_ANGLE_LIMITS[jname])
    return joints


def _build_hand_spec(
    side: str,
    *,
    active: bool,
    fingers_ext: list,
    spread: float = 0.2,
    thumb_opp: float = 0.25,
    thumb_contact: str = "none",
    thumb_mode: str = "relaxed",
    palm_facing: str = "forward",
    wrist_rot_deg: list = None,
    zone: str = None,
    target: list = None,
    elbow_hint: list = None,
    contact: bool = False,
    curved: bool = False,
    o_pinch: bool = False,
    ok_pinch: bool = False,
    joint_overrides: dict = None,
) -> dict:
    default_loc = _HAND_DEFAULT_LOC[side]
    wrot = wrist_rot_deg or ([0.0, 0.0, 0.0] if not active else [4.0, -6.0, 0.0])
    joints = _joints_from_extensions(
        fingers_ext,
        spread=spread,
        thumb_opp=thumb_opp,
        curved=curved,
        o_pinch=o_pinch,
        ok_pinch=ok_pinch,
        overrides=joint_overrides,
    )
    return {
        "active": bool(active),
        "fingers_ext": [round(float(x), 3) for x in fingers_ext],
        "spread": round(float(spread), 3),
        "joints": joints,
        "thumb_position": {
            "opposition": round(float(thumb_opp), 3),
            "contact": thumb_contact,
            "mode": thumb_mode,
        },
        "palm_orientation": _palm_orientation(palm_facing, wrot),
        "location": {
            "zone": zone or default_loc["zone"],
            "target": [round(float(v), 3) for v in (target or default_loc["target"])],
            "elbow_hint": [round(float(v), 3) for v in (elbow_hint or default_loc["elbow_hint"])],
            "contact": bool(contact),
        },
    }


def _static_keyframes(dz_hold: float = 0.0) -> list:
    return [
        {"t": 0.0, "right_offset": [0.0, -0.015, -0.01], "left_offset": [0.0, 0.0, 0.0], "right_wrist_delta_deg": [0.0, 0.0, 0.0], "left_wrist_delta_deg": [0.0, 0.0, 0.0]},
        {"t": 0.5, "right_offset": [0.0, 0.0, dz_hold], "left_offset": [0.0, 0.0, 0.0], "right_wrist_delta_deg": [0.0, 0.0, 0.0], "left_wrist_delta_deg": [0.0, 0.0, 0.0]},
        {"t": 1.0, "right_offset": [0.0, 0.0, 0.0], "left_offset": [0.0, 0.0, 0.0], "right_wrist_delta_deg": [0.0, 0.0, 0.0], "left_wrist_delta_deg": [0.0, 0.0, 0.0]},
    ]


def _make_pose(
    *,
    right_hand: dict,
    left_hand: dict = None,
    two_handed: bool = False,
    hand_symmetry: str = "one_handed",
    motion_type: str = "static",
    duration_ms: int = 1250,
    loop: bool = False,
    keyframes: list = None,
    face_name: str = "neutral",
    smile: float = 0.45,
    brow_lift: float = 0.0,
    mouth_open: float = 0.0,
    head_tilt_deg: float = 0.0,
    head_yaw_deg: float = 0.0,
    head_nod_deg: float = 0.0,
    torso_lean_deg: float = 0.0,
) -> dict:
    if left_hand is None:
        left_hand = _build_hand_spec(
            "left",
            active=False,
            fingers_ext=[0.75, 0.75, 0.75, 0.75, 0.75],
            spread=0.2,
            thumb_opp=0.25,
            thumb_contact="none",
            thumb_mode="relaxed",
            palm_facing="neutral",
            wrist_rot_deg=[0.0, 0.0, 0.0],
        )
    return {
        "schema_version": 2,
        "two_handed": bool(two_handed),
        "hand_symmetry": hand_symmetry,
        "right_hand": right_hand,
        "left_hand": left_hand,
        "movement": {
            "type": motion_type,
            "duration_ms": int(duration_ms),
            "loop": bool(loop),
            "keyframes": keyframes or _static_keyframes(),
        },
        "facial_expression": {
            "name": face_name,
            "smile": round(float(smile), 2),
            "brow_lift": round(float(brow_lift), 2),
            "mouth_open": round(float(mouth_open), 2),
            "head_tilt_deg": round(float(head_tilt_deg), 2),
            "head_yaw_deg": round(float(head_yaw_deg), 2),
            "head_nod_deg": round(float(head_nod_deg), 2),
            "torso_lean_deg": round(float(torso_lean_deg), 2),
        },
    }


def _sign_entry(
    *,
    key: str,
    label: str,
    category: str,
    difficulty: str,
    instruction: str,
    fingers: list,
    camera_supported: bool,
    pose: dict,
    sign_language: str = "ASL",
    reference_source: str = "ASL Citation Standard / NIDCD Reference (awaiting human review)",
    camera_notes: str = "",
    motion: str = None,
    thumb_side: bool = False,
    curved: bool = False,
    ok_pinch: bool = False,
    o_pinch: bool = False,
    together: bool = False,
    spread: bool = False,
    aliases: list = None,
) -> dict:
    entry = {
        "key": key,
        "label": label,
        "category": category,
        "difficulty": difficulty,
        "sign_language": sign_language,
        "instruction": instruction,
        "fingers": list(fingers),
        "camera_supported": bool(camera_supported),
        "camera_notes": camera_notes or (
            "Static single-hand posture supported by MediaPipe joint-angle & palm-orientation classifier."
            if camera_supported
            else "Visual/3D guide only (relies on motion, occlusion, body contact, or two hands)."
        ),
        "pose": pose,
        # Unverified by default; only an authenticated human reviewer in Admin Sign Review can mark 'verified'
        "verification_status": "unverified",
        "reference_source": reference_source,
        "reviewed_by": None,
        "reviewed_at": None,
        "reviewer_notes": "",
    }
    if motion:
        entry["motion"] = motion
    if thumb_side:
        entry["thumb_side"] = True
    if curved:
        entry["curved"] = True
    if ok_pinch:
        entry["ok_pinch"] = True
    if o_pinch:
        entry["o_pinch"] = True
    if together:
        entry["together"] = True
    if spread:
        entry["spread"] = True
    if aliases:
        entry["aliases"] = list(aliases)
    return entry


_ALPHA_LOC = {"zone": "side_dominant", "target": [0.24, 1.36, 0.34], "elbow_hint": [0.34, 1.14, 0.06], "contact": False}
_NUM_LOC = {"zone": "neutral_space", "target": [0.21, 1.39, 0.35], "elbow_hint": [0.33, 1.15, 0.07], "contact": False}


def _alpha(
    key: str,
    instruction: str,
    fingers: list,
    right_hand: dict,
    *,
    difficulty: str = "Beginner",
    camera_supported: bool = True,
    camera_notes: str = "",
    motion_type: str = "static",
    keyframes: list = None,
    motion_field: str = None,
    thumb_side: bool = False,
    curved: bool = False,
    ok_pinch: bool = False,
    o_pinch: bool = False,
    together: bool = False,
    spread: bool = False,
) -> dict:
    return _sign_entry(
        key=key,
        label=key,
        category="alphabet",
        difficulty=difficulty,
        instruction=instruction,
        fingers=fingers,
        camera_supported=camera_supported,
        camera_notes=camera_notes,
        sign_language="ASL",
        reference_source="ASL Manual Alphabet Standard (Lifeprint / NIDCD Citation, awaiting human review)",
        pose=_make_pose(
            right_hand=right_hand,
            motion_type=motion_type,
            duration_ms=1150 if motion_type == "static" else 1450,
            keyframes=keyframes or _static_keyframes(),
            face_name="attentive",
            smile=0.45,
        ),
        motion=motion_field,
        thumb_side=thumb_side,
        curved=curved,
        ok_pinch=ok_pinch,
        o_pinch=o_pinch,
        together=together,
        spread=spread,
    )


def _num(
    key: str,
    instruction: str,
    fingers: list,
    right_hand: dict,
    *,
    o_pinch: bool = False,
    ok_pinch: bool = False,
    spread: bool = False,
) -> dict:
    return _sign_entry(
        key=key,
        label=key,
        category="number",
        difficulty="Beginner",
        instruction=instruction,
        fingers=fingers,
        camera_supported=True,
        camera_notes="Supported by MediaPipe 3D joint angles, thumb contact, and palm orientation.",
        sign_language="ASL",
        reference_source="ASL Cardinal Numbers 0-9 Citation (Lifeprint / ASLU, awaiting human review)",
        pose=_make_pose(
            right_hand=right_hand,
            motion_type="static",
            duration_ms=1150,
            keyframes=_static_keyframes(),
            face_name="counting",
            smile=0.4,
        ),
        o_pinch=o_pinch,
        ok_pinch=ok_pinch,
        spread=spread,
    )


ALPHABET_SIGNS = [
    _alpha(
        "A",
        "Make a closed fist with your thumb resting cleanly against the side of your index finger.",
        [0, 0, 0, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.85, 0.0, 0.0, 0.0, 0.0], spread=0.05, thumb_opp=0.10,
            thumb_contact="side_index", thumb_mode="along_side", palm_facing="forward", wrist_rot_deg=[3, -6, 0],
            joint_overrides={"thumb": {"mcp": 10, "pip": 8, "dip": 5, "abduction": 14}},
            **_ALPHA_LOC,
        ),
        thumb_side=True, camera_supported=True,
    ),
    _alpha(
        "B",
        "Hold all four fingers straight up together and fold your thumb across your palm.",
        [0, 1, 1, 1, 1],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.10, 1.0, 1.0, 1.0, 1.0], spread=0.04, thumb_opp=0.86,
            thumb_contact="across_palm", thumb_mode="across_palm", palm_facing="forward", wrist_rot_deg=[3, -5, 0],
            joint_overrides={"thumb": {"mcp": 62, "pip": 64, "dip": 42, "abduction": -18}},
            **_ALPHA_LOC,
        ),
        together=True, camera_supported=True,
    ),
    _alpha(
        "C",
        "Curve your fingers and thumb into a C-shape facing sideways.",
        [1, 1, 1, 1, 1],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.65, 0.56, 0.55, 0.52, 0.48], spread=0.14, thumb_opp=0.55,
            thumb_contact="none", thumb_mode="opposed_open", palm_facing="side_left", wrist_rot_deg=[6, -48, 0],
            curved=True, **_ALPHA_LOC,
        ),
        curved=True, camera_supported=True,
    ),
    _alpha(
        "D",
        "Point your index finger straight up while touching your thumb to the tips of the remaining three fingers.",
        [0, 1, 0, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.40, 1.0, 0.34, 0.32, 0.30], spread=0.10, thumb_opp=0.84,
            thumb_contact="middle_tip", thumb_mode="circle_lower_tips", palm_facing="forward", wrist_rot_deg=[4, -10, 0],
            joint_overrides={
                "middle": {"mcp": 62, "pip": 72, "dip": 48, "abduction": -1},
                "ring": {"mcp": 65, "pip": 75, "dip": 50, "abduction": 3},
                "pinky": {"mcp": 68, "pip": 78, "dip": 52, "abduction": 6},
            },
            **_ALPHA_LOC,
        ),
        camera_supported=True,
    ),
    _alpha(
        "E",
        "Curl all four fingertips down toward your palm with your thumb tucked underneath.",
        [0, 0, 0, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.16, 0.24, 0.24, 0.24, 0.22], spread=0.06, thumb_opp=0.88,
            thumb_contact="tucked", thumb_mode="tucked_under_tips", palm_facing="forward", wrist_rot_deg=[6, -5, 0],
            joint_overrides={
                "thumb": {"mcp": 68, "pip": 66, "dip": 46, "abduction": -20},
                "index": {"mcp": 58, "pip": 106, "dip": 84, "abduction": -2},
                "middle": {"mcp": 58, "pip": 106, "dip": 84, "abduction": 0},
                "ring": {"mcp": 60, "pip": 105, "dip": 82, "abduction": 2},
                "pinky": {"mcp": 62, "pip": 102, "dip": 80, "abduction": 4},
            },
            **_ALPHA_LOC,
        ),
        curved=True, camera_supported=True,
        camera_notes="Distinguished from A and S via mid-range MCP flexion + high PIP/DIP claw angles and lower thumb contact.",
    ),
    _alpha(
        "F",
        "Touch thumb and index fingertip to form a circle while extending middle, ring, and pinky fingers up.",
        [0, 0, 1, 1, 1],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.46, 0.46, 1.0, 1.0, 1.0], spread=0.40, thumb_opp=0.86,
            thumb_contact="index_tip", thumb_mode="pinch_index", palm_facing="forward", wrist_rot_deg=[4, -8, 0],
            ok_pinch=True, **_ALPHA_LOC,
        ),
        ok_pinch=True, spread=True, camera_supported=True,
    ),
    _alpha(
        "G",
        "Point index finger and thumb horizontally parallel to each other.",
        [1, 1, 0, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.78, 0.98, 0.0, 0.0, 0.0], spread=0.14, thumb_opp=0.22,
            thumb_contact="none", thumb_mode="parallel_index", palm_facing="inward", wrist_rot_deg=[0, -40, 80],
            joint_overrides={"thumb": {"mcp": 14, "pip": 10, "dip": 6, "abduction": 18}},
            **_ALPHA_LOC,
        ),
        difficulty="Intermediate", camera_supported=False,
        camera_notes="Horizontal side profile causes partial self-occlusion of lower fingers in single front camera.",
    ),
    _alpha(
        "H",
        "Extend index and middle fingers horizontally together; tuck ring and pinky fingers.",
        [0, 1, 1, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.32, 1.0, 1.0, 0.0, 0.0], spread=0.05, thumb_opp=0.62,
            thumb_contact="across_palm", thumb_mode="supporting_behind", palm_facing="inward", wrist_rot_deg=[0, -36, 82],
            **_ALPHA_LOC,
        ),
        difficulty="Intermediate", together=True, camera_supported=False,
        camera_notes="Sideways orientation frequently overlaps folded fingers in single front webcam.",
    ),
    _alpha(
        "I",
        "Make a fist and extend only your pinky finger straight upward.",
        [0, 0, 0, 0, 1],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.20, 0.0, 0.0, 0.0, 1.0], spread=0.08, thumb_opp=0.76,
            thumb_contact="across_palm", thumb_mode="over_index_middle", palm_facing="forward", wrist_rot_deg=[3, -6, 0],
            **_ALPHA_LOC,
        ),
        camera_supported=True,
    ),
    _alpha(
        "J",
        "Start with the 'I' handshape and trace a J curve downward and inward.",
        [0, 0, 0, 0, 1],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.20, 0.0, 0.0, 0.0, 1.0], spread=0.08, thumb_opp=0.76,
            thumb_contact="across_palm", thumb_mode="over_index_middle", palm_facing="forward", wrist_rot_deg=[3, -10, 0],
            **_ALPHA_LOC,
        ),
        difficulty="Intermediate", camera_supported=False, motion_type="curve_j", motion_field="curve_j",
        camera_notes="Requires tracing a curved J trajectory; not static.",
        keyframes=[
            {"t": 0.0, "right_offset": [0.02, 0.03, 0.0], "left_offset": [0.0, 0.0, 0.0], "right_wrist_delta_deg": [0.0, -5.0, 0.0], "left_wrist_delta_deg": [0.0, 0.0, 0.0]},
            {"t": 0.45, "right_offset": [0.01, -0.05, 0.02], "left_offset": [0.0, 0.0, 0.0], "right_wrist_delta_deg": [12.0, 12.0, 18.0], "left_wrist_delta_deg": [0.0, 0.0, 0.0]},
            {"t": 0.8, "right_offset": [-0.04, -0.04, 0.03], "left_offset": [0.0, 0.0, 0.0], "right_wrist_delta_deg": [16.0, 32.0, 28.0], "left_wrist_delta_deg": [0.0, 0.0, 0.0]},
            {"t": 1.0, "right_offset": [-0.05, 0.01, 0.02], "left_offset": [0.0, 0.0, 0.0], "right_wrist_delta_deg": [10.0, 35.0, 24.0], "left_wrist_delta_deg": [0.0, 0.0, 0.0]},
        ],
    ),
    _alpha(
        "K",
        "Extend index and middle fingers in a V and place your thumb between them.",
        [1, 1, 1, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.62, 1.0, 0.92, 0.0, 0.0], spread=0.38, thumb_opp=0.68,
            thumb_contact="between_index_middle", thumb_mode="wedged_at_middle_mcp", palm_facing="forward", wrist_rot_deg=[6, -8, 0],
            joint_overrides={
                "middle": {"mcp": 28, "pip": 8, "dip": 5, "abduction": 9},
                "thumb": {"mcp": 32, "pip": 18, "dip": 10, "abduction": 14},
            },
            **_ALPHA_LOC,
        ),
        difficulty="Intermediate", camera_supported=False,
        camera_notes="Thumb placement at middle MCP foreshortens heavily against V/2 in 2D front camera.",
    ),
    _alpha(
        "L",
        "Extend your thumb outward and index finger upward to form an L shape.",
        [1, 1, 0, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[1.0, 1.0, 0.0, 0.0, 0.0], spread=0.52, thumb_opp=0.05,
            thumb_contact="none", thumb_mode="extended_out", palm_facing="forward", wrist_rot_deg=[3, -6, 0],
            joint_overrides={"thumb": {"mcp": 4, "pip": 4, "dip": 2, "abduction": 44}},
            **_ALPHA_LOC,
        ),
        camera_supported=True,
    ),
    _alpha(
        "M",
        "Tuck your thumb under the first three fingers folded over the palm.",
        [0, 0, 0, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.22, 0.28, 0.28, 0.26, 0.0], spread=0.04, thumb_opp=0.92,
            thumb_contact="tucked_under_three", thumb_mode="tucked_under_ring", palm_facing="forward", wrist_rot_deg=[10, -6, 0],
            joint_overrides={
                "thumb": {"mcp": 74, "pip": 68, "dip": 48, "abduction": -24},
                "index": {"mcp": 78, "pip": 92, "dip": 64, "abduction": -1},
                "middle": {"mcp": 78, "pip": 92, "dip": 64, "abduction": 0},
                "ring": {"mcp": 78, "pip": 92, "dip": 64, "abduction": 1},
            },
            **_ALPHA_LOC,
        ),
        difficulty="Intermediate", camera_supported=False,
        camera_notes="Thumb is hidden behind three folded fingers, causing severe webcam occlusion.",
    ),
    _alpha(
        "N",
        "Tuck your thumb under your folded index and middle fingers.",
        [0, 0, 0, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.24, 0.28, 0.28, 0.0, 0.0], spread=0.04, thumb_opp=0.89,
            thumb_contact="tucked_under_index_middle", thumb_mode="tucked_under_middle", palm_facing="forward", wrist_rot_deg=[10, -4, 0],
            joint_overrides={
                "thumb": {"mcp": 68, "pip": 64, "dip": 44, "abduction": -20},
                "index": {"mcp": 78, "pip": 92, "dip": 64, "abduction": -1},
                "middle": {"mcp": 78, "pip": 92, "dip": 64, "abduction": 1},
            },
            **_ALPHA_LOC,
        ),
        difficulty="Intermediate", camera_supported=False,
        camera_notes="Thumb tucked behind index & middle fingers is occluded in monocular camera.",
    ),
    _alpha(
        "O",
        "Curve all fingers so fingertips touch your thumb tip to form an O.",
        [0, 0, 0, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.54, 0.50, 0.48, 0.46, 0.44], spread=0.06, thumb_opp=0.90,
            thumb_contact="all_tips", thumb_mode="oval_pinch", palm_facing="side_left", wrist_rot_deg=[7, -40, 0],
            o_pinch=True, **_ALPHA_LOC,
        ),
        o_pinch=True, camera_supported=True,
    ),
    _alpha(
        "P",
        "Form the 'K' shape and tilt your hand downward.",
        [1, 1, 1, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.60, 1.0, 0.65, 0.0, 0.0], spread=0.30, thumb_opp=0.66,
            thumb_contact="between_index_middle", thumb_mode="wedged_at_middle_mcp", palm_facing="down", wrist_rot_deg=[66, -12, 8],
            **_ALPHA_LOC,
        ),
        difficulty="Intermediate", camera_supported=False,
        camera_notes="Downward wrist pitch obscures folded fingers from webcam view.",
    ),
    _alpha(
        "Q",
        "Form the 'G' shape pointing downward.",
        [1, 1, 0, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.76, 0.96, 0.0, 0.0, 0.0], spread=0.22, thumb_opp=0.26,
            thumb_contact="none", thumb_mode="parallel_down", palm_facing="down", wrist_rot_deg=[74, -26, 14],
            **_ALPHA_LOC,
        ),
        difficulty="Intermediate", camera_supported=False,
        camera_notes="Downward pointing hand self-occludes in single front camera.",
    ),
    _alpha(
        "R",
        "Cross your middle finger over your index finger while tucking ring and pinky.",
        [0, 1, 1, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.20, 1.0, 0.95, 0.0, 0.0], spread=0.02, thumb_opp=0.76,
            thumb_contact="across_palm", thumb_mode="over_ring_pinky", palm_facing="forward", wrist_rot_deg=[4, -6, 0],
            joint_overrides={
                "index": {"mcp": 4, "pip": 8, "dip": 4, "abduction": 6},
                "middle": {"mcp": 14, "pip": 18, "dip": 10, "abduction": -14},
            },
            **_ALPHA_LOC,
        ),
        difficulty="Intermediate", camera_supported=False,
        camera_notes="Crossed index & middle overlap ambiguously in front-camera landmarks (vs U).",
    ),
    _alpha(
        "S",
        "Make a closed fist with your thumb wrapped across the front of your curled fingers.",
        [0, 0, 0, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.22, 0.0, 0.0, 0.0, 0.0], spread=0.04, thumb_opp=0.88,
            thumb_contact="across_palm", thumb_mode="across_front", palm_facing="forward", wrist_rot_deg=[4, -4, 0],
            joint_overrides={
                "thumb": {"mcp": 52, "pip": 48, "dip": 30, "abduction": -10},
                "index": {"mcp": 90, "pip": 105, "dip": 80, "abduction": -1},
            },
            **_ALPHA_LOC,
        ),
        camera_supported=True,
        camera_notes="Supported via thumb crossing in front of curled PIPs vs lateral A thumb.",
    ),
    _alpha(
        "T",
        "Make a fist with your thumb tucked between your index and middle fingers.",
        [0, 0, 0, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.44, 0.24, 0.0, 0.0, 0.0], spread=0.04, thumb_opp=0.78,
            thumb_contact="between_index_middle", thumb_mode="between_fingers", palm_facing="forward", wrist_rot_deg=[8, -6, 0],
            joint_overrides={
                "thumb": {"mcp": 42, "pip": 28, "dip": 18, "abduction": 4},
                "index": {"mcp": 74, "pip": 96, "dip": 70, "abduction": -2},
            },
            **_ALPHA_LOC,
        ),
        difficulty="Intermediate", camera_supported=False,
        camera_notes="Thumb wedged beneath folded index overlaps with A/S/N in 2D front camera.",
    ),
    _alpha(
        "U",
        "Extend index and middle fingers straight up pressed together.",
        [0, 1, 1, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.20, 1.0, 1.0, 0.0, 0.0], spread=0.03, thumb_opp=0.75,
            thumb_contact="across_palm", thumb_mode="over_ring_pinky", palm_facing="forward", wrist_rot_deg=[4, -6, 0],
            joint_overrides={"index": {"abduction": 0}, "middle": {"abduction": 0}},
            **_ALPHA_LOC,
        ),
        together=True, camera_supported=True,
    ),
    _alpha(
        "V",
        "Extend index and middle fingers apart in a V / peace shape.",
        [0, 1, 1, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.20, 1.0, 1.0, 0.0, 0.0], spread=0.68, thumb_opp=0.75,
            thumb_contact="across_palm", thumb_mode="over_ring_pinky", palm_facing="forward", wrist_rot_deg=[4, -6, 0],
            joint_overrides={"index": {"abduction": -16}, "middle": {"abduction": 16}},
            **_ALPHA_LOC,
        ),
        spread=True, camera_supported=True,
    ),
    _alpha(
        "W",
        "Extend index, middle, and ring fingers upward and spread them like a W.",
        [0, 1, 1, 1, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.20, 1.0, 1.0, 1.0, 0.0], spread=0.52, thumb_opp=0.80,
            thumb_contact="pinky_tip", thumb_mode="holding_pinky_down", palm_facing="forward", wrist_rot_deg=[4, -6, 0],
            joint_overrides={"pinky": {"mcp": 76, "pip": 88, "dip": 64, "abduction": 6}},
            **_ALPHA_LOC,
        ),
        spread=True, camera_supported=True,
    ),
    _alpha(
        "X",
        "Make a fist and bend your index finger into a hook.",
        [0, 1, 0, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.24, 0.56, 0.0, 0.0, 0.0], spread=0.05, thumb_opp=0.70,
            thumb_contact="across_palm", thumb_mode="across_middle", palm_facing="side_left", wrist_rot_deg=[4, -22, 0],
            joint_overrides={"index": {"mcp": 28, "pip": 92, "dip": 76, "abduction": -2}},
            **_ALPHA_LOC,
        ),
        difficulty="Intermediate", camera_supported=False,
        camera_notes="Hooked index foreshortens directly toward camera when facing front.",
    ),
    _alpha(
        "Y",
        "Extend your thumb and pinky finger outward while curling the middle three fingers.",
        [1, 0, 0, 0, 1],
        _build_hand_spec(
            "right", active=True, fingers_ext=[1.0, 0.0, 0.0, 0.0, 1.0], spread=0.40, thumb_opp=0.10,
            thumb_contact="none", thumb_mode="extended_out", palm_facing="forward", wrist_rot_deg=[4, -8, -8],
            joint_overrides={
                "thumb": {"mcp": 6, "pip": 5, "dip": 3, "abduction": 42},
                "pinky": {"mcp": 4, "pip": 5, "dip": 3, "abduction": 24},
            },
            **_ALPHA_LOC,
        ),
        camera_supported=True,
    ),
    _alpha(
        "Z",
        "Extend your index finger and trace a Z pattern in the air.",
        [0, 1, 0, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.22, 1.0, 0.0, 0.0, 0.0], spread=0.06, thumb_opp=0.72,
            thumb_contact="across_palm", thumb_mode="across_middle", palm_facing="forward", wrist_rot_deg=[5, -6, 0],
            **_ALPHA_LOC,
        ),
        difficulty="Intermediate", camera_supported=False, motion_type="zig_z", motion_field="zig_z",
        camera_notes="Requires tracing a Z air trajectory; not static.",
        keyframes=[
            {"t": 0.0, "right_offset": [-0.07, 0.05, 0.0], "left_offset": [0.0, 0.0, 0.0], "right_wrist_delta_deg": [0.0, -8.0, 0.0], "left_wrist_delta_deg": [0.0, 0.0, 0.0]},
            {"t": 0.35, "right_offset": [0.06, 0.05, 0.0], "left_offset": [0.0, 0.0, 0.0], "right_wrist_delta_deg": [0.0, 8.0, 0.0], "left_wrist_delta_deg": [0.0, 0.0, 0.0]},
            {"t": 0.68, "right_offset": [-0.07, -0.05, 0.02], "left_offset": [0.0, 0.0, 0.0], "right_wrist_delta_deg": [8.0, -8.0, 0.0], "left_wrist_delta_deg": [0.0, 0.0, 0.0]},
            {"t": 1.0, "right_offset": [0.07, -0.05, 0.02], "left_offset": [0.0, 0.0, 0.0], "right_wrist_delta_deg": [8.0, 8.0, 0.0], "left_wrist_delta_deg": [0.0, 0.0, 0.0]},
        ],
    ),
]

# Numbers 0-9: Canonical ASL citation form turns palm inward for 1-5 vs forward for 6-9
NUMBER_SIGNS = [
    _num(
        "0",
        "Bring all fingertips and thumb together in a rounded zero shape.",
        [0, 0, 0, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.56, 0.54, 0.52, 0.50, 0.48], spread=0.05, thumb_opp=0.88,
            thumb_contact="all_tips", thumb_mode="round_zero", palm_facing="side_left", wrist_rot_deg=[4, -22, 0],
            o_pinch=True,
            joint_overrides={"index": {"mcp": 38, "pip": 56, "dip": 42}, "middle": {"mcp": 39, "pip": 57, "dip": 43}},
            **_NUM_LOC,
        ),
        o_pinch=True,
    ),
    _num(
        "1",
        "Extend only your index finger upward (palm facing inward in counting form); keep thumb and other fingers curled.",
        [0, 1, 0, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.24, 1.0, 0.0, 0.0, 0.0], spread=0.08, thumb_opp=0.74,
            thumb_contact="across_palm", thumb_mode="across_middle", palm_facing="inward", wrist_rot_deg=[4, 170, 0],
            **_NUM_LOC,
        ),
    ),
    _num(
        "2",
        "Extend index and middle fingers in a V shape (palm facing inward in counting form).",
        [0, 1, 1, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.20, 1.0, 1.0, 0.0, 0.0], spread=0.60, thumb_opp=0.76,
            thumb_contact="across_palm", thumb_mode="over_ring_pinky", palm_facing="inward", wrist_rot_deg=[4, 170, 0],
            **_NUM_LOC,
        ),
        spread=True,
    ),
    _num(
        "3",
        "Extend your thumb, index, and middle fingers upward (palm facing inward).",
        [1, 1, 1, 0, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[1.0, 1.0, 1.0, 0.0, 0.0], spread=0.46, thumb_opp=0.14,
            thumb_contact="none", thumb_mode="extended_out", palm_facing="inward", wrist_rot_deg=[4, 166, 0],
            joint_overrides={"thumb": {"mcp": 8, "pip": 6, "dip": 4, "abduction": 38}},
            **_NUM_LOC,
        ),
        spread=True,
    ),
    _num(
        "4",
        "Extend all four fingers upward and tuck your thumb across your palm (palm facing inward).",
        [0, 1, 1, 1, 1],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.10, 1.0, 1.0, 1.0, 1.0], spread=0.38, thumb_opp=0.86,
            thumb_contact="across_palm", thumb_mode="across_palm", palm_facing="inward", wrist_rot_deg=[4, 168, 0],
            **_NUM_LOC,
        ),
        spread=True,
    ),
    _num(
        "5",
        "Open your palm wide with all five fingers extended (palm facing inward/neutral counting posture).",
        [1, 1, 1, 1, 1],
        _build_hand_spec(
            "right", active=True, fingers_ext=[1.0, 1.0, 1.0, 1.0, 1.0], spread=0.65, thumb_opp=0.10,
            thumb_contact="none", thumb_mode="extended_wide", palm_facing="inward", wrist_rot_deg=[4, 162, 0],
            **_NUM_LOC,
        ),
        spread=True,
    ),
    _num(
        "6",
        "Touch your thumb tip to your pinky tip while keeping the middle three fingers up (palm forward).",
        [0, 1, 1, 1, 0],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.36, 1.0, 1.0, 1.0, 0.36], spread=0.38, thumb_opp=0.92,
            thumb_contact="pinky_tip", thumb_mode="pinch_pinky", palm_facing="forward", wrist_rot_deg=[6, 12, 0],
            joint_overrides={
                "thumb": {"mcp": 52, "pip": 44, "dip": 28, "abduction": -16},
                "pinky": {"mcp": 58, "pip": 62, "dip": 44, "abduction": -6},
            },
            **_NUM_LOC,
        ),
    ),
    _num(
        "7",
        "Touch your thumb tip to your ring fingertip while keeping index, middle, and pinky up.",
        [0, 1, 1, 0, 1],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.36, 1.0, 1.0, 0.36, 1.0], spread=0.36, thumb_opp=0.90,
            thumb_contact="ring_tip", thumb_mode="pinch_ring", palm_facing="forward", wrist_rot_deg=[6, 10, 0],
            joint_overrides={
                "thumb": {"mcp": 48, "pip": 40, "dip": 24, "abduction": -12},
                "ring": {"mcp": 56, "pip": 60, "dip": 42, "abduction": -2},
            },
            **_NUM_LOC,
        ),
    ),
    _num(
        "8",
        "Touch your thumb tip to your middle fingertip while keeping index, ring, and pinky up.",
        [0, 1, 0, 1, 1],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.38, 1.0, 0.38, 1.0, 1.0], spread=0.36, thumb_opp=0.88,
            thumb_contact="middle_tip", thumb_mode="pinch_middle", palm_facing="forward", wrist_rot_deg=[6, 8, 0],
            joint_overrides={
                "thumb": {"mcp": 44, "pip": 38, "dip": 22, "abduction": -8},
                "middle": {"mcp": 55, "pip": 60, "dip": 42, "abduction": 0},
            },
            **_NUM_LOC,
        ),
    ),
    _num(
        "9",
        "Touch thumb and index fingertips together while extending middle, ring, and pinky.",
        [0, 0, 1, 1, 1],
        _build_hand_spec(
            "right", active=True, fingers_ext=[0.46, 0.46, 1.0, 1.0, 1.0], spread=0.32, thumb_opp=0.86,
            thumb_contact="index_tip", thumb_mode="pinch_index", palm_facing="outward", wrist_rot_deg=[8, 18, 0],
            ok_pinch=True, **_NUM_LOC,
        ),
        ok_pinch=True,
    ),
]


COMMON_WORD_SIGNS = [
    _sign_entry(
        key="HELLO", label="Hello", category="word", difficulty="Beginner", sign_language="ASL",
        instruction="Open palm raised near the forehead or temple and wave gently outward.",
        fingers=[1, 1, 1, 1, 1], motion="wave", camera_supported=False,
        camera_notes="Requires temple/forehead height and outward wave motion; static webcam would confuse it with '5' or open palm.",
        reference_source="ASL Core Greetings Citation (Lifeprint / NIDCD, awaiting human review)",
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[1.0, 1.0, 1.0, 1.0, 1.0], spread=0.22, thumb_opp=0.14,
                thumb_contact="none", thumb_mode="along_flat_palm", palm_facing="forward", wrist_rot_deg=[6, -12, -14],
                zone="temple", target=[0.24, 1.57, 0.28], elbow_hint=[0.40, 1.24, 0.06], contact=True,
            ),
            motion_type="wave", duration_ms=1450,
            keyframes=[
                {"t": 0.0, "right_offset": [-0.05, 0.01, -0.04], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 6], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.5, "right_offset": [0.07, 0.03, 0.05], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [4, -10, -14], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [0.02, 0.0, 0.01], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="warm_smile", smile=0.85, brow_lift=0.35, head_tilt_deg=3.5,
        ),
    ),
    _sign_entry(
        key="THANK YOU", label="Thank You", category="word", difficulty="Beginner", sign_language="ASL",
        instruction="Flat hand starts near chin and moves smoothly forward toward the listener.",
        fingers=[1, 1, 1, 1, 1], motion="chin_out", camera_supported=False,
        camera_notes="Requires chin contact followed by forward motion away from the face (no face landmarks tracked).",
        reference_source="ASL Core Politeness Citation (Lifeprint / ASLU, awaiting human review)",
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[1.0, 1.0, 1.0, 1.0, 1.0], spread=0.10, thumb_opp=0.18,
                thumb_contact="side_index", thumb_mode="flat_hand", palm_facing="body", wrist_rot_deg=[-26, 12, 6],
                zone="chin", target=[0.04, 1.44, 0.30], elbow_hint=[0.30, 1.18, 0.10], contact=True,
            ),
            motion_type="chin_out", duration_ms=1500,
            keyframes=[
                {"t": 0.0, "right_offset": [-0.01, 0.02, -0.03], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [8, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.65, "right_offset": [0.02, -0.07, 0.12], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [-22, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [0.02, -0.08, 0.14], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [-26, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="grateful", smile=0.80, head_nod_deg=4.5,
        ),
    ),
    _sign_entry(
        key="YES", label="Yes", category="word", difficulty="Beginner", sign_language="ASL",
        instruction="Closed S-fist nodding smoothly up and down like a head nod.",
        fingers=[0, 0, 0, 0, 0], motion="nod", camera_supported=False,
        camera_notes="Dynamic nodding motion distinguishes 'Yes' from static letter 'S'.",
        reference_source="ASL Core Responses Citation (Lifeprint / ASLU, awaiting human review)",
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[0.20, 0.0, 0.0, 0.0, 0.0], spread=0.05, thumb_opp=0.84,
                thumb_contact="across_palm", thumb_mode="across_front", palm_facing="forward", wrist_rot_deg=[14, 0, 0],
                zone="neutral_space", target=[0.22, 1.32, 0.32], elbow_hint=[0.32, 1.12, 0.06],
            ),
            motion_type="nod", duration_ms=1350,
            keyframes=[
                {"t": 0.0, "right_offset": [0, 0.03, 0], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [-14, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.35, "right_offset": [0, -0.04, 0.03], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [26, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.7, "right_offset": [0, 0.03, 0], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [-10, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [0, -0.03, 0.02], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [20, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="affirming_nod", smile=0.60, head_nod_deg=7.0,
        ),
    ),
    _sign_entry(
        key="NO", label="No", category="word", difficulty="Beginner", sign_language="ASL",
        instruction="Index and middle fingers tap down onto the thumb tip.",
        fingers=[1, 1, 1, 0, 0], motion="tap", camera_supported=False,
        camera_notes="Relies on crisp opening-closing tap motion + head shake.",
        reference_source="ASL Core Responses Citation (Lifeprint / ASLU, awaiting human review)",
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[0.70, 0.80, 0.80, 0.0, 0.0], spread=0.14, thumb_opp=0.84,
                thumb_contact="middle_tip", thumb_mode="duckbill_snap", palm_facing="side_left", wrist_rot_deg=[8, -20, 6],
                zone="neutral_space", target=[0.22, 1.36, 0.32], elbow_hint=[0.32, 1.14, 0.08],
            ),
            motion_type="shake_no", duration_ms=1350,
            keyframes=[
                {"t": 0.0, "right_offset": [0, 0.01, 0], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [-8, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.45, "right_offset": [-0.01, -0.02, 0.03], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [12, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [0, -0.01, 0.02], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [6, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="negation", smile=-0.10, brow_lift=-0.20, head_yaw_deg=8.5,
        ),
    ),
    _sign_entry(
        key="PLEASE", label="Please", category="word", difficulty="Beginner", sign_language="ASL",
        instruction="Place an open flat palm against your chest and move it in a gentle circle.",
        fingers=[1, 1, 1, 1, 1], motion="chest_circle", camera_supported=False,
        camera_notes="Requires chest location and circular rubbing motion (no torso detector in single-hand mode).",
        reference_source="ASL Core Politeness Citation (Lifeprint / ASLU, awaiting human review)",
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[0.88, 1.0, 1.0, 1.0, 1.0], spread=0.10, thumb_opp=0.18,
                thumb_contact="side_index", thumb_mode="flat_chest_palm", palm_facing="body", wrist_rot_deg=[-18, 48, 6],
                zone="chest", target=[0.04, 1.20, 0.24], elbow_hint=[0.30, 1.08, 0.05], contact=True,
            ),
            motion_type="chest_circle", duration_ms=1550,
            keyframes=[
                {"t": 0.0, "right_offset": [-0.03, 0.04, 0.0], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.35, "right_offset": [0.05, 0.0, 0.01], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.7, "right_offset": [-0.03, -0.04, 0.0], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [-0.03, 0.03, 0.0], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="polite_request", smile=0.65, brow_lift=0.20,
        ),
    ),
    _sign_entry(
        key="HELP", label="Help", category="word", difficulty="Beginner", sign_language="ASL",
        instruction="Thumbs-up fist resting on an open supporting palm, lifting gently upward.",
        fingers=[1, 0, 0, 0, 0], motion="lift", camera_supported=False,
        camera_notes="Two-handed sign requiring both the dominant fist and supporting flat palm.",
        reference_source="ASL Core Assistance Citation (Lifeprint / ASLU, awaiting human review)",
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[1.0, 0.0, 0.0, 0.0, 0.0], spread=0.05, thumb_opp=0.08,
                thumb_contact="side_index", thumb_mode="thumbs_up", palm_facing="side_left", wrist_rot_deg=[6, 18, 0],
                zone="neutral_space", target=[0.04, 1.20, 0.30], elbow_hint=[0.30, 1.04, 0.08], contact=True,
            ),
            left_hand=_build_hand_spec(
                "left", active=True, fingers_ext=[0.95, 1.0, 1.0, 1.0, 1.0], spread=0.14, thumb_opp=0.20,
                thumb_contact="none", thumb_mode="flat_base", palm_facing="up", wrist_rot_deg=[-64, 12, 0],
                zone="neutral_space", target=[-0.02, 1.12, 0.30], elbow_hint=[-0.28, 1.02, 0.08], contact=True,
            ),
            two_handed=True, hand_symmetry="asymmetric_base", motion_type="lift", duration_ms=1500,
            keyframes=[
                {"t": 0.0, "right_offset": [0, -0.02, 0], "left_offset": [0, -0.02, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.65, "right_offset": [0, 0.09, 0.02], "left_offset": [0, 0.09, 0.02], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [0, 0.07, 0.02], "left_offset": [0, 0.07, 0.02], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="earnest", smile=0.20, brow_lift=0.35, torso_lean_deg=3.0,
        ),
    ),
    _sign_entry(
        key="LOVE", label="I Love You", category="word", difficulty="Beginner", sign_language="ASL",
        instruction="Extend thumb, index finger, and pinky finger while folding middle and ring fingers.",
        fingers=[1, 1, 0, 0, 1], motion="hold", camera_supported=True,
        camera_notes="Canonical single-hand static ILY handshape is uniquely distinguished on webcam.",
        reference_source="ASL ILY Handshape Citation (ASLU / Gallaudet Reference, awaiting human review)",
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[1.0, 1.0, 0.0, 0.0, 1.0], spread=0.45, thumb_opp=0.08,
                thumb_contact="none", thumb_mode="extended_out", palm_facing="forward", wrist_rot_deg=[3, 8, -6],
                zone="neutral_space", target=[0.26, 1.38, 0.32], elbow_hint=[0.34, 1.14, 0.06],
            ),
            motion_type="pulse", duration_ms=1450,
            keyframes=[
                {"t": 0.0, "right_offset": [0, 0, 0], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.5, "right_offset": [0, 0.015, 0.035], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, -4], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [0, 0, 0], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="warm_affection", smile=0.95, brow_lift=0.25, head_tilt_deg=-4.5,
        ),
    ),
    _sign_entry(
        key="SORRY", label="Sorry", category="word", difficulty="Beginner", sign_language="ASL",
        instruction="Make a closed A/S-fist and rub it in a small circle over your chest.",
        fingers=[0, 0, 0, 0, 0], motion="chest_circle", camera_supported=False,
        camera_notes="Requires chest location and circular motion (single-hand static view cannot separate from 'A'/'S').",
        reference_source="ASL Core Apology Citation (Lifeprint / ASLU, awaiting human review)",
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[0.24, 0.0, 0.0, 0.0, 0.0], spread=0.05, thumb_opp=0.72,
                thumb_contact="side_index", thumb_mode="fist_on_chest", palm_facing="body", wrist_rot_deg=[-12, 42, 0],
                zone="chest", target=[0.04, 1.20, 0.24], elbow_hint=[0.30, 1.08, 0.05], contact=True,
            ),
            motion_type="chest_circle", duration_ms=1550,
            keyframes=[
                {"t": 0.0, "right_offset": [0.03, 0.04, 0], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.4, "right_offset": [-0.04, 0.0, 0.01], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.8, "right_offset": [0.03, -0.04, 0], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [0.02, 0.02, 0], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="apologetic", smile=-0.15, brow_lift=0.30, head_tilt_deg=5.0,
        ),
    ),
    _sign_entry(
        key="WATER", label="Water", category="word", difficulty="Beginner", sign_language="ASL",
        instruction="Form a 'W' with three fingers and tap your index finger gently near your chin.",
        fingers=[0, 1, 1, 1, 0], motion="chin_tap", camera_supported=False,
        camera_notes="Uses chin tap location to differentiate from alphabet 'W' (no face mesh in camera mode).",
        reference_source="ASL Daily Needs Citation (Lifeprint / NIDCD, awaiting human review)",
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[0.20, 1.0, 1.0, 1.0, 0.0], spread=0.45, thumb_opp=0.72,
                thumb_contact="pinky_tip", thumb_mode="holding_pinky_down", palm_facing="side_left", wrist_rot_deg=[0, 20, 0],
                zone="chin", target=[0.10, 1.48, 0.28], elbow_hint=[0.32, 1.18, 0.08], contact=True,
            ),
            motion_type="chin_tap", duration_ms=1400,
            keyframes=[
                {"t": 0.0, "right_offset": [0.02, 0.0, 0.03], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.35, "right_offset": [-0.02, 0.0, -0.02], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.7, "right_offset": [0.02, 0.0, 0.03], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [-0.02, 0.0, -0.02], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="neutral_pleasant", smile=0.40,
        ),
    ),
    _sign_entry(
        key="FOOD", label="Food", category="word", difficulty="Beginner", sign_language="ASL",
        instruction="Bring clustered fingertips (flattened-O) toward your mouth twice.",
        fingers=[0, 0, 0, 0, 0], o_pinch=True, motion="mouth_tap", camera_supported=False,
        camera_notes="Requires mouth target & double tap (without face landmarks collides with 'O'/'0').",
        reference_source="ASL Daily Needs Citation (Lifeprint / NIDCD, awaiting human review)",
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[0.52, 0.50, 0.50, 0.48, 0.46], spread=0.05, thumb_opp=0.90,
                thumb_contact="all_tips", thumb_mode="flattened_o", palm_facing="body", wrist_rot_deg=[-20, 24, 0],
                o_pinch=True, zone="mouth", target=[0.06, 1.46, 0.28], elbow_hint=[0.30, 1.18, 0.08], contact=True,
                joint_overrides={"index": {"mcp": 52, "pip": 46, "dip": 30}, "middle": {"mcp": 52, "pip": 46, "dip": 30}},
            ),
            motion_type="mouth_tap", duration_ms=1450,
            keyframes=[
                {"t": 0.0, "right_offset": [0, 0, 0.04], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [-10, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.35, "right_offset": [0, 0.01, -0.03], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [6, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.7, "right_offset": [0, 0, 0.04], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [-10, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [0, 0.01, -0.03], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [6, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="eating_cue", smile=0.50, mouth_open=0.20,
        ),
    ),
    _sign_entry(
        key="GOOD", label="Good", category="word", difficulty="Beginner", sign_language="ASL",
        instruction="Bring flat hand from chin smoothly downward onto your waiting open left palm (two-handed ASL citation form).",
        fingers=[1, 1, 1, 1, 1], motion="chin_out", camera_supported=False,
        camera_notes="Uses chin contact + downward arc onto open supporting palm (two hands + face contact).",
        reference_source="ASL Core Modifiers Citation (Lifeprint / ASLU, awaiting human review)",
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[0.95, 1.0, 1.0, 1.0, 1.0], spread=0.10, thumb_opp=0.16,
                thumb_contact="side_index", thumb_mode="flat_hand", palm_facing="body", wrist_rot_deg=[-22, 14, 4],
                zone="chin", target=[0.06, 1.42, 0.30], elbow_hint=[0.30, 1.16, 0.08], contact=True,
            ),
            left_hand=_build_hand_spec(
                "left", active=True, fingers_ext=[0.95, 1.0, 1.0, 1.0, 1.0], spread=0.15, thumb_opp=0.18,
                thumb_contact="none", thumb_mode="flat_base", palm_facing="up", wrist_rot_deg=[-60, 10, 0],
                zone="neutral_space", target=[-0.04, 1.15, 0.32], elbow_hint=[-0.28, 1.02, 0.08], contact=True,
            ),
            two_handed=True, hand_symmetry="asymmetric_base", motion_type="chin_out", duration_ms=1550,
            keyframes=[
                {"t": 0.0, "right_offset": [-0.01, 0.02, -0.02], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.7, "right_offset": [-0.08, -0.22, 0.06], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [-38, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [-0.08, -0.23, 0.06], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [-42, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="pleased", smile=0.90, head_nod_deg=5.5,
        ),
    ),
    _sign_entry(
        key="STOP", label="Stop", category="word", difficulty="Beginner", sign_language="ASL",
        instruction="Bring the pinky edge of your flat dominant palm sharply down onto your open supporting palm.",
        fingers=[1, 1, 1, 1, 1], motion="tap", camera_supported=False,
        camera_notes="Two-handed ASL chopping sign; requires detecting both hands meeting in mid-space.",
        reference_source="ASL Core Actions Citation (Lifeprint / ASLU, awaiting human review)",
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[0.95, 1.0, 1.0, 1.0, 1.0], spread=0.08, thumb_opp=0.14,
                thumb_contact="side_index", thumb_mode="knife_edge", palm_facing="side_left", wrist_rot_deg=[0, -28, 0],
                zone="neutral_space", target=[0.12, 1.24, 0.34], elbow_hint=[0.32, 1.10, 0.08], contact=True,
            ),
            left_hand=_build_hand_spec(
                "left", active=True, fingers_ext=[0.95, 1.0, 1.0, 1.0, 1.0], spread=0.12, thumb_opp=0.18,
                thumb_contact="none", thumb_mode="flat_base", palm_facing="up", wrist_rot_deg=[-64, 0, 0],
                zone="neutral_space", target=[-0.08, 1.14, 0.32], elbow_hint=[-0.28, 1.04, 0.08], contact=True,
            ),
            two_handed=True, hand_symmetry="asymmetric_base", motion_type="tap", duration_ms=1350,
            keyframes=[
                {"t": 0.0, "right_offset": [0.02, 0.06, 0], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [-10, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.5, "right_offset": [-0.14, -0.08, -0.01], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [12, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [-0.14, -0.07, -0.01], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [10, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="firm", smile=-0.10, brow_lift=-0.25,
        ),
    ),
    _sign_entry(
        key="HOSPITAL", label="Hospital", category="word", difficulty="Intermediate", sign_language="ASL",
        instruction="Extend index and middle fingers ('H') and trace a small cross on your opposite upper arm.",
        fingers=[0, 1, 1, 0, 0], motion="cross", camera_supported=False,
        camera_notes="Body-anchored cross motion against opposite upper arm.",
        reference_source="ASL Medical Vocabulary Citation (Lifeprint / ASLU, awaiting human review)",
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[0.22, 1.0, 1.0, 0.0, 0.0], spread=0.06, thumb_opp=0.72,
                thumb_contact="across_palm", thumb_mode="supporting_behind", palm_facing="side_left", wrist_rot_deg=[12, 46, -16],
                zone="upper_arm", target=[-0.16, 1.32, 0.16], elbow_hint=[0.18, 1.16, 0.22], contact=True,
            ),
            left_hand=_build_hand_spec(
                "left", active=True, fingers_ext=[0.7, 0.7, 0.7, 0.7, 0.7], spread=0.15, thumb_opp=0.25,
                thumb_contact="none", thumb_mode="relaxed", palm_facing="neutral", wrist_rot_deg=[0, 0, 0],
                zone="upper_arm", target=[-0.24, 1.14, 0.10], elbow_hint=[-0.30, 1.12, 0.0],
            ),
            two_handed=False, hand_symmetry="one_handed", motion_type="cross", duration_ms=1650,
            keyframes=[
                {"t": 0.0, "right_offset": [0, 0.04, 0], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.35, "right_offset": [0, -0.05, 0], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.65, "right_offset": [-0.04, 0.0, 0.03], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [0.05, 0.0, -0.02], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="concerned", smile=0.15, brow_lift=0.20,
        ),
    ),
    _sign_entry(
        key="EMERGENCY", label="Emergency", category="word", difficulty="Beginner", sign_language="ASL",
        instruction="Shake an 'E'/open alert hand rapidly side to side to signal urgency.",
        fingers=[1, 1, 1, 1, 1], motion="urgent_wave", camera_supported=False,
        camera_notes="Rapid shaking urgency motion; cannot rely on static single-hand capture.",
        reference_source="ASL Emergency Vocabulary Citation (Lifeprint / ASLU, awaiting human review)",
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[0.85, 0.90, 0.90, 0.90, 0.88], spread=0.55, thumb_opp=0.20,
                thumb_contact="none", thumb_mode="alert_open", palm_facing="forward", wrist_rot_deg=[8, -8, -12],
                zone="shoulder", target=[0.30, 1.56, 0.32], elbow_hint=[0.40, 1.24, 0.08],
            ),
            left_hand=_build_hand_spec(
                "left", active=True, fingers_ext=[0.85, 0.90, 0.90, 0.90, 0.88], spread=0.55, thumb_opp=0.20,
                thumb_contact="none", thumb_mode="alert_open", palm_facing="forward", wrist_rot_deg=[8, 8, 12],
                zone="shoulder", target=[-0.28, 1.48, 0.28], elbow_hint=[-0.38, 1.22, 0.06],
            ),
            two_handed=True, hand_symmetry="symmetric", motion_type="urgent_wave", duration_ms=1450,
            keyframes=[
                {"t": 0.0, "right_offset": [-0.04, 0, 0], "left_offset": [0.04, 0, 0], "right_wrist_delta_deg": [0, 0, -18], "left_wrist_delta_deg": [0, 0, 18]},
                {"t": 0.33, "right_offset": [0.05, 0.02, 0], "left_offset": [-0.05, 0.02, 0], "right_wrist_delta_deg": [0, 0, 18], "left_wrist_delta_deg": [0, 0, -18]},
                {"t": 0.66, "right_offset": [-0.04, 0, 0], "left_offset": [0.04, 0, 0], "right_wrist_delta_deg": [0, 0, -18], "left_wrist_delta_deg": [0, 0, 18]},
                {"t": 1.0, "right_offset": [0.03, 0.01, 0], "left_offset": [-0.03, 0.01, 0], "right_wrist_delta_deg": [0, 0, 8], "left_wrist_delta_deg": [0, 0, -8]},
            ],
            face_name="urgent", smile=-0.20, brow_lift=0.55, mouth_open=0.30, torso_lean_deg=4.5,
        ),
    ),
    _sign_entry(
        key="EDUCATION", label="School / Learn", category="word", difficulty="Intermediate", sign_language="ASL",
        instruction="Bring fingers from open left base palm upward toward your forehead to represent learning.",
        fingers=[1, 1, 1, 1, 1], motion="forehead_in", camera_supported=False,
        camera_notes="Two-handed motion toward forehead (no forehead/torso landmarks in single-hand camera mode).",
        reference_source="ASL Academic Vocabulary Citation (Lifeprint / ASLU, awaiting human review)",
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[0.65, 0.60, 0.60, 0.58, 0.56], spread=0.14, thumb_opp=0.72,
                thumb_contact="all_tips", thumb_mode="flat_o_pickup", palm_facing="side_left", wrist_rot_deg=[-14, 22, 0],
                zone="forehead", target=[0.14, 1.54, 0.28], elbow_hint=[0.34, 1.20, 0.08], contact=True,
            ),
            left_hand=_build_hand_spec(
                "left", active=True, fingers_ext=[0.95, 1.0, 1.0, 1.0, 1.0], spread=0.15, thumb_opp=0.18,
                thumb_contact="none", thumb_mode="flat_base", palm_facing="up", wrist_rot_deg=[-62, 10, 0],
                zone="neutral_space", target=[-0.04, 1.18, 0.30], elbow_hint=[-0.28, 1.02, 0.08], contact=True,
            ),
            two_handed=True, hand_symmetry="asymmetric_base", motion_type="forehead_in", duration_ms=1600,
            keyframes=[
                {"t": 0.0, "right_offset": [-0.14, -0.32, 0.02], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [-15, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.6, "right_offset": [-0.04, -0.06, -0.01], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [-0.02, 0.02, -0.04], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [12, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="curious", smile=0.70, brow_lift=0.25,
        ),
    ),
]

# Additive multi-word ASL phrase signs (kept separate from COMMON_WORD_SIGNS to preserve baseline word counts)
PHRASE_SIGNS = [
    _sign_entry(
        key="EXCUSE ME", label="Excuse Me", category="word", difficulty="Beginner", sign_language="ASL",
        instruction="Brush the fingertips of your dominant hand lightly outward across your upturned supporting palm.",
        fingers=[1, 1, 1, 1, 1], motion="tap", camera_supported=False,
        camera_notes="Two-handed brushing phrase; study 3D Avatar view.",
        reference_source="ASL Everyday Politeness Phrase (Lifeprint / ASLU, awaiting human review)",
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[0.85, 0.96, 0.96, 0.95, 0.92], spread=0.10, thumb_opp=0.20,
                thumb_contact="side_index", thumb_mode="curved_brush", palm_facing="down", wrist_rot_deg=[-22, 18, 0],
                zone="neutral_space", target=[0.05, 1.18, 0.34], elbow_hint=[0.30, 1.06, 0.08], contact=True,
            ),
            left_hand=_build_hand_spec(
                "left", active=True, fingers_ext=[0.95, 1.0, 1.0, 1.0, 1.0], spread=0.14, thumb_opp=0.18,
                thumb_contact="none", thumb_mode="flat_base", palm_facing="up", wrist_rot_deg=[-64, 8, 0],
                zone="neutral_space", target=[-0.04, 1.13, 0.33], elbow_hint=[-0.28, 1.02, 0.08], contact=True,
            ),
            two_handed=True, hand_symmetry="asymmetric_base", motion_type="tap", duration_ms=1550,
            keyframes=[
                {"t": 0.0, "right_offset": [-0.04, 0.02, -0.02], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.5, "right_offset": [0.02, 0.01, 0.06], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [-10, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [0.04, 0.03, 0.08], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [-12, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="polite_attention", smile=0.55, brow_lift=0.25,
        ),
    ),
    _sign_entry(
        key="GOOD MORNING", label="Good Morning", category="word", difficulty="Beginner", sign_language="ASL",
        instruction="Sign GOOD from chin onto palm, then raise your right forearm cleanly from the crook of your left arm like the rising sun.",
        fingers=[1, 1, 1, 1, 1], motion="lift", camera_supported=False,
        camera_notes="Two-part compound ASL greeting phrase; study multi-angle 3D demonstration.",
        reference_source="ASL Everyday Greeting Phrase (Lifeprint / ASLU, awaiting human review)",
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[0.95, 1.0, 1.0, 1.0, 1.0], spread=0.14, thumb_opp=0.14,
                thumb_contact="side_index", thumb_mode="flat_hand", palm_facing="body", wrist_rot_deg=[-16, 12, 0],
                zone="neutral_space", target=[0.10, 1.28, 0.34], elbow_hint=[0.32, 1.12, 0.08],
            ),
            left_hand=_build_hand_spec(
                "left", active=True, fingers_ext=[0.95, 1.0, 1.0, 1.0, 1.0], spread=0.10, thumb_opp=0.20,
                thumb_contact="none", thumb_mode="arm_rest", palm_facing="down", wrist_rot_deg=[-48, 25, 0],
                zone="neutral_space", target=[0.04, 1.12, 0.28], elbow_hint=[-0.26, 1.04, 0.08], contact=True,
            ),
            two_handed=True, hand_symmetry="asymmetric_base", motion_type="lift", duration_ms=1700,
            keyframes=[
                {"t": 0.0, "right_offset": [-0.04, 0.14, -0.02], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [14, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.45, "right_offset": [-0.02, -0.10, 0.04], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [-10, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [0.02, 0.08, 0.02], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [6, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="bright_greeting", smile=0.92, brow_lift=0.30, head_nod_deg=4.0,
        ),
    ),
    _sign_entry(
        key="HOW ARE YOU", label="How Are You", category="word", difficulty="Beginner", sign_language="ASL",
        instruction="Roll curved knuckles forward together (`HOW`), then point index forward (`YOU`) with raised question eyebrows.",
        fingers=[0, 1, 0, 0, 0], motion="chin_out", camera_supported=False,
        camera_notes="Two-part question phrase with non-manual WH/YN eyebrow cue; study 3D Avatar view.",
        reference_source="ASL Question Phrase Citation (Lifeprint / ASLU, awaiting human review)",
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[0.40, 0.85, 0.40, 0.35, 0.35], spread=0.10, thumb_opp=0.55,
                thumb_contact="none", thumb_mode="curved_to_point", palm_facing="up", wrist_rot_deg=[-32, 10, 0],
                zone="neutral_space", target=[0.12, 1.24, 0.34], elbow_hint=[0.32, 1.08, 0.08],
            ),
            left_hand=_build_hand_spec(
                "left", active=True, fingers_ext=[0.40, 0.45, 0.40, 0.35, 0.35], spread=0.10, thumb_opp=0.55,
                thumb_contact="none", thumb_mode="curved_knuckles", palm_facing="up", wrist_rot_deg=[-32, -10, 0],
                zone="neutral_space", target=[-0.10, 1.24, 0.34], elbow_hint=[-0.32, 1.08, 0.08], contact=True,
            ),
            two_handed=True, hand_symmetry="symmetric", motion_type="chin_out", duration_ms=1700,
            keyframes=[
                {"t": 0.0, "right_offset": [-0.04, 0.0, -0.02], "left_offset": [0.04, 0.0, -0.02], "right_wrist_delta_deg": [28, 0, 0], "left_wrist_delta_deg": [28, 0, 0]},
                {"t": 0.5, "right_offset": [0.0, 0.0, 0.04], "left_offset": [-0.02, 0.0, 0.02], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [0.04, 0.04, 0.10], "left_offset": [-0.04, -0.08, -0.06], "right_wrist_delta_deg": [-12, 0, 0], "left_wrist_delta_deg": [18, 0, 0]},
            ],
            face_name="question_brows", smile=0.50, brow_lift=0.45, head_tilt_deg=4.0,
        ),
    ),
]

# Authentic Indian Sign Language (ISL) catalog entries (strictly kept separate from ASL sentences)
ISL_SIGNS = [
    _sign_entry(
        key="ISL_NAMASTE", label="Namaste (ISL)", category="word", difficulty="Beginner", sign_language="ISL",
        instruction="Bring both flat palms together vertically in front of your upper chest (Anjali mudra) with a gentle respectful bow.",
        fingers=[1, 1, 1, 1, 1], motion="hold", camera_supported=False,
        camera_notes="Two-handed ISL symmetrical chest greeting; study 3D view rather than static 1-hand webcam.",
        reference_source="ISLRTC Indian Sign Language Dictionary — Greeting 'Namaste' (awaiting human review)",
        aliases=["HELLO", "NAMASTE", "NAMASKAR", "नमस्ते", "नमस्कार"],
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[0.95, 1.0, 1.0, 1.0, 1.0], spread=0.05, thumb_opp=0.14,
                thumb_contact="side_index", thumb_mode="anjali_flat", palm_facing="side_left", wrist_rot_deg=[-12, -52, 0],
                zone="chest", target=[0.025, 1.28, 0.28], elbow_hint=[0.28, 1.08, 0.08], contact=True,
            ),
            left_hand=_build_hand_spec(
                "left", active=True, fingers_ext=[0.95, 1.0, 1.0, 1.0, 1.0], spread=0.05, thumb_opp=0.14,
                thumb_contact="side_index", thumb_mode="anjali_flat", palm_facing="side_right", wrist_rot_deg=[-12, 52, 0],
                zone="chest", target=[-0.025, 1.28, 0.28], elbow_hint=[-0.28, 1.08, 0.08], contact=True,
            ),
            two_handed=True, hand_symmetry="symmetric", motion_type="nod", duration_ms=1500,
            keyframes=[
                {"t": 0.0, "right_offset": [0.02, -0.02, 0], "left_offset": [-0.02, -0.02, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.5, "right_offset": [0.0, 0.02, 0.01], "left_offset": [0.0, 0.02, 0.01], "right_wrist_delta_deg": [4, 0, 0], "left_wrist_delta_deg": [4, 0, 0]},
                {"t": 1.0, "right_offset": [0.0, 0.0, 0.0], "left_offset": [0.0, 0.0, 0.0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="respectful_greeting", smile=0.80, head_nod_deg=8.0,
        ),
    ),
    _sign_entry(
        key="ISL_THANK_YOU", label="Thank You / Shukriya (ISL)", category="word", difficulty="Beginner", sign_language="ISL",
        instruction="Touch right open flat palm near the forehead/brow and move forward/downward slightly in a polite acknowledgment.",
        fingers=[1, 1, 1, 1, 1], motion="chin_out", camera_supported=False,
        camera_notes="Forehead-to-forward ISL greeting motion (regional variants exist); awaiting human review.",
        reference_source="ISLRTC Indian Sign Language Dictionary — 'Thank You' (awaiting human review)",
        aliases=["THANK YOU", "THANKS", "धन्यवाद", "शुक्रिया", "आभार"],
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[0.95, 1.0, 1.0, 1.0, 1.0], spread=0.06, thumb_opp=0.14,
                thumb_contact="side_index", thumb_mode="flat_salute", palm_facing="side_left", wrist_rot_deg=[-16, 26, -12],
                zone="forehead", target=[0.10, 1.53, 0.27], elbow_hint=[0.32, 1.20, 0.08], contact=True,
            ),
            motion_type="forehead_in", duration_ms=1550,
            keyframes=[
                {"t": 0.0, "right_offset": [-0.02, 0.02, -0.02], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [6, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.65, "right_offset": [0.04, -0.10, 0.12], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [-18, 0, 8], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [0.04, -0.11, 0.14], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [-22, 0, 8], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="grateful_bow", smile=0.78, head_nod_deg=6.0,
        ),
    ),
    _sign_entry(
        key="ISL_GOOD", label="Good / Accha (ISL)", category="word", difficulty="Beginner", sign_language="ISL",
        instruction="Hold an upright thumbs-up fist in front of your upper chest while nodding gently (standard ISL 'Good').",
        fingers=[1, 0, 0, 0, 0], motion="nod", camera_supported=False,
        camera_notes="Uses chest height and affirming nod; marked unverified awaiting human review.",
        reference_source="ISLRTC Indian Sign Language Dictionary — 'Good' (awaiting human review)",
        aliases=["GOOD", "अच्छा", "चांगले", "छान"],
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[1.0, 0.0, 0.0, 0.0, 0.0], spread=0.05, thumb_opp=0.08,
                thumb_contact="side_index", thumb_mode="thumbs_up", palm_facing="side_left", wrist_rot_deg=[4, 24, 0],
                zone="chest", target=[0.18, 1.30, 0.32], elbow_hint=[0.32, 1.12, 0.07],
            ),
            motion_type="nod", duration_ms=1350,
            keyframes=[
                {"t": 0.0, "right_offset": [0, -0.02, 0], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.5, "right_offset": [0, 0.04, 0.03], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [-8, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [0, 0.0, 0], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="happy_affirm", smile=0.88, head_nod_deg=6.5,
        ),
    ),
    _sign_entry(
        key="ISL_WATER", label="Water / Paani (ISL)", category="word", difficulty="Beginner", sign_language="ISL",
        instruction="Curve thumb and hand in a cup-like shape and tilt gently toward the mouth (ISL drinking gesture for Water).",
        fingers=[1, 0, 0, 0, 0], motion="mouth_tap", camera_supported=False,
        camera_notes="Requires mouth-tilt trajectory; regional ISL variants exist.",
        reference_source="ISLRTC Indian Sign Language Dictionary — 'Water' (awaiting human review)",
        aliases=["WATER", "पानी", "पाणी", "जल"],
        pose=_make_pose(
            right_hand=_build_hand_spec(
                "right", active=True, fingers_ext=[0.85, 0.45, 0.42, 0.40, 0.38], spread=0.10, thumb_opp=0.28,
                thumb_contact="none", thumb_mode="cup_sip", palm_facing="side_left", wrist_rot_deg=[-14, 32, -16],
                curved=True, zone="mouth", target=[0.08, 1.46, 0.30], elbow_hint=[0.30, 1.18, 0.08], contact=False,
            ),
            motion_type="mouth_tap", duration_ms=1450,
            keyframes=[
                {"t": 0.0, "right_offset": [0.02, -0.03, 0.04], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 0.5, "right_offset": [-0.02, 0.02, -0.02], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [-14, 0, 18], "left_wrist_delta_deg": [0, 0, 0]},
                {"t": 1.0, "right_offset": [0.01, -0.02, 0.03], "left_offset": [0, 0, 0], "right_wrist_delta_deg": [0, 0, 0], "left_wrist_delta_deg": [0, 0, 0]},
            ],
            face_name="sip", smile=0.35, mouth_open=0.15,
        ),
    ),
]


PICTOGRAM_ITEMS = [
    {"id": "yes", "category": "Yes / No", "label": "Yes", "phrase": "Yes, I agree.", "icon": "bi-check-circle-fill", "color": "#10b981"},
    {"id": "no", "category": "Yes / No", "label": "No", "phrase": "No, thank you.", "icon": "bi-x-circle-fill", "color": "#ef4444"},
    {"id": "help", "category": "Help", "label": "Help Me", "phrase": "Excuse me, I need help please.", "icon": "bi-life-preserver", "color": "#38bdf8"},
    {"id": "thank_you", "category": "Thank You", "label": "Thank You", "phrase": "Thank you very much for your patience.", "icon": "bi-heart-fill", "color": "#a855f7"},
    {"id": "emergency", "category": "Emergency", "label": "Emergency", "phrase": "This is an emergency! Please call for immediate assistance.", "icon": "bi-exclamation-triangle-fill", "color": "#f43f5e"},
    {"id": "food_water", "category": "Food and Water", "label": "Food & Water", "phrase": "I would like some food and water, please.", "icon": "bi-cup-straw", "color": "#0ea5e9"},
    {"id": "hospital", "category": "Hospital", "label": "Hospital / Doctor", "phrase": "I need medical attention or directions to the nearest hospital.", "icon": "bi-hospital-fill", "color": "#ec4899"},
    {"id": "education", "category": "Education", "label": "Education / School", "phrase": "Please repeat or write down the lesson notes.", "icon": "bi-mortarboard-fill", "color": "#8b5cf6"},
    {"id": "daily_needs", "category": "Daily Needs", "label": "Daily Needs", "phrase": "Could you tell me where the restroom or exit is?", "icon": "bi-house-heart-fill", "color": "#22d3ee"},
    {"id": "repeat", "category": "Daily Needs", "label": "Speak Slower", "phrase": "Please speak a little slower so I can understand clearly.", "icon": "bi-chat-dots-fill", "color": "#6366f1"},
    {"id": "water", "category": "Food and Water", "label": "Water", "phrase": "Could I have a glass of water, please?", "icon": "bi-droplet-fill", "color": "#38bdf8"},
    {"id": "write", "category": "Daily Needs", "label": "Write It Down", "phrase": "Could you please write that down for me?", "icon": "bi-pencil-square", "color": "#14b8a6"},
]

BEGINNER_LESSONS = [
    {
        "id": "lesson-1",
        "title": "First Greetings & Politeness",
        "level": "Level 1 · Beginner",
        "description": "Master essential everyday greetings and polite expressions to start any conversation.",
        "signs": ["HELLO", "THANK YOU", "PLEASE", "YES", "NO"],
    },
    {
        "id": "lesson-2",
        "title": "Numbers 0 to 5",
        "level": "Level 1 · Beginner",
        "description": "Learn foundational handshapes for counting and sharing quantities clearly.",
        "signs": ["0", "1", "2", "3", "4", "5"],
    },
    {
        "id": "lesson-3",
        "title": "Core Alphabets (A, B, C, D, F, I, L, O, V, Y)",
        "level": "Level 2 · Fingerspelling",
        "description": "Practice high-contrast static ASL letters recognized directly by the AI camera.",
        "signs": ["A", "B", "C", "D", "F", "I", "L", "O", "V", "Y"],
    },
    {
        "id": "lesson-4",
        "title": "Urgent & Daily Needs",
        "level": "Level 2 · Practical",
        "description": "Communicate needs quickly in public spaces, cafes, or emergencies.",
        "signs": ["HELP", "WATER", "FOOD", "GOOD", "STOP", "LOVE"],
    },
]


def validate_sign_pose(sign: dict) -> list:
    """Validate structural completeness and physiological joint bounds of a sign's extended pose. Returns error strings."""
    errors = []
    if sign.get("sign_language") not in SIGN_LANGUAGES:
        errors.append(f"{sign.get('key')}: invalid sign_language {sign.get('sign_language')!r}")
    if sign.get("verification_status") not in VERIFICATION_STATUSES:
        errors.append(f"{sign.get('key')}: invalid verification_status")
    if not isinstance(sign.get("reference_source"), str) or not sign["reference_source"].strip():
        errors.append(f"{sign.get('key')}: missing reference_source")

    pose = sign.get("pose")
    if not isinstance(pose, dict):
        errors.append(f"{sign.get('key')}: missing pose dictionary")
        return errors

    for side in ("right_hand", "left_hand"):
        hand = pose.get(side)
        if not isinstance(hand, dict):
            errors.append(f"{sign.get('key')}: missing {side}")
            continue
        joints = hand.get("joints")
        if not isinstance(joints, dict):
            errors.append(f"{sign.get('key')}: missing {side}.joints")
            continue
        for fname in FINGER_NAMES:
            fj = joints.get(fname)
            if not isinstance(fj, dict):
                errors.append(f"{sign.get('key')}: missing {side}.joints.{fname}")
                continue
            for jname, (lo, hi) in JOINT_ANGLE_LIMITS.items():
                val = fj.get(jname)
                if not isinstance(val, (int, float)) or not (lo <= float(val) <= hi):
                    errors.append(f"{sign.get('key')}: {side}.{fname}.{jname}={val} out of range [{lo}, {hi}]")
        if not isinstance(hand.get("thumb_position"), dict):
            errors.append(f"{sign.get('key')}: missing {side}.thumb_position")
        if not isinstance(hand.get("palm_orientation"), dict):
            errors.append(f"{sign.get('key')}: missing {side}.palm_orientation")
        if not isinstance(hand.get("location"), dict):
            errors.append(f"{sign.get('key')}: missing {side}.location")

    mv = pose.get("movement")
    if not isinstance(mv, dict) or not isinstance(mv.get("keyframes"), list) or len(mv["keyframes"]) < 1:
        errors.append(f"{sign.get('key')}: missing movement.keyframes")
    if not isinstance(pose.get("facial_expression"), dict):
        errors.append(f"{sign.get('key')}: missing facial_expression")
    return errors


def get_pose_signature(sign: dict) -> str:
    """Return a canonical serialized pose fingerprint to detect unintended duplicate poses across signs."""
    pose = sign.get("pose") or {}
    payload = {
        "sign_language": sign.get("sign_language"),
        "two_handed": pose.get("two_handed"),
        "right_hand": pose.get("right_hand"),
        "left_hand": pose.get("left_hand"),
        "movement": pose.get("movement"),
        "facial_expression": pose.get("facial_expression"),
    }
    return json.dumps(payload, sort_keys=True)


def get_all_sign_entries() -> list:
    return list(ALPHABET_SIGNS) + list(NUMBER_SIGNS) + list(COMMON_WORD_SIGNS) + list(PHRASE_SIGNS) + list(ISL_SIGNS)


def get_sign_by_key(sign_key: str):
    clean = str(sign_key or "").strip().upper()
    for s in get_all_sign_entries():
        if s["key"].upper() == clean:
            return s
    return None


def _apply_reviews(items: list, reviews_map: dict = None) -> list:
    if not reviews_map:
        return deepcopy(items)
    out = []
    for item in items:
        copy_item = deepcopy(item)
        rev = reviews_map.get(copy_item["key"].upper())
        if rev:
            copy_item["verification_status"] = rev.get("verification_status", copy_item["verification_status"])
            if rev.get("reference_source"):
                copy_item["reference_source"] = rev["reference_source"]
            copy_item["reviewed_by"] = rev.get("reviewer_name") or None
            copy_item["reviewed_at"] = rev.get("reviewed_at") or None
            copy_item["reviewer_notes"] = rev.get("notes") or ""
        out.append(copy_item)
    return out


def get_all_signs_payload(reviews_map: dict = None) -> dict:
    return {
        "alphabets": _apply_reviews(ALPHABET_SIGNS, reviews_map),
        "numbers": _apply_reviews(NUMBER_SIGNS, reviews_map),
        "words": _apply_reviews(COMMON_WORD_SIGNS, reviews_map),
        "phrases": _apply_reviews(PHRASE_SIGNS, reviews_map),
        "isl_signs": _apply_reviews(ISL_SIGNS, reviews_map),
        "sign_languages": list(SIGN_LANGUAGES),
        "pictograms": PICTOGRAM_ITEMS,
        "lessons": BEGINNER_LESSONS,
    }
