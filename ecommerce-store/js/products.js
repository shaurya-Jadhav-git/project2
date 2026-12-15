/**
 * NOVA GOODS Product Catalog & Dynamic Color-Reactive SVG Illustrations
 */
window.NV_PRODUCTS = [
  {
    id: "aura-anc",
    name: "Aura ANC Studio Headphones",
    category: "Audio & Tech",
    price: 149.0,
    oldPrice: 189.0,
    rating: 4.9,
    reviews: 428,
    badge: "Bestseller",
    badgeType: "default",
    featuredOrder: 1,
    description: "Active noise-canceling wireless over-ear headphones with 40-hour battery life, multipoint Bluetooth 5.3, and spatial audio.",
    colors: [
      { name: "Midnight Navy", hex: "#1e293b" },
      { name: "Indigo Pulse", hex: "#4f46e5" },
      { name: "Glacier Silver", hex: "#94a3b8" }
    ],
    artType: "headphones"
  },
  {
    id: "pulse-watch",
    name: "Pulse Pro Smartwatch",
    category: "Wearables",
    price: 199.0,
    oldPrice: 239.0,
    rating: 4.8,
    reviews: 312,
    badge: "Save 17%",
    badgeType: "sale",
    featuredOrder: 2,
    description: "AMOLED sapphire glass display, continuous heart rate & sleep coaching, dual-band GPS, and 7-day battery endurance.",
    colors: [
      { name: "Graphite", hex: "#334155" },
      { name: "Ocean Blue", hex: "#0284c7" },
      { name: "Rose Gold", hex: "#e11d48" }
    ],
    artType: "watch"
  },
  {
    id: "lumina-kbd",
    name: "Lumina Tactile Keyboard",
    category: "Home & Desk",
    price: 129.0,
    oldPrice: null,
    rating: 4.9,
    reviews: 195,
    badge: "New",
    badgeType: "new",
    featuredOrder: 3,
    description: "Low-profile aluminum wireless mechanical keyboard with hot-swappable tactile switches and warm ambient backlighting.",
    colors: [
      { name: "Slate Matte", hex: "#1e293b" },
      { name: "Cobalt", hex: "#4338ca" },
      { name: "Sandstone", hex: "#64748b" }
    ],
    artType: "keyboard"
  },
  {
    id: "aeropods-earbuds",
    name: "AeroPods Spatial Earbuds",
    category: "Audio & Tech",
    price: 89.0,
    oldPrice: 115.0,
    rating: 4.7,
    reviews: 274,
    badge: "Save 22%",
    badgeType: "sale",
    featuredOrder: 4,
    description: "Featherweight true wireless earbuds with adaptive transparency mode, IPX5 sweat resistance, and pocket wireless charging case.",
    colors: [
      { name: "Pearl", hex: "#475569" },
      { name: "Electric Violet", hex: "#7c3aed" },
      { name: "Sky", hex: "#0ea5e9" }
    ],
    artType: "earbuds"
  },
  {
    id: "nomad-pack",
    name: "Nomad Commuter Backpack",
    category: "Accessories",
    price: 95.0,
    oldPrice: null,
    rating: 4.8,
    reviews: 164,
    badge: "Eco",
    badgeType: "new",
    featuredOrder: 5,
    description: "Weatherproof 22L recycled nylon pack with suspended 16-inch laptop vault, hidden passport pocket, and luggage pass-through.",
    colors: [
      { name: "Charcoal", hex: "#1e293b" },
      { name: "Forest Teal", hex: "#0f766e" },
      { name: "Deep Indigo", hex: "#3730a3" }
    ],
    artType: "backpack"
  },
  {
    id: "halo-lamp",
    name: "Halo MagSafe Desk Lamp",
    category: "Home & Desk",
    price: 68.0,
    oldPrice: 85.0,
    rating: 4.6,
    reviews: 118,
    badge: "Popular",
    badgeType: "default",
    featuredOrder: 6,
    description: "Stepless color-temperature LED architectural lamp featuring an integrated 15W magnetic wireless charging base.",
    colors: [
      { name: "Obsidian", hex: "#0f172a" },
      { name: "Titanium", hex: "#64748b" }
    ],
    artType: "lamp"
  },
  {
    id: "strive-band",
    name: "Strive OLED Fitness Band",
    category: "Wearables",
    price: 59.0,
    oldPrice: null,
    rating: 4.5,
    reviews: 209,
    badge: "Value",
    badgeType: "default",
    featuredOrder: 7,
    description: "Ultra-slim 14-day fitness tracker with SpO2 monitoring, automatic workout detection, and 5ATM swim waterproofing.",
    colors: [
      { name: "Midnight", hex: "#1e293b" },
      { name: "Emerald", hex: "#059669" },
      { name: "Crimson", hex: "#e11d48" }
    ],
    artType: "band"
  },
  {
    id: "echo-speaker",
    name: "Echo Mini Wireless Speaker",
    category: "Audio & Tech",
    price: 74.0,
    oldPrice: 92.0,
    rating: 4.7,
    reviews: 183,
    badge: "Save 20%",
    badgeType: "sale",
    featuredOrder: 8,
    description: "360-degree room-filling acoustic driver wrapped in woven acoustic fabric with USB-C fast charging and stereo pairing.",
    colors: [
      { name: "Ink Blue", hex: "#1d4ed8" },
      { name: "Ash", hex: "#475569" },
      { name: "Amber", hex: "#d97706" }
    ],
    artType: "speaker"
  },
  {
    id: "hydro-bottle",
    name: "HydroVault Insulated Bottle",
    category: "Accessories",
    price: 34.0,
    oldPrice: null,
    rating: 4.9,
    reviews: 340,
    badge: "Bestseller",
    badgeType: "default",
    featuredOrder: 9,
    description: "Triple-wall vacuum-insulated 750ml stainless bottle keeping drinks icy for 30 hours or hot for 14 hours.",
    colors: [
      { name: "Cobalt", hex: "#2563eb" },
      { name: "Matte Black", hex: "#1e293b" },
      { name: "Mint", hex: "#10b981" }
    ],
    artType: "bottle"
  },
  {
    id: "volt-pad",
    name: "Volt 3-in-1 Fast Charging Pad",
    category: "Home & Desk",
    price: 54.0,
    oldPrice: 69.0,
    rating: 4.7,
    reviews: 147,
    badge: "New",
    badgeType: "new",
    featuredOrder: 10,
    description: "Foldable Qi2 wireless charging station powering your phone, smartwatch, and earbuds simultaneously with a single USB-C cable.",
    colors: [
      { name: "Slate", hex: "#334155" },
      { name: "Indigo", hex: "#4f46e5" }
    ],
    artType: "charger"
  }
];

