/**
 * ==========================================================================
 * TEMPLATE 2 — DARK SWISS CHRONICLE PORTFOLIO DATA
 * ==========================================================================
 * Edit ONLY this file to customize professor details, journey scrubber stops,
 * publications, courses, projects, gallery SVGs, and feature toggles.
 * All names, metrics, and institutions are fictional placeholders.
 */

(function () {
  function sysSvg(bg, grid, accent, drawFn) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" role="img">
      <rect width="800" height="500" fill="${bg}"/>
      <defs>
        <pattern id="g" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M 40 0 L 0 0 0 40" fill="none" stroke="${grid}" stroke-width="0.8"/>
        </pattern>
      </defs>
      <rect width="800" height="500" fill="url(#g)"/>
      ${drawFn(accent, grid)}
    </svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  window.CHRONICLE_DATA = {
    features: {
      darkModeToggle: true,
      accentPicker: true,
      cursorGlow: true,
      journeyScrubber: true,
      publicationsChart: true,
      officeHoursWidget: true,
      testimonialsCarousel: true,
      faqAccordion: true,
      galleryLightbox: true,
      keyboardShortcuts: true,
      scrollAnimations: true
    },

    profile: {
      initials: "AM",
      callsign: "AM // CS-SYS",
      name: "Dr. Aarav Menon",
      role: "Associate Professor, Department of Computer Science",
      institution: "University Name",
      location: "Distributed Systems & Applied Cryptography Lab",
      tagline:
        "Designing fault-tolerant consensus protocols, zero-knowledge audit trails, and verifiable edge infrastructure.",
      typingPhrases: [
        "Byzantine Fault Tolerance",
        "Zero-Knowledge Auditability",
        "Post-Quantum Distributed State",
        "Low-Latency Edge Consensus"
      ],
      email: "aarav.menon@example.com",
      phone: "+91 00000 00000",
      office: "Block C-408, Computer Science Building, University Name",
      officeHoursNote: "Mondays & Wednesdays · 16:00 – 18:00 IST",
      bioSummary:
        "I lead the Systems & Verifiable Computing Group at University Name. My research focuses on bridging mathematical proof systems with practical network stacks so distributed ledgers and cloud coordination services stay resilient even under partial network partitions and adversarial faults.",
      bioSecondary:
        "Before joining University Name, I held postdoctoral and doctoral appointments studying asynchronous state replication and hardware-assisted attestation. Our lab publishes open-source protocol simulators and mentors undergraduate, master's, and Ph.D. builders.",
      stats: [
        { label: "Refereed Papers", value: 54, suffix: "" },
        { label: "Total Citations", value: 3120, suffix: "+" },
        { label: "Researchers Guided", value: 31, suffix: "" },
        { label: "Years Active", value: 14, suffix: "" }
      ]
    },

    /**
     * Signature Interaction Data: Interactive Research-Journey Timeline Scrubber
     */
    journeyStops: [
      {
        year: 2012,
        era: "Foundations in Graph Algorithms",
        milestone: "B.Tech Honors Thesis · Institute of Technology (Placeholder)",
        focus: "Lock-free concurrent queues & deterministic network schedulers.",
        metrics: "2 Workshop Papers · 45 Citations",
        progressPct: 8
      },
      {
        year: 2015,
        era: "M.S. & Early Replication Engines",
        milestone: "M.S. Computer Science · State Polytechnic (Placeholder)",
        focus: "Pioneered adaptive quorum leasing for geo-replicated key-value stores.",
        metrics: "6 Conference Works · Open-Source Raft Simulator",
        progressPct: 28
      },
      {
        year: 2018,
        era: "Doctoral Breakthrough in BFT",
        milestone: "Ph.D. Distributed Computing · Central Research Institute (Placeholder)",
        focus: "Sub-quadratic view-change protocol under asynchronous burst delays.",
        metrics: "Best Dissertation Citation · 420+ Citations",
        progressPct: 50
      },
      {
        year: 2021,
        era: "Faculty Launch & Cryptography Pivot",
        milestone: "Assistant Professor · University Name",
        focus: "Founded the Systems & Verifiable Computing Lab; integrated ZK proofs into consensus checkpoints.",
        metrics: "28 Papers · First Major National Systems Grant",
        progressPct: 72
      },
      {
        year: 2024,
        era: "Post-Quantum & Edge Federation",
        milestone: "Associate Professor (Tenured) · University Name",
        focus: "Lattice-backed threshold signatures for satellite & rural microgrid telemetry.",
        metrics: "46 Papers · 3 Patents Filed",
        progressPct: 90
      },
      {
        year: 2026,
        era: "Autonomous Audit Infrastructure",
        milestone: "Lab Director & Chair · University Name",
        focus: "Scaling hardware-verifiable state machines for public digital infrastructure.",
        metrics: "54 Papers · 3,120+ Citations · 11 Active Scholars",
        progressPct: 100
      }
    ],

    timeline: [
      {
        period: "2023 – Present",
        kind: "Experience",
        title: "Associate Professor, Dept. of Computer Science",
        place: "University Name",
        summary: "Directing the Systems & Verifiable Computing Lab (11 researchers).",
        details:
          "Lead PI on post-quantum threshold consensus and verifiable cloud storage grants; chair of the Graduate Admissions Systems Track."
      },
      {
        period: "2019 – 2023",
        kind: "Experience",
        title: "Assistant Professor of Distributed Systems",
        place: "University Name",
        summary: "Built core distributed systems curriculum and open protocol testbeds.",
        details:
          "Graduated 2 Ph.D. and 9 M.Tech thesis students; published 19 top-tier systems and security articles."
      },
      {
        period: "2018 – 2019",
        kind: "Experience",
        title: "Postdoctoral Research Fellow",
        place: "Center for Networked Computing (Placeholder)",
        summary: "Researched cryptographic state compression for light clients.",
        details:
          "Co-authored recursive SNARK checkpointing prototypes adopted in academic test networks."
      },
      {
        period: "2014 – 2018",
        kind: "Education",
        title: "Ph.D. in Distributed Systems & Security",
        place: "Central Research Institute (Placeholder)",
        summary: "Thesis: Linear-Communication View Synchronization in Byzantine Protocols.",
        details:
          "Recipient of the Graduate Systems Fellowship and Outstanding Doctoral Thesis Citation."
      },
      {
        period: "2012 – 2014",
        kind: "Education",
        title: "M.S. in Computer Science",
        place: "State Polytechnic (Placeholder)",
        summary: "Focus on geo-distributed storage consistency models.",
        details:
          "Constructed deterministic fault-injection harnesses for quorum storage engines."
      }
    ],

    researchDomains: [
      {
        tag: "SYS // 01",
        title: "Asynchronous Byzantine Consensus",
        desc: "Designing leaderless and pipelined agreement protocols that maintain liveness during adversarial packet reordering."
      },
      {
        tag: "CRY // 02",
        title: "Zero-Knowledge State Proofs",
        desc: "Compact succinct arguments allowing lightweight edge nodes to audit cloud database integrity in milliseconds."
      },
      {
        tag: "PQC // 03",
        title: "Post-Quantum Threshold Signatures",
        desc: "Lattice-based distributed key generation and signature aggregation resistant to quantum cryptanalysis."
      },
      {
        tag: "VER // 04",
        title: "Deterministic Fault Simulation",
        desc: "Reproducible discrete-event fuzzers uncovering race conditions in multi-region consensus engines."
      }
    ],

    news: [
      { date: "2026.11", tag: "PAPER", text: "Accepted at Symposium on Operating Principles: 'Verifiable Checkpoint Compression for Edge Quorums'." },
      { date: "2026.08", tag: "GRANT", text: "Awarded 4-year National Cyber-Resilience Consortium research grant." },
      { date: "2026.05", tag: "LAB", text: "Two doctoral candidates successfully defended theses on lattice threshold signatures." },
      { date: "2026.02", tag: "CODE", text: "Released ChronoSim v2.1 open-source BFT packet-adversary simulator." }
    ],

    publications: [
      {
        id: "c-pub-1",
        title: "Verifiable Checkpoint Compression for Resource-Constrained Edge Quorums",
        authors: "Menon, A., Verma, K., & Subramanian, R.",
        venue: "Symposium on Operating Principles (SOP)",
        year: 2026,
        type: "Conference",
        tags: ["Consensus", "Zero-Knowledge", "Edge"],
        citations: 48,
        doi: "10.0000/sop.2026.104",
        abstract:
          "Presents a folding-based state commitment scheme reducing synchronization payloads by 84% for intermittent edge validators while preserving Byzantine safety."
      },
      {
        id: "c-pub-2",
        title: "LatticeQuorum: Post-Quantum Threshold Signatures with Sub-Second Aggregation",
        authors: "Menon, A., & Kulkarni, N.",
        venue: "Journal of Cryptographic Systems",
        year: 2025,
        type: "Journal",
        tags: ["Post-Quantum", "Cryptography"],
        citations: 132,
        doi: "10.0000/jcs.2025.041",
        abstract:
          "Introduces rejection-free partial signature aggregation over structured lattices, achieving 3.4x higher throughput across 128-node geo-distributed clusters."
      },
      {
        id: "c-pub-3",
        title: "ChronoFuzz: Deterministic Schedule Exploration for Asynchronous BFT Implementations",
        authors: "Menon, A., Das, P., & Roy, T.",
        venue: "International Conference on Networked Systems",
        year: 2025,
        type: "Conference",
        tags: ["Testing", "Consensus"],
        citations: 95,
        doi: "10.0000/icns.2025.219",
        abstract:
          "Demonstrates controlled event-interleaving fuzzing that uncovered 11 previously unknown liveness deadlocks across four open-source consensus libraries."
      },
      {
        id: "c-pub-4",
        title: "Auditable Geo-Replication Without Global Clock Assumptions",
        authors: "Menon, A.",
        venue: "Transactions on Distributed Computing",
        year: 2024,
        type: "Journal",
        tags: ["Replication", "Consensus"],
        citations: 214,
        doi: "10.0000/tdc.2024.088",
        abstract:
          "Formalizes hybrid vector-attestation logs enabling clients to verify linearizable reads across cloud zones without hardware GPS synchronization."
      },
      {
        id: "c-pub-5",
        title: "Succinct Proof Markets: Latency-Fair Batching for Rollup Provers",
        authors: "Menon, A., & Patel, D.",
        venue: "Financial Cryptography & Systems Workshop",
        year: 2024,
        type: "Conference",
        tags: ["Zero-Knowledge", "Cryptography"],
        citations: 168,
        doi: "10.0000/fcsw.2024.017",
        abstract:
          "Models decentralized proof-generation auctions and designs an incentive-compatible batching scheduler cutting tail confirmation latency by 42%."
      },
      {
        id: "c-pub-6",
        title: "Partition-Resilient Microgrid Telemetry via Lightweight Gossip Proofs",
        authors: "Menon, A., & Iyer, V.",
        venue: "Cyber-Physical Systems Letters",
        year: 2023,
        type: "Journal",
        tags: ["Edge", "Replication"],
        citations: 289,
        doi: "10.0000/cpsl.2023.063",
        abstract:
          "Evaluates cryptographic accumulator gossip on solar-battery inverter networks experiencing recurring wireless drop-outs."
      },
      {
        id: "c-pub-7",
        title: "Formalizing View-Change Safety Under Bounded Clock Drift",
        authors: "Menon, A.",
        venue: "Handbook of Modern Fault-Tolerant Computing (Sample)",
        year: 2022,
        type: "Book Chapter",
        tags: ["Consensus", "Testing"],
        citations: 340,
        doi: "10.0000/hmfc.2022.005",
        abstract:
          "Provides machine-checked TLA+ invariants and intuitive geometric proofs explaining pacemaker synchrony assumptions."
      },
      {
        id: "c-pub-8",
        title: "Zero-Downtime Quorum Reconfiguration for Multi-Tenant Key Stores",
        authors: "Menon, A., & Sen, R.",
        venue: "Cloud Engineering Symposium",
        year: 2021,
        type: "Conference",
        tags: ["Replication", "Testing"],
        citations: 412,
        doi: "10.0000/ces.2021.112",
        abstract:
          "Eliminates tail-latency spikes during dynamic shard membership changes using dual-epoch commitment pipelining."
      },
      {
        id: "c-pub-9",
        title: "Linear-Communication Leader Election in Adversarial Networks",
        authors: "Menon, A.",
        venue: "ACM/IEEE Distributed Algorithms Review (Sample)",
        year: 2019,
        type: "Journal",
        tags: ["Consensus", "Cryptography"],
        citations: 590,
        doi: "10.0000/dar.2019.002",
        abstract:
          "Shows how threshold verifiable random functions compress O(n^2) election overhead into linear message complexity."
      }
    ],

    projects: [
      {
        title: "ChronoSim: Adversarial BFT Fault Engine",
        category: "Open Source",
        period: "2023 – Present",
        grant: "National Cyber-Resilience Fund (Sample)",
        summary: "Deterministic discrete-event simulator reproducing network partitions, clock skew, and Byzantine equivocation in Rust/C++.",
        metrics: "1.9k GitHub Stars (Sample) · 6 Universities"
      },
      {
        title: "LatticeQuorum Threshold Library",
        category: "Protocol",
        period: "2024 – 2026",
        grant: "Quantum-Safe Computing Initiative (Sample)",
        summary: "Post-quantum distributed key generation and compact signature aggregation middleware for federated validators.",
        metrics: "RFC Draft Submitted · 3.4x Speedup"
      },
      {
        title: "GridProof Rural Microgrid Ledger",
        category: "Systems",
        period: "2022 – 2025",
        grant: "Clean Energy Digital Commons (Sample)",
        summary: "Tamper-evident meter attestation protocol deployed on low-power ARM edge gateways.",
        metrics: "14 Pilot Microgrids · 99.94% Audit Integrity"
      },
      {
        title: "ZK-Audit Cloud Storage Proxy",
        category: "Protocol",
        period: "2021 – 2024",
        grant: "University Systems Seed Grant",
        summary: "Drop-in cryptographic proof wrapper verifying remote object store retention without downloading payloads.",
        metrics: "Sub-12ms Proof Verification"
      }
    ],

    courses: [
      { code: "CS 304", title: "Operating Systems & Concurrency", level: "UG", term: "Autumn", credits: 4, desc: "Kernel scheduling, lock-free data structures, memory models, and crash consistency." },
      { code: "CS 422", title: "Distributed Systems Engineering", level: "UG", term: "Spring", credits: 4, desc: "Logical clocks, Raft/Paxos replication, sharding, and building fault-tolerant storage projects." },
      { code: "CS 615", title: "Applied Cryptography & Zero-Knowledge", level: "PG", term: "Autumn", credits: 4, desc: "Commitment schemes, SNARKs/STARKs, threshold signatures, and post-quantum primitives." },
      { code: "CS 708", title: "Seminar on Formal Protocol Verification", level: "PhD", term: "Spring", credits: 3, desc: "TLA+ specifications, liveness proofs, and reading landmark consensus literature." },
      { code: "CS 540", title: "Secure Cloud Infrastructure", level: "PG", term: "Spring", credits: 3, desc: "Trusted execution environments, verifiable builds, and multi-region key management." }
    ],

    students: [
      { name: "Karan Verma (Fictional)", degree: "Ph.D.", status: "Active", topic: "Folding-based checkpoint proofs for mobile light clients" },
      { name: "Niharika Kulkarni (Fictional)", degree: "Ph.D.", status: "Active", topic: "Post-quantum threshold signatures in asynchronous networks" },
      { name: "Tanmay Roy (Fictional)", degree: "Ph.D.", status: "Graduated (2025)", topic: "Deterministic fuzzing of BFT state machines" },
      { name: "Shreya Deshmukh (Fictional)", degree: "M.Tech", status: "Active", topic: "Verifiable append-only logs for edge telemetry" },
      { name: "Aditya Joshi (Fictional)", degree: "B.Tech Honors", status: "Graduated (2026)", topic: "Lock-free mempool batching visualizer" }
    ],

    awards: [
      { year: "2025", title: "Young Systems Scientist Medal", org: "Computing Research Council (Placeholder)", note: "For contributions to verifiable BFT protocols" },
      { year: "2024", title: "Best Paper Award — Networked Systems", org: "ICNS Program Committee (Placeholder)", note: "ChronoFuzz deterministic schedule fuzzer" },
      { year: "2022", title: "Excellence in Undergraduate Teaching", org: "University Name", note: "CS 422 Distributed Systems lab redesign" },
      { year: "2019", title: "Doctoral Dissertation Honor", org: "Central Research Institute (Placeholder)", note: "Linear-communication view synchronization" }
    ],

    patents: [
      { number: "IN-2025-04128", title: "Method for Folding-Verified Edge Consensus Checkpoints", status: "Granted", year: "2025" },
      { number: "IN-2024-01903", title: "Hybrid Clock-Free Attestation Pipeline for Cloud Replicas", status: "Published", year: "2024" },
      { number: "IN-2022-08741", title: "Low-Power Accumulator Gossip Protocol for Microgrid Inverters", status: "Granted", year: "2022" }
    ],

    talks: [
      { date: "2026.10", title: "Why Consensus Needs Cryptographic Memory", venue: "Global Systems Summit (Sample)", role: "Keynote" },
      { date: "2026.06", title: "Fuzzing the Asynchronous Adversary", venue: "Cloud Verification Colloquium (Sample)", role: "Invited Talk" },
      { date: "2025.12", title: "Transitioning Distributed Ledgers to Lattice Thresholds", venue: "Winter Cryptography School (Sample)", role: "Tutorial" },
      { date: "2025.09", title: "Teaching Raft & Paxos Through Interactive Fault Injection", venue: "CS Education Workshop (Sample)", role: "Panel" }
    ],

    testimonials: [
      { quote: "Dr. Menon's CS 422 lab turned abstract consensus diagrams into running, crash-tested distributed engines. Best systems course I took.", author: "Aditya Joshi (Fictional)", role: "B.Tech Honors Alumnus" },
      { quote: "Our joint work on lattice threshold signatures benefitted enormously from his knack for spotting subtle liveness edge cases early.", author: "Prof. S. Ramanathan (Fictional)", role: "Collaborator, Cryptography Group" },
      { quote: "A supportive advisor who expects clean proofs and runnable benchmarks in equal measure.", author: "Tanmay Roy (Fictional)", role: "Ph.D. Alumnus, Class of 2025" }
    ],

    faqs: [
      { q: "What background helps most when applying to your Ph.D. or M.Tech group?", a: "Strong comfort with systems programming (Rust, Go, or C++), operating systems fundamentals, and enthusiasm for reading formal protocol specs." },
      { q: "Do you offer summer research internships for external undergraduates?", a: "Yes, we host 2–3 summer interns annually on ChronoSim and GridProof modules. Send a brief GitHub/project portfolio in February." },
      { q: "Can students contribute to open-source lab repositories before enrolling?", a: "Absolutely—our ChronoSim starter issues are documented specifically for prospective students exploring BFT testing." },
      { q: "How do I schedule an independent study in Cryptography or Systems?", a: "Book an office-hours slot via the Contact scheduler below with a 2-paragraph proposal." }
    ],

    officeHoursSlots: [
      { day: "Mon · 21 Dec", slots: ["16:00", "16:30", "17:15"] },
      { day: "Wed · 23 Dec", slots: ["16:00", "16:45", "17:30"] },
      { day: "Mon · 28 Dec", slots: ["16:15", "17:00", "17:45"] }
    ],

    gallery: [
      {
        title: "Diagram 01 · Byzantine Quorum Ring Topology",
        category: "Protocol Architecture",
        caption: "Visual trace of threshold signature aggregation across 7 asynchronous validator nodes.",
        alt: "Technical SVG diagram showing interconnected circular consensus nodes on a dark Swiss grid.",
        src: sysSvg("#111319", "#252936", "#ff5a36", (acc, grd) => `
          <g stroke="${grd}" stroke-width="1.5" fill="none">
            <circle cx="400" cy="250" r="155" stroke="${acc}" stroke-opacity="0.45" stroke-dasharray="6 4"/>
            <line x1="400" y1="95" x2="534" y2="173" stroke="${acc}" stroke-width="2"/>
            <line x1="534" y1="173" x2="534" y2="327" stroke="${acc}" stroke-width="2"/>
            <line x1="534" y1="327" x2="400" y2="405" stroke="${acc}" stroke-width="2"/>
            <line x1="400" y1="405" x2="266" y2="327" stroke="#f3f1ec" stroke-opacity="0.45"/>
            <line x1="266" y1="327" x2="266" y2="173" stroke="#f3f1ec" stroke-opacity="0.45"/>
            <line x1="266" y1="173" x2="400" y2="95" stroke="${acc}" stroke-width="2"/>
            <line x1="400" y1="95" x2="400" y2="405" stroke="${acc}" stroke-opacity="0.35"/>
            <line x1="266" y1="173" x2="534" y2="327" stroke="${acc}" stroke-opacity="0.35"/>
          </g>
          ${[[400,95],[534,173],[534,327],[400,405],[266,327],[266,173],[400,250]].map(([x,y],i)=>`
            <circle cx="${x}" cy="${y}" r="${i===6?22:15}" fill="#14161c" stroke="${i===6||i<3?acc:'#f3f1ec'}" stroke-width="2.5"/>
          `).join("")}
          <text x="36" y="46" font-family="monospace" font-size="14" fill="#f3f1ec">FIG 01 // THRESHOLD QUORUM TOPOLOGY</text>
        `)
      },
      {
        title: "Diagram 02 · Recursive Checkpoint Folding Pipeline",
        category: "Zero-Knowledge",
        caption: "Compressing multi-epoch Merkle state transitions into constant-size verification commitments.",
        alt: "SVG pipeline diagram illustrating parallel state blocks folding into a single cryptographic proof.",
        src: sysSvg("#111319", "#252936", "#00d1c4", (acc) => `
          <g fill="none" stroke-width="2">
            ${[110, 210, 310, 410].map((x) => `<rect x="${x}" y="110" width="68" height="46" stroke="#f3f1ec" fill="#181b24"/>`).join("")}
            <rect x="210" y="225" width="120" height="52" stroke="${acc}" fill="#181b24"/>
            <rect x="410" y="225" width="120" height="52" stroke="${acc}" fill="#181b24"/>
            <rect x="315" y="348" width="170" height="58" stroke="${acc}" fill="${acc}" fill-opacity="0.16"/>
            <path d="M144,156 L250,225 M244,156 L285,225 M344,156 L445,225 M444,156 L485,225 M270,277 L375,348 M470,277 L425,348" stroke="${acc}"/>
          </g>
          <text x="36" y="46" font-family="monospace" font-size="14" fill="#f3f1ec">FIG 02 // STATE CHECKPOINT FOLDING</text>
        `)
      },
      {
        title: "Diagram 03 · Deterministic Fault-Injection Trace",
        category: "Simulation",
        caption: "ChronoSim timeline capturing partition healing and leaderless view synchronization.",
        alt: "SVG swimlane packet trace showing network partition recovery across four timeline tracks.",
        src: sysSvg("#111319", "#252936", "#9be028", (acc) => `
          <g font-family="monospace" font-size="12" fill="#9da4b3">
            ${[130, 200, 270, 340].map((y, idx) => `
              <line x1="90" y1="${y}" x2="720" y2="${y}" stroke="#2f3545" stroke-width="2"/>
              <text x="36" y="${y + 4}">N0${idx + 1}</text>
            `).join("")}
            <rect x="330" y="105" width="130" height="260" fill="${acc}" fill-opacity="0.08" stroke="${acc}" stroke-dasharray="5 4"/>
            <path d="M150,130 L240,200 L290,270 M490,200 L590,130 M520,270 L640,340" stroke="${acc}" stroke-width="2.5" fill="none"/>
            <circle cx="150" cy="130" r="6" fill="${acc}"/><circle cx="590" cy="130" r="6" fill="${acc}"/>
          </g>
          <text x="36" y="46" font-family="monospace" font-size="14" fill="#f3f1ec">FIG 03 // DETERMINISTIC SCHEDULE TRACE</text>
        `)
      },
      {
        title: "Diagram 04 · Edge Microgrid Attestation Mesh",
        category: "Systems",
        caption: "Solar-storage telemetry nodes gossiping cryptographic accumulators across wireless hops.",
        alt: "SVG mesh diagram depicting clustered edge microgrid nodes with telemetry links.",
        src: sysSvg("#111319", "#252936", "#a78bfa", (acc) => `
          <g stroke="${acc}" stroke-width="2" fill="none">
            <polygon points="400,105 565,205 505,380 295,380 235,205" stroke-opacity="0.6"/>
            <line x1="400" y1="105" x2="505" y2="380" stroke-opacity="0.35"/>
            <line x1="235" y1="205" x2="565" y2="205" stroke-opacity="0.35"/>
            <circle cx="400" cy="245" r="46" fill="${acc}" fill-opacity="0.16"/>
            ${[[400,105],[565,205],[505,380],[295,380],[235,205]].map(([x,y]) => `<rect x="${x-14}" y="${y-14}" width="28" height="28" fill="#14161c" stroke="#f3f1ec"/>`).join("")}
          </g>
          <text x="36" y="46" font-family="monospace" font-size="14" fill="#f3f1ec">FIG 04 // MICROGRID ATTESTATION MESH</text>
        `)
      }
    ]
  };
})();
