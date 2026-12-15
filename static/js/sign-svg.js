/**
 * Dynamic Handshape SVG Diagram Generator for Silent Voice Learning Cards.
 * Renders clear stylized hand illustrations reflecting finger extensions, pinches, and motion arrows.
 */
(function () {
  let svgGradientInstance = 0;

  window.renderSignSvg = function (sign) {
    svgGradientInstance += 1;
    const gradientId = `palmGrad${svgGradientInstance}`;
    const fingers = sign.fingers || [1, 1, 1, 1, 1];
    const [thumb, index, middle, ring, pinky] = fingers;
    const isCurved = Boolean(sign.curved);
    const isOPinch = Boolean(sign.o_pinch);
    const isOkPinch = Boolean(sign.ok_pinch);
    const motion = sign.motion || "";

    const fingerSvg = (x, yBase, height, extended, curveAmt = 0) => {
      const h = extended ? height : 18;
      const topY = yBase - h;
      const fill = extended ? "#38bdf8" : "#334155";
      const stroke = extended ? "#bae6fd" : "#64748b";
      if (isCurved && extended) {
        return `<path d="M ${x - 6} ${yBase} Q ${x - 10} ${yBase - h * 0.6} ${x + curveAmt} ${topY + 6}"
          fill="none" stroke="${fill}" stroke-width="11" stroke-linecap="round"/>`;
      }
      return `<rect x="${x - 5.5}" y="${topY}" width="11" height="${h + 6}" rx="5.5" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>`;
    };

    let motionCue = "";
    if (motion === "wave" || motion === "urgent_wave") {
      motionCue = `<path d="M 18 28 Q 28 18 38 28" fill="none" stroke="#c084fc" stroke-width="2.5" stroke-linecap="round"/>
                   <path d="M 82 28 Q 92 18 102 28" fill="none" stroke="#c084fc" stroke-width="2.5" stroke-linecap="round"/>`;
    } else if (motion === "chest_circle") {
      motionCue = `<circle cx="60" cy="70" r="24" fill="none" stroke="#c084fc" stroke-width="2.2" stroke-dasharray="5 4"/>`;
    } else if (motion === "lift" || motion === "chin_out") {
      motionCue = `<path d="M 96 76 L 96 42 M 90 48 L 96 40 L 102 48" fill="none" stroke="#c084fc" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    } else if (motion === "nod") {
      motionCue = `<path d="M 96 42 L 96 74 M 90 68 L 96 76 L 102 68" fill="none" stroke="#c084fc" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    }

    let pinchRing = "";
    if (isOPinch || isOkPinch) {
      pinchRing = `<circle cx="45" cy="54" r="10" fill="none" stroke="#a855f7" stroke-width="3"/>`;
    }

    const thumbPath = thumb
      ? `<path d="M 38 78 L 20 58" stroke="#7dd3fc" stroke-width="11" stroke-linecap="round"/>`
      : `<path d="M 38 76 L 52 72" stroke="#475569" stroke-width="10" stroke-linecap="round"/>`;

    return `
      <svg viewBox="0 0 120 110" width="108" height="98" aria-hidden="true">
        <defs>
          <linearGradient id="${gradientId}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#1e3a8a"/>
            <stop offset="100%" stop-color="#5b21b6"/>
          </linearGradient>
        </defs>
        ${motionCue}
        ${fingerSvg(43, 62, 38, index, 8)}
        ${fingerSvg(56, 58, 43, middle, 6)}
        ${fingerSvg(69, 60, 40, ring, 4)}
        ${fingerSvg(82, 65, 32, pinky, 2)}
        <rect x="37" y="58" width="51" height="36" rx="14" fill="url(#${gradientId})" stroke="#7dd3fc" stroke-width="1.5"/>
        ${thumbPath}
        ${pinchRing}
        <text x="60" y="81" text-anchor="middle" fill="#ffffff" font-size="13" font-weight="800" font-family="system-ui, sans-serif">${window.SVEscapeHtml ? window.SVEscapeHtml(sign.label.slice(0, 5)) : sign.label.slice(0, 5)}</text>
      </svg>
    `;
  };
})();