window.renderProductSvg = function (artType, accentHex = "#4f46e5") {
  const c = accentHex;
  switch (artType) {
    case "headphones":
      return `
        <svg viewBox="0 0 220 180" aria-hidden="true">
          <path d="M46 105 C46 42, 174 42, 174 105" fill="none" stroke="${c}" stroke-width="14" stroke-linecap="round"/>
          <path d="M56 96 C56 54, 164 54, 164 96" fill="none" stroke="#94a3b8" stroke-width="4" stroke-linecap="round" opacity="0.5"/>
          <rect x="30" y="92" width="32" height="58" rx="14" fill="${c}"/>
          <rect x="52" y="98" width="12" height="46" rx="6" fill="#0f172a"/>
          <rect x="158" y="92" width="32" height="58" rx="14" fill="${c}"/>
          <rect x="156" y="98" width="12" height="46" rx="6" fill="#0f172a"/>
        </svg>`;
    case "watch":
      return `
        <svg viewBox="0 0 220 180" aria-hidden="true">
          <rect x="86" y="16" width="48" height="36" rx="8" fill="${c}" opacity="0.85"/>
          <rect x="86" y="128" width="48" height="36" rx="8" fill="${c}" opacity="0.85"/>
          <rect x="66" y="44" width="88" height="92" rx="22" fill="#0f172a" stroke="${c}" stroke-width="5"/>
          <circle cx="110" cy="90" r="28" fill="none" stroke="#38bdf8" stroke-width="4" stroke-dasharray="130 40"/>
          <text x="110" y="95" text-anchor="middle" fill="#ffffff" font-size="16" font-weight="700">10:09</text>
        </svg>`;
    case "keyboard":
      return `
        <svg viewBox="0 0 220 180" aria-hidden="true">
          <rect x="20" y="54" width="180" height="74" rx="14" fill="${c}" stroke="#0f172a" stroke-width="3"/>
          <g fill="#f8fafc" opacity="0.9">
            <rect x="34" y="68" width="18" height="12" rx="3"/><rect x="58" y="68" width="18" height="12" rx="3"/><rect x="82" y="68" width="18" height="12" rx="3"/><rect x="106" y="68" width="18" height="12" rx="3"/><rect x="130" y="68" width="18" height="12" rx="3"/><rect x="154" y="68" width="32" height="12" rx="3"/>
            <rect x="34" y="86" width="24" height="12" rx="3"/><rect x="64" y="86" width="18" height="12" rx="3"/><rect x="88" y="86" width="18" height="12" rx="3"/><rect x="112" y="86" width="18" height="12" rx="3"/><rect x="136" y="86" width="18" height="12" rx="3"/><rect x="160" y="86" width="26" height="12" rx="3"/>
            <rect x="34" y="104" width="26" height="12" rx="3"/><rect x="66" y="104" width="80" height="12" rx="3"/><rect x="152" y="104" width="34" height="12" rx="3"/>
          </g>
        </svg>`;
    case "earbuds":
      return `
        <svg viewBox="0 0 220 180" aria-hidden="true">
          <rect x="62" y="38" width="96" height="104" rx="28" fill="${c}"/>
          <path d="M62 78 H158" stroke="#0f172a" stroke-width="3" opacity="0.4"/>
          <circle cx="92" cy="60" r="10" fill="#ffffff" opacity="0.9"/>
          <circle cx="128" cy="60" r="10" fill="#ffffff" opacity="0.9"/>
          <circle cx="110" cy="108" r="4" fill="#38bdf8"/>
        </svg>`;
    case "backpack":
      return `
        <svg viewBox="0 0 220 180" aria-hidden="true">
          <path d="M90 36 C90 22, 130 22, 130 36" fill="none" stroke="#0f172a" stroke-width="8" stroke-linecap="round"/>
          <rect x="58" y="36" width="104" height="118" rx="24" fill="${c}"/>
          <rect x="72" y="86" width="76" height="52" rx="14" fill="#0f172a" opacity="0.28"/>
          <line x1="74" y1="74" x2="146" y2="74" stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity="0.7"/>
        </svg>`;
    case "lamp":
      return `
        <svg viewBox="0 0 220 180" aria-hidden="true">
          <ellipse cx="110" cy="144" rx="44" ry="12" fill="${c}"/>
          <path d="M110 140 L110 72 L148 52" fill="none" stroke="${c}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
          <ellipse cx="152" cy="54" rx="24" ry="10" transform="rotate(-18 152 54)" fill="#0f172a"/>
          <polygon points="134,64 170,56 184,126 122,126" fill="#fef08a" opacity="0.35"/>
        </svg>`;
    case "band":
      return `
        <svg viewBox="0 0 220 180" aria-hidden="true">
          <rect x="92" y="20" width="36" height="140" rx="18" fill="${c}"/>
          <rect x="86" y="48" width="48" height="84" rx="16" fill="#0f172a"/>
          <path d="M96 96 L104 84 L112 102 L122 82" fill="none" stroke="#10b981" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>`;
    case "speaker":
      return `
        <svg viewBox="0 0 220 180" aria-hidden="true">
          <rect x="72" y="30" width="76" height="120" rx="22" fill="${c}"/>
          <circle cx="110" cy="70" r="18" fill="#0f172a" opacity="0.45"/>
          <circle cx="110" cy="116" r="22" fill="#0f172a" opacity="0.45"/>
          <circle cx="110" cy="40" r="3" fill="#38bdf8"/>
        </svg>`;
    case "bottle":
      return `
        <svg viewBox="0 0 220 180" aria-hidden="true">
          <rect x="92" y="24" width="36" height="18" rx="5" fill="#0f172a"/>
          <path d="M84 48 C84 42, 136 42, 136 48 L140 144 C140 152, 80 152, 80 144 Z" fill="${c}"/>
          <rect x="86" y="88" width="48" height="24" rx="4" fill="#ffffff" opacity="0.22"/>
        </svg>`;
    default:
      return `
        <svg viewBox="0 0 220 180" aria-hidden="true">
          <rect x="40" y="68" width="140" height="58" rx="18" fill="${c}"/>
          <circle cx="80" cy="97" r="18" fill="#ffffff" opacity="0.24" stroke="#38bdf8" stroke-width="2.5"/>
          <circle cx="140" cy="97" r="15" fill="#ffffff" opacity="0.24" stroke="#a855f7" stroke-width="2.5"/>
        </svg>`;
  }
};
