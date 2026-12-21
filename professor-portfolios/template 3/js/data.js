/**
 * ==========================================================================
 * TEMPLATE 3 — MULTI-PAGE ACADEMIC ATELIER DATA
 * ==========================================================================
 * Shared across all 6 pages (index, about, research, publications, teaching, contact).
 * Edit ONLY this file to update professor info, network graph, papers, or toggles.
 * All data below is fictional placeholder content.
 */

(function () {
  function bioPlate(bg, fg, accent, drawFn) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 520" role="img">
      <rect width="800" height="520" fill="${bg}"/>
      <rect x="20" y="20" width="760" height="480" fill="none" stroke="${fg}" stroke-opacity="0.18" stroke-width="1.5"/>
      ${drawFn(fg, accent)}
    </svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  window.ATELIER_DATA = {
    features: {
      darkModeToggle: true,
      accentPicker: true,
      printCvModal: true,
      networkGraph: true,
      publicationsChart: true,
      officeHoursWidget: true,
      testimonialsCarousel: true,
      faqAccordion: true,
      galleryLightbox: true,
      keyboardShortcuts: true,
      scrollAnimations: true
    },

    profile: {
      initials: "MD",
      name: "Dr. Meera Deshpande",
      role: "Professor of Sustainable Materials & Bio-Architecture",
      department: "Department of Civil & Materials Engineering",
      institution: "University Name",
      labName: "Living Materials & Earth Structures Atelier",
      tagline:
        "Advancing low-carbon geopolymers, mycelium-hemp structural composites, and passive hygrothermal building envelopes.",
      rotatingSpecialties: [
        "Alkali-Activated Earth Concretes",
        "Mycelium Structural Bio-Panels",
        "Engineered Bamboo Joinery",
        "Circular Construction Forensics"
      ],
      email: "meera.deshpande@example.com",
      phone: "+91 00000 00000",
      office: "Atelier Wing 204, Engineering Quadrangle, University Name",
      officeHoursNote: "Wednesdays & Fridays, 14:30 – 16:30 IST",
      bioParagraphs: [
        "As Director of the Living Materials & Earth Structures Atelier at University Name, my group investigates how agricultural residues, calcined clays, and living fungal binders can substitute carbon-intensive Portland cement and synthetic foams in mid-rise civic buildings.",
        "Over eighteen years of academic research and field testing, we have partnered with municipal housing agencies, vernacular artisans, and structural testing laboratories to codify open durability standards for regenerative construction materials."
      ],
      stats: [
        { label: "Published Studies", value: 68, suffix: "" },
        { label: "Citations", value: 2490, suffix: "+" },
        { label: "Scholars Advised", value: 34, suffix: "" },
        { label: "Years Teaching", value: 18, suffix: "" }
      ]
    },

    timeline: [
      {
        period: "2020 – Present",
        kind: "Experience",
        title: "Professor & Head, Living Materials Atelier",
        place: "University Name",
        summary: "Leading structural bio-composite testing and national green code advisory panels.",
        details: "Directs a 12-person laboratory spanning mechanical testing, hygrothermal chambers, and pilot pavilion construction."
      },
      {
        period: "2014 – 2020",
        kind: "Experience",
        title: "Associate Professor of Structural Materials",
        place: "University Name",
        summary: "Established the Geopolymer Durability Facility and graduate bio-architecture studio.",
        details: "Secured four multi-year materials grants and published two open-access design handbooks."
      },
      {
        period: "2008 – 2014",
        kind: "Experience",
        title: "Assistant Professor, Civil Materials",
        place: "Regional Engineering Institute (Placeholder)",
        summary: "Taught mechanics of solids, masonry engineering, and sustainable concrete.",
        details: "Initiated long-term outdoor weathering rigs studying lime-pozzolan mortars."
      },
      {
        period: "2004 – 2008",
        kind: "Education",
        title: "Ph.D. in Civil & Materials Engineering",
        place: "National Technical University (Placeholder)",
        summary: "Dissertation on microstructural rheology of rice-husk ash geopolymers.",
        details: "Awarded Best Experimental Materials Thesis Medal."
      },
      {
        period: "2002 – 2004",
        kind: "Education",
        title: "M.Tech in Structural Engineering",
        place: "Western Polytechnic (Placeholder)",
        summary: "Investigated seismic ductility of bamboo-reinforced compressed earth walls.",
        details: "Graduated top of cohort with honors."
      }
    ],

    researchInterests: [
      {
        id: "Mycelium Composites",
        code: "MAT-01",
        title: "Mycelium & Agro-Waste Bio-Panels",
        desc: "Cultivating load-bearing acoustic and thermal insulation blocks from rice straw and fungal hyphae.",
        x: 165,
        y: 90
      },
      {
        id: "Geopolymers",
        code: "MAT-02",
        title: "Low-Carbon Calcined Clay Geopolymers",
        desc: "Formulating ambient-cured industrial-byproduct binders cutting embodied carbon by 68%.",
        x: 410,
        y: 72
      },
      {
        id: "Bamboo Frames",
        code: "STR-03",
        title: "Engineered Bamboo Spatial Trusses",
        desc: "Designing reversible steel-dowel and bio-resin joints for modular civic roof spans.",
        x: 615,
        y: 128
      },
      {
        id: "Thermal Envelopes",
        code: "ENV-04",
        title: "Hygrothermal Passive Wall Assemblies",
        desc: "Modeling moisture buffering and diurnal heat lag in rammed-earth and lime-hemp facades.",
        x: 245,
        y: 238
      },
      {
        id: "Circular Reuse",
        code: "CIR-05",
        title: "Circular Demolition & Material Passports",
        desc: "Non-destructive ultrasound grading for reclaiming timber, brick, and precast units.",
        x: 525,
        y: 245
      }
    ],

    news: [
      { date: "Nov 2026", tag: "Pavilion", text: "Completed full-scale mycelium acoustic vault demonstration pavilion on campus." },
      { date: "Aug 2026", tag: "Standard", text: "Geopolymer mix specification draft adopted into regional civic housing manual (Sample)." },
      { date: "May 2026", tag: "Award", text: "Dr. Deshpande named Fellow of the Sustainable Construction Guild (Placeholder)." }
    ],

    publications: [
      {
        id: "a-pub-1",
        title: "Moisture-Buffering Hysteresis in Pressed Rice-Straw Mycelium Acoustic Panels",
        authors: "Deshpande, M., & Kulkarni, S.",
        venue: "Journal of Bio-Based Building Materials",
        year: 2026,
        type: "Journal",
        tags: ["Mycelium Composites", "Thermal Envelopes"],
        citations: 54,
        doi: "10.0000/jbbm.2026.011",
        abstract:
          "Quantifies cyclic relative-humidity sorption curves across 24 mycelium-straw density formulations, demonstrating passive indoor humidity stabilization without mold proliferation."
      },
      {
        id: "a-pub-2",
        title: "Ambient-Cured Metakaolin-Slag Geopolymers Under Marine Chloride Exposure",
        authors: "Deshpande, M., Patel, R., & Nair, V.",
        venue: "Cement & Alternative Binders Quarterly",
        year: 2025,
        type: "Journal",
        tags: ["Geopolymers", "Circular Reuse"],
        citations: 142,
        doi: "10.0000/cabq.2025.214",
        abstract:
          "Reports five-year tidal-zone exposure trials proving dense aluminosilicate gel matrices retain 94% compressive integrity."
      },
      {
        id: "a-pub-3",
        title: "Reversible Dowel Connections for Laminated Bamboo Civic Roof Trusses",
        authors: "Deshpande, M., & Thomas, A.",
        venue: "International Symposium on Timber & Bamboo Structures",
        year: 2025,
        type: "Conference",
        tags: ["Bamboo Frames", "Circular Reuse"],
        citations: 67,
        doi: "10.0000/istb.2025.091",
        abstract:
          "Evaluates full-scale cyclic shear tests on demountable tapered pin connectors achieving zero brittle splitting under 140 kN load reversals."
      },
      {
        id: "a-pub-4",
        title: "Diurnal Thermal Lag in Stabilized Rammed-Earth Classroom Walls",
        authors: "Deshpande, M., & Joshi, P.",
        venue: "Building Physics & Climate",
        year: 2024,
        type: "Journal",
        tags: ["Thermal Envelopes", "Geopolymers"],
        citations: 196,
        doi: "10.0000/bpc.2024.302",
        abstract:
          "Instrumenting six rural schoolrooms over two summer seasons reveals a 9.4-hour thermal phase lag and 4.8 C peak indoor cooling."
      },
      {
        id: "a-pub-5",
        title: "Ultrasonic Pulse Grading for Reclaimed Clay Brick Masonry Units",
        authors: "Deshpande, M., & Rao, K.",
        venue: "Resources, Reuse & Civil Systems",
        year: 2023,
        type: "Journal",
        tags: ["Circular Reuse"],
        citations: 224,
        doi: "10.0000/rrcs.2023.118",
        abstract:
          "Establishes rapid field calibration curves linking ultrasonic velocity to residual flexural bond strength in salvaged demolition masonry."
      },
      {
        id: "a-pub-6",
        title: "Heat-Treated Hemp-Lime Composites as Structural Infill Panels",
        authors: "Deshpande, M.",
        venue: "Handbook of Regenerative Architecture (Sample)",
        year: 2023,
        type: "Book Chapter",
        tags: ["Thermal Envelopes", "Mycelium Composites"],
        citations: 112,
        doi: "10.0000/hra.2023.008",
        abstract:
          "Synthesizes carbon-sequestration accounting and fire-retardant mineral coatings for biogenic wall infills."
      },
      {
        id: "a-pub-7",
        title: "Carbonation Resistance in Fly-Ash Free Calcined Clay Mortars",
        authors: "Deshpande, M., & Menon, P.",
        venue: "Materials & Durability Congress",
        year: 2022,
        type: "Conference",
        tags: ["Geopolymers"],
        citations: 305,
        doi: "10.0000/mdc.2022.054",
        abstract:
          "Demonstrates low-alkali limestone-calcined-clay formulations preventing efflorescence in tropical monsoon climates."
      },
      {
        id: "a-pub-8",
        title: "Parametric Bending Formwork for Thin-Shell Bio-Composite Vaults",
        authors: "Deshpande, M., & Iyer, N.",
        venue: "Automation & Craft in Architecture",
        year: 2021,
        type: "Journal",
        tags: ["Mycelium Composites", "Bamboo Frames"],
        citations: 278,
        doi: "10.0000/aca.2021.045",
        abstract:
          "Combines split-bamboo active-bending grids with modular mycelium bricks to eliminate single-use plywood falsework."
      },
      {
        id: "a-pub-9",
        title: "Life-Cycle Inventory of Vernacular Lime-Pozzolan Plasters",
        authors: "Deshpande, M.",
        venue: "Sustainable Built Heritage",
        year: 2019,
        type: "Journal",
        tags: ["Geopolymers", "Circular Reuse"],
        citations: 360,
        doi: "10.0000/sbh.2019.019",
        abstract:
          "Compares cradle-to-gate emissions and 50-year maintenance intervals of traditional slaked lime plasters versus acrylic renders."
      }
    ],

    projects: [
      {
        title: "MycoVault Civic Acoustic Pavilion",
        status: "Active",
        topic: "Mycelium Composites",
        period: "2024 – 2027",
        funder: "National Sustainable Built Fund (Sample)",
        summary: "Constructing a demountable 180-sq-m exhibition vault using rice-husk mycelium blocks and bamboo ribs."
      },
      {
        title: "Zero-Clinker Coastal Retaining Blocks",
        status: "Active",
        topic: "Geopolymers",
        period: "2025 – 2027",
        funder: "Coastal Infrastructure Mission (Sample)",
        summary: "Field-testing ambient-cured calcined clay precast seawall units under cyclic wave abrasion."
      },
      {
        title: "Deconstructable School Truss Kit",
        status: "Completed",
        topic: "Bamboo Frames",
        period: "2021 – 2024",
        funder: "Civic Education Trust (Sample)",
        summary: "Open structural manual for modular laminated bamboo trusses erected with hand tools."
      },
      {
        title: "Urban Brick Salvage Passport",
        status: "Completed",
        topic: "Circular Reuse",
        period: "2020 – 2023",
        funder: "University Innovation Grant",
        summary: "Acoustic grading toolkit and digital material-inventory ledger for municipal demolition contractors."
      }
    ],

    courses: [
      { code: "CE 205", title: "Mechanics of Sustainable Materials", level: "Undergraduate", credits: 4, summary: "Stress-strain behavior, fracture mechanics, and embodied carbon accounting across concrete, timber, earth, and steel.", syllabus: "Includes weekly universal testing machine labs and a materials life-cycle mini-audit." },
      { code: "CE 318", title: "Design of Timber, Bamboo & Masonry Structures", level: "Undergraduate", credits: 4, summary: "Structural analysis of renewable anisotropic materials, connection detailing, and seismic retrofit strategies.", syllabus: "Culminates in a scaled bridge or pavilion load-to-failure competition." },
      { code: "CE 512", title: "Low-Carbon Binders & Geopolymer Chemistry", level: "Postgraduate", credits: 4, summary: "Aluminosilicate reaction kinetics, XRD/SEM characterization, and durability testing of alternative cements.", syllabus: "Students formulate and cure three binder mixes across 28-day strength benchmarks." },
      { code: "CE 604", title: "Bio-Architecture & Hygrothermal Envelope Studio", level: "Studio & Lab", credits: 3, summary: "Interdisciplinary studio uniting civil engineers and architects to prototype living mycelium and earth assemblies.", syllabus: "Includes sterile inoculation protocol, mold fabrication, and thermal chamber testing." }
    ],

    awards: [
      { year: "2025", title: "Regenerative Engineering Leadership Medal", org: "Materials & Habitat Society (Placeholder)", category: "Research" },
      { year: "2023", title: "National Clean Construction Innovation Prize", org: "Green Infrastructure Forum (Placeholder)", category: "Innovation" },
      { year: "2021", title: "Distinguished Studio Mentor Award", org: "University Name", category: "Teaching" },
      { year: "2019", title: "Best Journal Article — Alternative Binders", org: "Cement & Alternative Binders Quarterly", category: "Research" }
    ],

    patents: [
      { number: "IN-2025-07812", title: "Mineral-Silicate Flame-Retardant Wash for Mycelium Insulation", status: "Granted", year: "2025" },
      { number: "IN-2023-03390", title: "Tapered Split-Collar Mechanical Connector for Laminated Bamboo", status: "Granted", year: "2023" },
      { number: "IN-2022-05514", title: "Ambient-Cured Red-Mud & Calcined Clay Paver Formulation", status: "Published", year: "2022" }
    ],

    students: [
      { name: "Siddharth Kulkarni (Fictional)", degree: "PhD", status: "Active", topic: "Moisture transport hysteresis in agricultural-waste mycelium panels" },
      { name: "Aishwarya Thomas (Fictional)", degree: "PhD", status: "Active", topic: "Seismic cyclic behavior of reversible laminated bamboo joints" },
      { name: "Pranav Joshi (Fictional)", degree: "PhD", status: "Graduated", topic: "Passive cooling optimization in compressed stabilized earth schools (2024)" },
      { name: "Ritika Nair (Fictional)", degree: "MTech", status: "Active", topic: "Ultrasonic pulse correlation in salvaged clay masonry" },
      { name: "Devansh Patel (Fictional)", degree: "MTech", status: "Graduated", topic: "Chloride ingress modeling in ambient-cured clay geopolymers (2025)" }
    ],

    talks: [
      { date: "Oct 2026", type: "Keynote", title: "Growing Buildings from Agricultural Byproducts", event: "Bio-Materials World Congress (Sample)" },
      { date: "Jun 2026", type: "Colloquium", title: "Closing the Loop: Material Passports for Existing Cities", event: "Urban Circularity Forum (Sample)" },
      { date: "Feb 2026", type: "Workshop", title: "Hands-On Geopolymer Mix Design for Field Engineers", event: "Regional Housing Authority Training (Sample)" }
    ],

    testimonials: [
      { quote: "Atelier studio projects taught me to treat material failure curves as design teachers rather than setbacks.", author: "Pranav Joshi (Fictional)", role: "Ph.D. Alumnus, Structural Consultant" },
      { quote: "Dr. Deshpande's open binder recipes helped our municipal housing wing cut embodied cement carbon in half.", author: "Er. Vikram Gokhale (Fictional)", role: "Chief Civic Engineer (Sample)" },
      { quote: "Her multidisciplinary guidance bridges microbiology, structural testing, and architectural craft seamlessly.", author: "Aishwarya Thomas (Fictional)", role: "Doctoral Researcher" }
    ],

    faqs: [
      { q: "Can architecture graduates apply to work in the Living Materials Atelier?", a: "Yes. CE 604 and our doctoral track actively welcome both B.Arch/M.Arch and civil/materials engineering graduates." },
      { q: "What lab facilities are available for incoming scholars?", a: "Students access a 500 kN universal testing frame, environmental weathering chamber, sterile mycelium culture room, and thermal conductivity rigs." },
      { q: "How do I inquire about Ph.D. openings or project assistantships?", a: "Use the Contact page to send your CV, transcript summary, and a brief note naming one atelier project of interest." }
    ],

    officeHoursSlots: [
      { day: "Wed · 23 Dec", slots: ["14:30", "15:15", "16:00"] },
      { day: "Fri · 25 Dec", slots: ["14:30", "15:00", "15:45"] },
      { day: "Wed · 30 Dec", slots: ["14:45", "15:30", "16:15"] }
    ],

    gallery: [
      {
        title: "Plate 01 · Mycelium Acoustic Vault Ribbing",
        category: "Bio-Architecture",
        caption: "Hexagonal compression-arch ribs assembled from compressed straw-hyphae blocks.",
        alt: "SVG architectural section of a vaulted bio-composite ceiling lattice.",
        src: bioPlate("#F5EFE6", "#1E2B24", "#B8502C", (fg, acc) => `
          <g fill="none" stroke="${fg}" stroke-width="1.8">
            <path d="M90,410 Q400,70 710,410" stroke="${acc}" stroke-width="3"/>
            <path d="M135,410 Q400,125 665,410" stroke-width="2"/>
            <path d="M180,410 Q400,180 620,410" stroke="${acc}" stroke-dasharray="6 4"/>
            <line x1="70" y1="410" x2="730" y2="410" stroke-width="2.5"/>
            <line x1="400" y1="90" x2="400" y2="410" stroke-opacity="0.3"/>
          </g>
          <text x="48" y="64" font-family="serif" font-size="20" fill="${fg}">ATELIER PLATE 01 — MYCELIUM VAULT ARCH</text>
        `)
      },
      {
        title: "Plate 02 · Reversible Bamboo Dowel Node",
        category: "Structural Joinery",
        caption: "Exploded isometric study of tapered steel pin locking three laminated bamboo struts.",
        alt: "SVG structural joinery diagram showing three intersecting bamboo beams and a central pin.",
        src: bioPlate("#EFE7DA", "#1E2B24", "#2F6B5B", (fg, acc) => `
          <g stroke="${fg}" stroke-width="2" fill="none">
            <rect x="130" y="230" width="540" height="44" fill="${acc}" fill-opacity="0.14"/>
            <rect x="378" y="85" width="44" height="335" fill="${acc}" fill-opacity="0.22"/>
            <circle cx="400" cy="252" r="36" fill="#F5EFE6" stroke="${acc}" stroke-width="3"/>
            <circle cx="400" cy="252" r="12" fill="${acc}"/>
          </g>
          <text x="48" y="64" font-family="serif" font-size="20" fill="${fg}">ATELIER PLATE 02 — REVERSIBLE DOWEL DETAIL</text>
        `)
      },
      {
        title: "Plate 03 · Rammed-Earth Thermal Mass Section",
        category: "Building Physics",
        caption: "Stratified compacted earth layers attenuating peak afternoon solar gain.",
        alt: "SVG layered cross-section of a stratified rammed-earth wall with thermal wave arrows.",
        src: bioPlate("#F7F2E9", "#1E2B24", "#B7791F", (fg, acc) => `
          <g>
            ${[130, 175, 220, 265, 310, 355].map((y, idx) => `
              <rect x="240" y="${y}" width="320" height="38" fill="${acc}" fill-opacity="${0.12 + idx * 0.08}" stroke="${fg}" stroke-opacity="0.35"/>
            `).join("")}
            <path d="M95,250 Q145,190 195,250 T235,250" fill="none" stroke="${acc}" stroke-width="3"/>
            <path d="M575,260 Q625,245 690,260" fill="none" stroke="${fg}" stroke-width="2" stroke-dasharray="5 4"/>
          </g>
          <text x="48" y="64" font-family="serif" font-size="20" fill="${fg}">ATELIER PLATE 03 — THERMAL PHASE LAG SECTION</text>
        `)
      },
      {
        title: "Plate 04 · Geopolymer Microstructural Matrix",
        category: "Materials Science",
        caption: "Schematic packing of calcined clay platelets bridged by aluminosilicate gel.",
        alt: "SVG geometric diagram depicting polygonal aggregate grains inside a gel binder matrix.",
        src: bioPlate("#ECE3D5", "#1E2B24", "#7B3E5A", (fg, acc) => `
          <g stroke="${fg}" stroke-width="1.6" fill="${acc}" fill-opacity="0.18">
            <polygon points="180,150 280,120 320,210 210,245"/>
            <polygon points="350,135 470,115 510,205 390,235"/>
            <polygon points="535,145 650,175 615,280 510,255"/>
            <polygon points="225,275 360,255 395,375 245,395"/>
            <polygon points="420,275 565,295 540,410 410,385"/>
          </g>
          <text x="48" y="64" font-family="serif" font-size="20" fill="${fg}">ATELIER PLATE 04 — ALUMINO-SILICATE MATRIX</text>
        `)
      }
    ]
  };
})();
