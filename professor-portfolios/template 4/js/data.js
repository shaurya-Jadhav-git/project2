/**
 * ==========================================================================
 * TEMPLATE 4 — MULTI-PAGE BENTO MOSAIC PORTFOLIO DATA
 * ==========================================================================
 * Shared across all 5 pages (index, scholarship, academics, dossier, connect).
 * Edit ONLY this file to update professor profile, bento tiles, courses,
 * publications, and feature flags. All content is fictional placeholder data.
 */

(function () {
  function econPlate(bg, ink, acc, drawFn) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" role="img">
      <rect width="800" height="500" fill="${bg}"/>
      <rect x="22" y="22" width="756" height="456" fill="none" stroke="${ink}" stroke-width="2.5"/>
      ${drawFn(ink, acc)}
    </svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  window.BENTO_DATA = {
    features: {
      darkModeToggle: true,
      accentPicker: true,
      commandPalette: true,
      reorderableBento: true,
      flipCards: true,
      publicationsChart: true,
      officeHoursWidget: true,
      testimonialsCarousel: true,
      faqAccordion: true,
      galleryLightbox: true,
      keyboardShortcuts: true,
      scrollAnimations: true
    },

    profile: {
      initials: "SK",
      name: "Dr. Siddharth Kulkarni",
      role: "Professor of Quantitative Economics & Computational Policy",
      department: "Department of Economics & Data Science",
      institution: "University Name",
      tagline:
        "Combining causal econometrics, spatial household panels, and agent-based market design to evaluate urban transit and climate safety nets.",
      rotatingTopics: [
        "Causal Inference in Policy Labs",
        "Urban Mobility & Congestion Pricing",
        "Climate-Indexed Micro-Insurance",
        "Algorithmic Procurement Auctions"
      ],
      email: "siddharth.kulkarni@example.com",
      phone: "+91 00000 00000",
      office: "Policy Lab 502, School of Quantitative Social Sciences, University Name",
      officeHoursNote: "Tuesdays & Fridays, 11:00 – 13:00 IST",
      bioParagraphs: [
        "I direct the Computational Policy & Market Design Lab at University Name. Our research blends natural-experiment econometrics with large-scale administrative telemetry to measure how municipal transit subsidies, procurement auctions, and weather-indexed cash transfers perform in practice.",
        "Before joining University Name, I served as a Visiting Policy Economist and completed doctoral training in applied econometrics. I advise graduate scholars working at the intersection of microeconomic theory, causal machine learning, and public finance."
      ],
      stats: [
        { label: "Peer-Reviewed Papers", value: 49, suffix: "" },
        { label: "Scholarly Citations", value: 2860, suffix: "+" },
        { label: "Researchers Mentored", value: 29, suffix: "" },
        { label: "Years in Faculty", value: 15, suffix: "" }
      ]
    },

    bentoTiles: [
      {
        id: "tile-lab",
        span: "wide",
        kicker: "Policy Lab // Focus",
        title: "Computational Policy & Market Design Lab",
        summary: "Building open econometric pipelines and synthetic municipal twins for transparent policy evaluation.",
        metric: "4 Active Grants · 9 Open Datasets",
        href: "scholarship.html"
      },
      {
        id: "tile-metrics",
        span: "square",
        kicker: "Citation Velocity",
        title: "2,860+ Total Citations",
        summary: "49 refereed articles across Econometrics, Public Finance & Market Design.",
        metric: "h-index 24 (Sample)",
        href: "scholarship.html"
      },
      {
        id: "tile-courses",
        span: "square",
        kicker: "Interactive Pedagogy",
        title: "5 Active Courses & Flip Syllabi",
        summary: "Flip interactive course cards in Academics to inspect learning outcomes & capstones.",
        metric: "UG · PG · Ph.D.",
        href: "academics.html"
      },
      {
        id: "tile-news",
        span: "tall",
        kicker: "Latest Bulletin",
        title: "2026 Policy Briefs & Awards",
        summary: "Released the Open Metro Fare Elasticity Benchmark and received the Quantitative Public Service Citation.",
        metric: "Updated Dec 2026",
        href: "dossier.html"
      },
      {
        id: "tile-advising",
        span: "square",
        kicker: "Office Hours",
        title: "Weekly Advising Slots",
        summary: "Book Tuesday or Friday office hours directly from the Connect scheduler.",
        metric: "Tue & Fri · IST",
        href: "connect.html"
      },
      {
        id: "tile-patents",
        span: "square",
        kicker: "Software & Registries",
        title: "3 Open Auction & Causal Toolkits",
        summary: "Registered procurement scoring engines and synthetic-control estimators.",
        metric: "MIT / Apache Open",
        href: "dossier.html"
      }
    ],

    timeline: [
      {
        period: "2022 – Present",
        kind: "Experience",
        title: "Professor of Quantitative Economics",
        place: "University Name",
        summary: "Director, Computational Policy & Market Design Lab.",
        details: "Supervises 7 doctoral fellows; leads multi-city randomized and quasi-experimental transit policy studies."
      },
      {
        period: "2017 – 2022",
        kind: "Experience",
        title: "Associate Professor of Applied Econometrics",
        place: "University Name",
        summary: "Co-founded the Master's Track in Data Science & Public Policy.",
        details: "Authored core curriculum in causal inference and algorithmic auction theory."
      },
      {
        period: "2012 – 2017",
        kind: "Experience",
        title: "Assistant Professor of Microeconomics",
        place: "Institute of Economic Growth (Placeholder)",
        summary: "Taught empirical microeconomics, panel econometrics, and development finance.",
        details: "Completed rural rainfall-insurance field evaluations across 160 village clusters."
      },
      {
        period: "2008 – 2012",
        kind: "Education",
        title: "Ph.D. in Economics",
        place: "Metropolitan School of Economics (Placeholder)",
        summary: "Dissertation on asymmetric bidding behavior in municipal infrastructure auctions.",
        details: "Winner of the Best Empirical Microeconomics Dissertation Prize."
      },
      {
        period: "2006 – 2008",
        kind: "Education",
        title: "M.Sc. in Quantitative Economics & Statistics",
        place: "National Statistical Academy (Placeholder)",
        summary: "Focus on non-parametric regression and spatial panel estimators.",
        details: "First Class with Distinction."
      }
    ],

    researchInterests: [
      { code: "ECON-01", title: "Causal ML & Synthetic Controls", desc: "Debiased estimation of heterogeneous policy effects across staggered municipal rollouts." },
      { code: "ECON-02", title: "Algorithmic Procurement Design", desc: "Multi-attribute scoring auctions balancing bid price, delivery reliability, and emissions." },
      { code: "ECON-03", title: "Urban Transit & Spatial Equilibrium", desc: "Measuring commuting elasticity, housing spillovers, and congestion pricing equity." },
      { code: "ECON-04", title: "Parametric Climate Insurance", desc: "Designing basis-risk-minimizing weather triggers for smallholder resilience." }
    ],

    news: [
      { date: "Nov 2026", tag: "Benchmark", text: "Published MetroElasticity v1.4 panel dataset covering 14 urban corridors (Sample)." },
      { date: "Sep 2026", tag: "Grant", text: "Awarded 3-Year Public Systems Analytics Grant for green municipal procurement." },
      { date: "Jun 2026", tag: "Award", text: "Received National Quantitative Public Service Citation (Placeholder)." }
    ],

    publications: [
      {
        id: "b-pub-1",
        title: "Staggered Fare Rebates and Commuter Mode Shifts: Evidence from Smartcard Panels",
        authors: "Kulkarni, S., & Sharma, R.",
        venue: "Journal of Urban & Spatial Economics",
        year: 2026,
        type: "Journal",
        tags: ["Urban Transit", "Causal Inference"],
        citations: 78,
        doi: "10.0000/juse.2026.019",
        abstract:
          "Uses high-frequency transit smartcard tap-ins across 42 stations to identify off-peak fare elasticity (-0.41) and long-run household car-deferral effects."
      },
      {
        id: "b-pub-2",
        title: "Carbon-Weighted Scoring Auctions for Municipal Bus Electrification",
        authors: "Kulkarni, S., & Nair, D.",
        venue: "Review of Market Design & Public Policy",
        year: 2025,
        type: "Journal",
        tags: ["Auctions", "Climate Policy"],
        citations: 164,
        doi: "10.0000/rmdp.2025.083",
        abstract:
          "Shows that transparent lifecycle-emissions price adjustments increase green fleet adoption by 29% without raising fiscal outlays."
      },
      {
        id: "b-pub-3",
        title: "Doubly Robust Synthetic Controls Under Correlated Regional Shocks",
        authors: "Kulkarni, S.",
        venue: "Econometric Theory & Computation",
        year: 2025,
        type: "Journal",
        tags: ["Causal Inference"],
        citations: 215,
        doi: "10.0000/etc.2025.140",
        abstract:
          "Derives finite-sample confidence intervals for cross-fitted augmented synthetic control weights when donor units share macro cycles."
      },
      {
        id: "b-pub-4",
        title: "Satellite Soil-Moisture Triggers in Smallholder Drought Insurance",
        authors: "Kulkarni, S., Verma, P., & Thomas, L.",
        venue: "Development Economics Symposium",
        year: 2024,
        type: "Conference",
        tags: ["Climate Policy", "Causal Inference"],
        citations: 192,
        doi: "10.0000/des.2024.052",
        abstract:
          "Demonstrates that fusing synthetic aperture radar moisture indices with rain-gauge grids cuts payout basis risk by 37%."
      },
      {
        id: "b-pub-5",
        title: "Combinatorial Slot Allocation for Peak-Hour Freight Corridors",
        authors: "Kulkarni, S., & Bose, A.",
        venue: "Proceedings of Computational Economics",
        year: 2023,
        type: "Conference",
        tags: ["Auctions", "Urban Transit"],
        citations: 148,
        doi: "10.0000/pce.2023.211",
        abstract:
          "Designs an iterative clock-proxy auction clearing urban nocturnal logistics windows with near-optimal throughput."
      },
      {
        id: "b-pub-6",
        title: "Informal Credit Substitution After Digital Utility Subsidies",
        authors: "Kulkarni, S., & Iyer, M.",
        venue: "Public Finance Quarterly",
        year: 2023,
        type: "Journal",
        tags: ["Climate Policy"],
        citations: 263,
        doi: "10.0000/pfq.2023.307",
        abstract:
          "Tracks household balance sheets over 18 months following direct digital transfers, documenting sharp declines in high-interest bridging loans."
      },
      {
        id: "b-pub-7",
        title: "Applied Causal Inference for Administrative Policy Labs",
        authors: "Kulkarni, S.",
        venue: "Handbook of Computational Social Science (Sample)",
        year: 2022,
        type: "Book Chapter",
        tags: ["Causal Inference"],
        citations: 410,
        doi: "10.0000/hcss.2022.004",
        abstract:
          "Practical primer covering difference-in-differences diagnostics, pre-trend falsification, and reproducible policy dashboards."
      },
      {
        id: "b-pub-8",
        title: "Bid Shading and Collusion Detection in Sealed Public Tenders",
        authors: "Kulkarni, S., & Rao, N.",
        venue: "Journal of Industrial Organization",
        year: 2021,
        type: "Journal",
        tags: ["Auctions"],
        citations: 530,
        doi: "10.0000/jio.2021.098",
        abstract:
          "Develops variance-ratio screens flagging anomalous bid clustering in multi-lot road-maintenance tenders."
      },
      {
        id: "b-pub-9",
        title: "Commuting Spillovers of Dedicated Bus Rapid Transit Lanes",
        authors: "Kulkarni, S.",
        venue: "Transport & Spatial Policy",
        year: 2019,
        type: "Journal",
        tags: ["Urban Transit", "Causal Inference"],
        citations: 485,
        doi: "10.0000/tsp.2019.031",
        abstract:
          "Documents heterogeneous travel-time savings and neighborhood retail turnover across 12 dedicated transit corridors."
      }
    ],

    projects: [
      { title: "MetroElasticity Open Smartcard Panel", status: "Ongoing", period: "2024 – 2027", funder: "Urban Mobility Observatory (Sample)", summary: "Anonymized origin-destination elasticity benchmarks evaluating off-peak transit pricing reforms." },
      { title: "GreenBid Municipal Auction Engine", status: "Ongoing", period: "2025 – 2027", funder: "Public Systems Analytics Fund (Sample)", summary: "Open scoring software enabling cities to weigh lifecycle carbon alongside bid cost." },
      { title: "RadarCrop Weather Index Pilot", status: "Completed", period: "2021 – 2024", funder: "Agrarian Resilience Initiative (Sample)", summary: "High-resolution moisture-trigger insurance validation across 180 dryland farm clusters." },
      { title: "Synthetic Policy Evaluation Toolkit", status: "Completed", period: "2020 – 2023", funder: "University Data Innovation Grant", summary: "Python/R reference package implementing doubly robust staggered-adoption estimators." }
    ],

    courses: [
      {
        code: "ECON 202",
        title: "Microeconomic Theory & Strategic Choice",
        level: "Undergraduate",
        credits: 4,
        frontSummary: "Game theory, asymmetric information, mechanism design, and equilibrium pricing.",
        backSyllabus: "Weekly problem sets, two auction lab simulations, and an empirical market memo.",
        outcomes: "Design incentive-compatible pricing & interpret Nash equilibria."
      },
      {
        code: "ECON 345",
        title: "Causal Inference & Program Evaluation",
        level: "Undergraduate",
        credits: 4,
        frontSummary: "Randomized trials, instrumental variables, RDD, and difference-in-differences.",
        backSyllabus: "Hands-on replication of 4 landmark policy papers using open census microdata.",
        outcomes: "Diagnose identification assumptions and write reproducible R/Python code."
      },
      {
        code: "ECON 510",
        title: "Computational Market Design & Auctions",
        level: "Graduate",
        credits: 4,
        frontSummary: "VCG mechanisms, scoring auctions, matching markets, and spectrum clearing.",
        backSyllabus: "Build and benchmark an algorithmic clearing solver for multi-unit bids.",
        outcomes: "Prove strategy-proofness properties and simulate bidder equilibria."
      },
      {
        code: "ECON 620",
        title: "Quantitative Public Policy Lab",
        level: "Graduate",
        credits: 3,
        frontSummary: "Partnering with civic datasets to evaluate transit, energy, and welfare pilots.",
        backSyllabus: "Team capstone delivering an executive brief and interactive replication notebook.",
        outcomes: "Translate econometric point estimates into actionable municipal guidance."
      },
      {
        code: "ECON 705",
        title: "Doctoral Seminar in Empirical IO & Econometrics",
        level: "Doctoral",
        credits: 3,
        frontSummary: "Structural demand estimation, auction identification, and causal machine learning.",
        backSyllabus: "Weekly paper critiques and second-year doctoral prospectus workshops.",
        outcomes: "Formulate publishable empirical identification strategies."
      }
    ],

    awards: [
      { year: "2026", title: "Quantitative Public Service Citation", org: "Association for Policy Analytics (Placeholder)", category: "Impact" },
      { year: "2024", title: "Best Empirical Econometrics Article", org: "Review of Market Design (Placeholder)", category: "Research" },
      { year: "2021", title: "Outstanding Graduate Course Innovation", org: "University Name", category: "Teaching" },
      { year: "2018", title: "Early-Career Applied Economist Fellowship", org: "Economic Research Council (Placeholder)", category: "Research" }
    ],

    patents: [
      { number: "SW-REG-2025-114", title: "GreenBid Multi-Attribute Carbon-Weighted Procurement Scorer", status: "Open Source Registry", year: "2025" },
      { number: "SW-REG-2024-062", title: "CrossFit-SC Doubly Robust Staggered Synthetic Control Engine", status: "Open Source Registry", year: "2024" },
      { number: "SW-REG-2022-019", title: "BidScreen Variance-Ratio Tender Anomaly Detector", status: "Registered Copyright", year: "2022" }
    ],

    students: [
      { name: "Rhea Sharma (Fictional)", degree: "Ph.D.", status: "Ongoing", topic: "Dynamic congestion pricing equity using smartcard trajectory panels" },
      { name: "Devika Nair (Fictional)", degree: "Ph.D.", status: "Ongoing", topic: "Carbon-adjusted scoring rules in municipal fleet procurement" },
      { name: "Abhishek Bose (Fictional)", degree: "Ph.D.", status: "Graduated", topic: "Combinatorial freight corridor auctions (Now Policy Economist, Placeholder)" },
      { name: "Pooja Verma (Fictional)", degree: "M.Sc.", status: "Graduated", topic: "Satellite soil-moisture indices for parametric crop insurance (2024)" },
      { name: "Nikhil Rao (Fictional)", degree: "M.Sc.", status: "Ongoing", topic: "Variance-ratio collusion screening in e-procurement tenders" }
    ],

    talks: [
      { date: "Nov 2026", type: "Keynote", title: "Designing Fair Auctions for Public Green Transitions", event: "Computational Policy Summit (Sample)" },
      { date: "Jul 2026", type: "Invited Lecture", title: "What Smartcard Data Teaches Us About Urban Equity", event: "Spatial Economics Colloquium (Sample)" },
      { date: "Feb 2026", type: "Workshop", title: "Difference-in-Differences Pitfalls in Staggered Policies", event: "Winter Econometrics Bootcamp (Sample)" }
    ],

    testimonials: [
      { quote: "ECON 345 gave me the sharpest econometric intuition of my degree—replicating real municipal datasets changed how I read evidence.", author: "Pooja Verma (Fictional)", role: "M.Sc. Alumna, Class of 2024" },
      { quote: "Dr. Kulkarni's scoring-auction toolkit helped our transit team balance upfront price with long-term reliability transparently.", author: "K. Subramanian (Fictional)", role: "Municipal Transit Advisor (Sample)" },
      { quote: "Clear mathematical rigor paired with genuine patience during thesis debugging sessions.", author: "Abhishek Bose (Fictional)", role: "Ph.D. Alumnus" }
    ],

    faqs: [
      { q: "What programming tools are expected in your courses and lab?", a: "Comfort with Python or R (pandas, statsmodels, fixest, or numpy) is helpful, though ECON 345 provides structured starter notebooks in week one." },
      { q: "Are Ph.D. openings funded through research grants?", a: "Yes. Doctoral advisees receive institutional fellowships supplemented by Computational Policy Lab project stipends." },
      { q: "Can undergraduate students co-author policy briefs?", a: "Yes—strong performers in ECON 345 and ECON 620 regularly join summer replication sprints." }
    ],

    officeHoursSlots: [
      { day: "Tue · 22 Dec", slots: ["11:00", "11:30", "12:15"] },
      { day: "Fri · 25 Dec", slots: ["11:00", "11:45", "12:30"] },
      { day: "Tue · 29 Dec", slots: ["11:15", "12:00", "12:45"] }
    ],

    gallery: [
      {
        title: "Chart 01 · Staggered Fare Rebate Event Study",
        category: "Econometrics",
        caption: "Dynamic treatment-effect trajectory showing sustained off-peak ridership lift post-reform.",
        alt: "SVG event-study plot with confidence bands crossing zero baseline at policy launch.",
        src: econPlate("#F4F4F0", "#18181B", "#1D4ED8", (ink, acc) => `
          <g fill="none" stroke="${ink}" stroke-width="2">
            <line x1="80" y1="270" x2="720" y2="270" stroke-dasharray="6 4"/>
            <line x1="360" y1="70" x2="360" y2="420" stroke="${acc}" stroke-width="2.5"/>
            <polyline points="110,275 180,266 250,278 320,268 400,205 470,170 540,152 610,145 680,138" stroke="${acc}" stroke-width="3.5"/>
            ${[[110,275],[180,266],[250,278],[320,268],[400,205],[470,170],[540,152],[610,145],[680,138]].map(([x,y]) => `<circle cx="${x}" cy="${y}" r="6" fill="#FFFFFF" stroke="${acc}" stroke-width="2.5"/>`).join("")}
          </g>
          <text x="48" y="56" font-family="monospace" font-size="16" font-weight="bold" fill="${ink}">EVENT STUDY — OFF-PEAK TRANSIT ELASTICITY</text>
        `)
      },
      {
        title: "Chart 02 · Multi-Attribute Scoring Auction Frontier",
        category: "Market Design",
        caption: "Pareto tradeoff between lifecycle emissions reduction and fiscal bid score.",
        alt: "SVG frontier curve plotting procurement cost against carbon score with optimal bid markers.",
        src: econPlate("#F4F4F0", "#18181B", "#059669", (ink, acc) => `
          <g fill="none" stroke="${ink}" stroke-width="2">
            <line x1="90" y1="400" x2="700" y2="400"/>
            <line x1="90" y1="90" x2="90" y2="400"/>
            <path d="M130,360 Q280,150 660,120" stroke="${acc}" stroke-width="3.5"/>
            <rect x="275" y="195" width="18" height="18" fill="${acc}"/>
            <rect x="420" y="140" width="18" height="18" fill="${acc}"/>
            <circle cx="515" cy="240" r="10" fill="#FFFFFF" stroke="${ink}"/>
          </g>
          <text x="48" y="56" font-family="monospace" font-size="16" font-weight="bold" fill="${ink}">SCORING FRONTIER — GREEN PROCUREMENT</text>
        `)
      },
      {
        title: "Chart 03 · Spatial Commuting Network Equilibrium",
        category: "Urban Systems",
        caption: "Node-link flow diagram across primary suburban feeder corridors.",
        alt: "SVG network flow diagram showing radial urban transit nodes and weighted corridors.",
        src: econPlate("#F4F4F0", "#18181B", "#BE185D", (ink, acc) => `
          <g stroke="${ink}" stroke-width="2" fill="none">
            <line x1="400" y1="250" x2="180" y2="145" stroke="${acc}" stroke-width="5"/>
            <line x1="400" y1="250" x2="620" y2="145" stroke="${acc}" stroke-width="3.5"/>
            <line x1="400" y1="250" x2="210" y2="380" stroke="${acc}" stroke-width="3"/>
            <line x1="400" y1="250" x2="600" y2="375" stroke="${ink}" stroke-width="2.5"/>
            <circle cx="400" cy="250" r="34" fill="${acc}"/>
            ${[[180,145],[620,145],[210,380],[600,375]].map(([x,y]) => `<circle cx="${x}" cy="${y}" r="20" fill="#FFFFFF" stroke="${ink}" stroke-width="2.5"/>`).join("")}
          </g>
          <text x="48" y="56" font-family="monospace" font-size="16" font-weight="bold" fill="${ink}">CORRIDOR FLOW — SPATIAL EQUILIBRIUM</text>
        `)
      },
      {
        title: "Chart 04 · Radar Soil-Moisture Payout Trigger",
        category: "Climate Finance",
        caption: "Threshold calibration curve linking satellite anomaly percentiles to rapid indemnity payouts.",
        alt: "SVG step and area diagram illustrating parametric drought insurance payout threshold.",
        src: econPlate("#F4F4F0", "#18181B", "#B45309", (ink, acc) => `
          <g fill="none" stroke="${ink}" stroke-width="2">
            <rect x="95" y="130" width="210" height="270" fill="${acc}" fill-opacity="0.16" stroke="none"/>
            <line x1="95" y1="400" x2="700" y2="400"/>
            <line x1="305" y1="110" x2="305" y2="400" stroke="${acc}" stroke-dasharray="6 4" stroke-width="2.5"/>
            <path d="M95,140 L305,270 L700,400" stroke="${acc}" stroke-width="3.5"/>
          </g>
          <text x="48" y="56" font-family="monospace" font-size="16" font-weight="bold" fill="${ink}">PARAMETRIC TRIGGER — BASIS RISK MINIMIZATION</text>
        `)
      }
    ]
  };
})();
