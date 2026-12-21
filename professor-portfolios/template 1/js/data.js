/**
 * ==========================================================================
 * TEMPLATE 1 — EDITORIAL BROADSHEET PORTFOLIO DATA
 * ==========================================================================
 * Edit ONLY this file to customize the professor's profile, publications,
 * courses, projects, awards, gallery items, and active features.
 * All data below is fictional placeholder content.
 */

(function () {
  function svgPlate(bg, fg, accent, motifFn) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 520" role="img">
      <rect width="800" height="520" fill="${bg}"/>
      <rect x="24" y="24" width="752" height="472" fill="none" stroke="${fg}" stroke-opacity="0.22" stroke-width="1.5"/>
      <rect x="34" y="34" width="732" height="452" fill="none" stroke="${fg}" stroke-opacity="0.12" stroke-width="1"/>
      ${motifFn(fg, accent)}
    </svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  window.BROADSHEET_DATA = {
    /**
     * Toggle individual sections or interactive widgets on/off.
     */
    features: {
      darkModeToggle: true,
      accentPicker: true,
      readingMode: true,
      textSizeControls: true,
      draggableMarginNote: true,
      publicationsChart: true,
      officeHoursWidget: true,
      testimonialsCarousel: true,
      faqAccordion: true,
      galleryLightbox: true,
      keyboardShortcuts: true,
      scrollAnimations: true
    },

    profile: {
      initials: "KN",
      honorificTitle: "Prof. Kavita Narayanan",
      role: "Professor of Environmental Humanities & Climate History",
      department: "Department of Humanities & Social Sciences",
      institution: "University Name",
      editionTag: "Monograph Series · Folio XIV · Academic Dossier",
      tagline:
        "Tracing long-run ecological memory, agrarian water commons, and archival climate narratives across South Asian river basins.",
      rotatingThemes: [
        "Monsoon Hydro-Histories",
        "Agrarian Commons & Archive",
        "Dendro-Climate Narratives",
        "Urban Ecological Memory"
      ],
      email: "kavita.narayanan@example.com",
      phone: "+91 00000 00000",
      office: "Room 312, Humanities Quadrangle, University Name",
      officeHoursNote: "Tuesdays & Thursdays, 15:00 – 17:00 IST (or by slot reservation)",
      bioLead:
        "My scholarship bridges historical archival methodology with environmental science, examining how pre-industrial and twentieth-century communities documented droughts, sediment shifts, and shared irrigation infrastructure.",
      bioParagraphs: [
        "Trained as both a social historian and spatial humanist, I direct the Ecological Archive Studio at University Name. Our work digitizes vernacular tank-irrigation ledgers, municipal rainfall registers, and oral ecological histories to build open-access longitudinal climate timelines.",
        "Beyond monograph writing, I advise doctoral candidates in environmental history, curate public exhibition folios, and collaborate with hydrologists on interpretive policy frameworks."
      ],
      stats: [
        { id: "pubs", label: "Peer-Reviewed Works", value: 42, suffix: "" },
        { id: "cites", label: "Scholarly Citations", value: 1840, suffix: "+" },
        { id: "students", label: "Scholars Mentored", value: 26, suffix: "" },
        { id: "years", label: "Years in Academia", value: 17, suffix: "" }
      ]
    },

    timeline: [
      {
        id: "tl-1",
        period: "2021 – Present",
        kind: "Experience",
        title: "Professor & Chair, Ecological Archive Studio",
        place: "University Name",
        summary: "Directing interdisciplinary climate-history grants and doctoral fellowships.",
        details:
          "Lead investigator on three multi-year archival digitization initiatives covering 140 years of regional watershed records; supervise 8 doctoral and 6 master's researchers."
      },
      {
        id: "tl-2",
        period: "2016 – 2021",
        kind: "Experience",
        title: "Associate Professor of Environmental History",
        place: "University Name",
        summary: "Established the undergraduate seminar sequence in Climate & Society.",
        details:
          "Authored two peer-reviewed monographs, chaired the Curriculum Renewal Committee, and launched the open digital herbarium portal."
      },
      {
        id: "tl-3",
        period: "2011 – 2016",
        kind: "Experience",
        title: "Assistant Professor, Modern Agrarian Studies",
        place: "State College of Arts & Sciences (Placeholder)",
        summary: "Taught historiography, archival field methods, and agrarian ecology.",
        details:
          "Completed multi-archive fieldwork across regional revenue collectorates and received the Early-Career Monograph Prize."
      },
      {
        id: "tl-4",
        period: "2006 – 2011",
        kind: "Education",
        title: "Ph.D. in Environmental History",
        place: "Institute for Advanced Humanities (Placeholder)",
        summary: "Dissertation on 19th-century canal governance and drought relief.",
        details:
          "Advisor: Prof. R. Subramanian (Fictional). Awarded University Gold Medal for Archival Synthesis."
      },
      {
        id: "tl-5",
        period: "2004 – 2006",
        kind: "Education",
        title: "M.A. in Historical Studies & Cartography",
        place: "Metropolitan University (Placeholder)",
        summary: "Specialized in historical GIS and vernacular manuscripts.",
        details:
          "Thesis mapped shifts in flood-plain settlements using comparative cadastral surveys."
      }
    ],

    researchInterests: [
      {
        code: "R-01",
        title: "Vernacular Hydro-Archives",
        description:
          "Recovering pre-digital village tank ledgers, stone sluice inscriptions, and community water-sharing charters."
      },
      {
        code: "R-02",
        title: "Historical Climatology & Storytelling",
        description:
          "Triangulating tree-ring chronologies and colonial meteorological logs with literary drought memoirs."
      },
      {
        code: "R-03",
        title: "Spatial Humanities & Digital Atlas",
        description:
          "Building open web cartographies that visualize river meanderings, wetland loss, and commons stewardship."
      },
      {
        code: "R-04",
        title: "Slow-Onset Ecological Ethics",
        description:
          "Philosophical inquiry into intergenerational responsibility, soil fatigue, and agrarian resilience."
      }
    ],

    news: [
      {
        date: "Nov 2026",
        tag: "Book Release",
        title: "Paperback edition of 'Monsoon Ledgers' released by Academic Press (Sample)",
        summary: "Includes a new afterword on community flood-plain archives."
      },
      {
        date: "Sep 2026",
        tag: "Fellowship",
        title: "Ecological Archive Studio awarded 3-Year National Heritage Grant",
        summary: "Supports two new doctoral fellows and open GIS digitization."
      },
      {
        date: "Jul 2026",
        tag: "Symposium",
        title: "Delivered opening keynote at the Global Environmental Memory Colloquium",
        summary: "Presented preliminary maps from the Upper Basin Atlas."
      }
    ],

    publications: [
      {
        id: "pub-1",
        title: "Stone Sluices and Paper Ledgers: Governing Monsoon Tanks in Deccan Villages, 1840–1920",
        authors: "Narayanan, K., & Rao, S.",
        venue: "Journal of Historical Ecology & Commons",
        year: 2026,
        type: "Journal",
        tags: ["Hydro-Archives", "Commons", "19th Century"],
        citations: 64,
        doi: "10.0000/jhec.2026.014",
        abstract:
          "Examines 38 surviving village water-management ledgers alongside revenue surveys to show how collective maintenance labor adapted across consecutive El Nino drought cycles."
      },
      {
        id: "pub-2",
        title: "Reading Tree Rings Alongside Poetry: Cross-Validating 18th-Century Drought Narratives",
        authors: "Narayanan, K.",
        venue: "Environmental Humanities Review",
        year: 2025,
        type: "Journal",
        tags: ["Climatology", "Dendrochronology", "Method"],
        citations: 118,
        doi: "10.0000/ehr.2025.209",
        abstract:
          "Proposes a mixed-method framework pairing teak growth-anomaly series with seasonal vernacular chronicles, demonstrating strong alignment during multi-year monsoon failures."
      },
      {
        id: "pub-3",
        title: "Cartographies of Silt: Remapping Estuarine Commons After Coastal Embankments",
        authors: "Narayanan, K., Iyer, P., & Thomas, M.",
        venue: "Proceedings of the Spatial Humanities Congress",
        year: 2025,
        type: "Conference",
        tags: ["Spatial GIS", "Estuaries", "Commons"],
        citations: 41,
        doi: "10.0000/shc.2025.087",
        abstract:
          "Introduces an open-source cadastral overlay pipeline aligning 1890 bathymetric charts with contemporary satellite wetland boundaries."
      },
      {
        id: "pub-4",
        title: "The Archival Heatwave: Municipal Health Registers as Climate Proxies",
        authors: "Narayanan, K., & Kulkarni, A.",
        venue: "Climate & Society Quarterly",
        year: 2024,
        type: "Journal",
        tags: ["Climatology", "Urban Ecology", "Method"],
        citations: 149,
        doi: "10.0000/csq.2024.412",
        abstract:
          "Analyzes daily municipal shade-temperature notes and dispensary admissions between 1902 and 1958 to reconstruct urban heat-island intensification."
      },
      {
        id: "pub-5",
        title: "Seed Banks of Memory: Botanical Herbaria in Post-Famine Agricultural Reform",
        authors: "Narayanan, K.",
        venue: "Cambridge Companion to South Asian Ecology (Sample)",
        year: 2023,
        type: "Book Chapter",
        tags: ["Botany", "Agrarian", "19th Century"],
        citations: 87,
        doi: "10.0000/ccse.2023.009",
        abstract:
          "Traces the circulation of drought-tolerant millet specimens preserved in regional botanical collections and experimental farm notebooks."
      },
      {
        id: "pub-6",
        title: "Translating Rain Gauges: Calibration Disputes in Early Meteorological Stations",
        authors: "Narayanan, K.",
        venue: "Annals of Science & Environment",
        year: 2022,
        type: "Journal",
        tags: ["Climatology", "Hydro-Archives", "Method"],
        citations: 176,
        doi: "10.0000/ase.2022.118",
        abstract:
          "Uncovers archival debates over funnel placement, gauge height, and observer discipline that shaped early national rainfall baseline averages."
      },
      {
        id: "pub-7",
        title: "Digital Monograph Workflows for Vernacular Palm-Leaf Ecological Records",
        authors: "Narayanan, K., & Bose, D.",
        venue: "International Conference on Digital Archives",
        year: 2022,
        type: "Conference",
        tags: ["Spatial GIS", "Hydro-Archives"],
        citations: 53,
        doi: "10.0000/icda.2022.033",
        abstract:
          "Details TEI-XML encoding conventions and provenance metadata schemas designed for multilingual water-sharing palm-leaf manuscripts."
      },
      {
        id: "pub-8",
        title: "Slow Siltation and Public Memory in Peri-Urban Wetlands",
        authors: "Narayanan, K.",
        venue: "Urban Commons & Ecology",
        year: 2020,
        type: "Journal",
        tags: ["Urban Ecology", "Commons", "Estuaries"],
        citations: 215,
        doi: "10.0000/uce.2020.077",
        abstract:
          "Combines oral interviews with three generations of fisherfolk and municipal zoning archives to examine incremental encroachment on seasonal flood buffers."
      },
      {
        id: "pub-9",
        title: "Pedagogies of Field Archiving: Teaching Climate History Outdoors",
        authors: "Narayanan, K., & Menon, L.",
        venue: "Journal of Higher Humanities Pedagogy",
        year: 2019,
        type: "Journal",
        tags: ["Method", "Urban Ecology"],
        citations: 92,
        doi: "10.0000/jhhp.2019.044",
        abstract:
          "Reflects on five semesters of site-based seminar modules where undergraduate students pair watershed transects with archival folio transcription."
      }
    ],

    projects: [
      {
        title: "The Upper Basin Historical Water Atlas",
        status: "Ongoing",
        period: "2024 – 2027",
        funder: "National Humanities Foundation (Sample)",
        role: "Principal Investigator",
        summary:
          "Open-access spatial portal georeferencing 1,200 pre-1950 irrigation tanks, sluice gates, and monsoon gauges.",
        tags: ["Spatial GIS", "Open Data"]
      },
      {
        title: "Voices of the Estuary: Oral Ecology Corpus",
        status: "Ongoing",
        period: "2025 – 2027",
        funder: "University Research Board (Sample)",
        role: "Co-Director",
        summary:
          "Bilingual audio-transcript collection preserving seasonal tidal and fisheries vocabulary across 18 coastal settlements.",
        tags: ["Oral History", "Estuaries"]
      },
      {
        title: "Colonial Rainfall Calibration Ledger",
        status: "Completed",
        period: "2020 – 2023",
        funder: "Climate Heritage Consortium (Sample)",
        role: "Lead Investigator",
        summary:
          "Digitized 45,000 handwritten daily precipitation entries and published standardized metadata correction tables.",
        tags: ["Climatology", "Digitization"]
      },
      {
        title: "Vernacular Seed Herbarium Index",
        status: "Completed",
        period: "2018 – 2021",
        funder: "Civic Ecology Trust (Sample)",
        role: "Principal Investigator",
        summary:
          "Cataloged historical millet and dryland pulse cultivation records across four regional agricultural archives.",
        tags: ["Botany", "Agrarian"]
      }
    ],

    courses: [
      {
        code: "HUM 214",
        title: "Reading the Anthropocene: Global Climate Histories",
        level: "Undergraduate",
        term: "Autumn",
        credits: 4,
        summary:
          "Survey of human-environment transformations from Little Ice Age famines to contemporary fossil-fuel transitions."
      },
      {
        code: "HUM 342",
        title: "Water, Power & the Archive",
        level: "Undergraduate",
        term: "Spring",
        credits: 4,
        summary:
          "Field-integrated seminar examining dams, stepwells, municipal waterworks, and contested river treaties."
      },
      {
        code: "HUM 508",
        title: "Spatial Humanities & Historical Cartography",
        level: "Graduate",
        term: "Autumn",
        credits: 4,
        summary:
          "Hands-on studio translating archival maps, travelogues, and cadastral ledgers into reproducible GIS layers."
      },
      {
        code: "HUM 610",
        title: "Ecological Epistemologies & Method",
        level: "Doctoral Seminar",
        term: "Spring",
        credits: 3,
        summary:
          "Close reading of interdisciplinary theory linking environmental history, STS, and multispecies ethnography."
      },
      {
        code: "HUM 531",
        title: "Curating Public Environmental Exhibitions",
        level: "Graduate",
        term: "Spring",
        credits: 3,
        summary:
          "Practicum guiding students from archival folio research to museum-grade interpretive broadsheets and web exhibits."
      }
    ],

    awards: [
      {
        year: "2025",
        title: "Distinguished Monograph Medal in Ecological Studies",
        body: "Society for Historical Ecology (Placeholder)",
        category: "Research"
      },
      {
        year: "2023",
        title: "University Excellence in Doctoral Mentorship Award",
        body: "University Name",
        category: "Mentorship"
      },
      {
        year: "2021",
        title: "Open Digital Archive Innovation Citation",
        body: "International Spatial Humanities Forum (Placeholder)",
        category: "Digital Humanities"
      },
      {
        year: "2018",
        title: "Dean's Teaching Innovation Fellowship",
        body: "University Name",
        category: "Teaching"
      }
    ],

    patents: [
      {
        number: "REG-DH-2025-019",
        title: "Multi-Epoch Cadastral Map Alignment & Confidence Overlay Schema",
        status: "Registered Open Standard",
        year: "2025",
        summary: "Standardized uncertainty scoring for historical parcel boundaries warped onto modern coordinate systems."
      },
      {
        number: "REG-DH-2023-084",
        title: "Multilingual Hydro-Toponym Gazetteer Indexer",
        status: "Granted Software Copyright",
        year: "2023",
        summary: "Phonetic normalization engine reconciling historical spellings of tanks, rivers, and revenue villages."
      },
      {
        number: "REG-DH-2021-042",
        title: "Acid-Free Portable Archival Folio Illumination Frame",
        status: "Design Patent Filed",
        year: "2021",
        summary: "Low-heat raking-light cradle designed for non-destructive field photography of fragile manuscripts."
      }
    ],

    students: [
      {
        name: "Ananya Verma (Fictional)",
        degree: "Ph.D.",
        status: "Ongoing",
        year: "2023–",
        topic: "Salt Pans, Tidal Commons, and Coastal Cartography, 1870–1960"
      },
      {
        name: "Rohan Kulkarni (Fictional)",
        degree: "Ph.D.",
        status: "Ongoing",
        year: "2022–",
        topic: "Timber Depots and Monsoon Forestry in Western Watersheds"
      },
      {
        name: "Neha Chatterjee (Fictional)",
        degree: "Ph.D.",
        status: "Graduated",
        year: "2024",
        topic: "Urban Tank Reclamation & Municipal Sanitation Debates (Now Asst. Prof., Placeholder Univ.)"
      },
      {
        name: "Siddharth Nair (Fictional)",
        degree: "M.A. Thesis",
        status: "Graduated",
        year: "2025",
        topic: "Digitizing 1920s District Agricultural Gazetteers into Linked Open Data"
      },
      {
        name: "Fatima Sheikh (Fictional)",
        degree: "M.A. Thesis",
        status: "Ongoing",
        year: "2025–",
        topic: "Stepwell Architecture as Seasonal Micro-Climate Infrastructure"
      }
    ],

    talks: [
      {
        date: "Oct 2026",
        type: "Keynote",
        title: "When Rain Becomes an Archive: Listening to Vernacular Climate Records",
        event: "Annual Environmental Humanities Summit (Sample)",
        location: "Bengaluru (Sample)"
      },
      {
        date: "May 2026",
        type: "Invited Lecture",
        title: "Designing Slow Digital Portals for Fragile Historical Water Maps",
        event: "Center for Spatial Research Colloquium (Sample)",
        location: "New Delhi (Sample)"
      },
      {
        date: "Jan 2026",
        type: "Workshop",
        title: "Archival Field Methods for Interdisciplinary Climate Scholars",
        event: "Winter School on Humanities & Ecology (Sample)",
        location: "Pune (Sample)"
      },
      {
        date: "Sep 2025",
        type: "Panel",
        title: "Ethics of Community Stewardship in Open Heritage Datasets",
        event: "Global Commons Symposium (Sample)",
        location: "Online"
      }
    ],

    testimonials: [
      {
        quote:
          "Prof. Narayanan's seminar completely reshaped how our ecology lab treats historical baselines—every soil core now speaks to an archival folio.",
        author: "Dr. Arvind Krishnan (Fictional)",
        role: "Research Collaborator, Earth Sciences"
      },
      {
        quote:
          "Her meticulous margin comments and generous mentoring helped me turn messy vernacular field notes into a publishable doctoral monograph.",
        author: "Neha Chatterjee (Fictional)",
        role: "Alumna, Ph.D. Cohort 2024"
      },
      {
        quote:
          "Few scholars bridge rigorous primary-source historiography and accessible digital storytelling with such clarity and warmth.",
        author: "Prof. Elena Vasquez (Fictional)",
        role: "Visiting Fellow, Comparative Humanities"
      }
    ],

    faqs: [
      {
        q: "Are you accepting new Ph.D. or M.A. thesis advisees for the upcoming cycle?",
        a: "Yes. I typically mentor 1–2 incoming doctoral scholars per year whose interests align with historical climatology, water commons, or spatial humanities. Please send a 1-page research statement and writing sample via the contact desk."
      },
      {
        q: "Do I need prior GIS programming experience to join the Ecological Archive Studio?",
        a: "Not for foundational archival tracks. Undergraduate and master's assistants receive structured training in archival transcription, metadata standards, and QGIS mapping during their first semester."
      },
      {
        q: "Can students from engineering or natural sciences audit your humanities seminars?",
        a: "Warmly welcomed. Nearly a third of HUM 342 and HUM 508 participants come from civil engineering, hydrology, and computer science."
      },
      {
        q: "How can I request digitized datasets or syllabi for non-commercial teaching?",
        a: "All public folio tables and seminar reading packets are released under open educational licenses; reach out via the Correspondence form with your course details."
      }
    ],

    officeHoursSlots: [
      { day: "Tue · 22 Dec", slots: ["15:00", "15:30", "16:15"] },
      { day: "Thu · 24 Dec", slots: ["15:00", "16:00", "16:30"] },
      { day: "Tue · 29 Dec", slots: ["15:15", "16:00", "16:45"] }
    ],

    gallery: [
      {
        id: "plate-1",
        title: "Plate I · Isohyet Contour Study, Monsoon Basin (1884–1934)",
        category: "Cartography",
        caption: "Vector reconstruction of five-decade seasonal rainfall contours across upper catchment stations.",
        alt: "Archival SVG contour map illustration showing rainfall isohyet rings across a watershed.",
        src: svgPlate("#EFEAE0", "#1C1B18", "#9B2226", (fg, acc) => `
          <g stroke="${fg}" fill="none">
            <path d="M90,410 C190,340 270,390 380,290 C490,190 590,230 710,120" stroke-width="2" stroke="${acc}"/>
            <path d="M70,350 C170,290 280,320 400,220 C510,130 610,160 720,85" stroke-width="1.2" stroke-dasharray="6 4"/>
            <path d="M120,450 C240,380 330,420 440,325 C550,230 640,260 735,175" stroke-width="1.2"/>
            <circle cx="240" cy="310" r="88" stroke-opacity="0.35"/>
            <circle cx="240" cy="310" r="52" stroke="${acc}" stroke-opacity="0.65"/>
            <circle cx="520" cy="210" r="115" stroke-opacity="0.28"/>
            <line x1="60" y1="90" x2="740" y2="90" stroke-opacity="0.18"/>
            <line x1="60" y1="260" x2="740" y2="260" stroke-opacity="0.18"/>
            <line x1="60" y1="430" x2="740" y2="430" stroke-opacity="0.18"/>
          </g>
          <text x="64" y="76" font-family="serif" font-size="18" fill="${fg}">FOLIO FIG. 01 — MONSOON ISOHYET RECONSTRUCTION</text>
          <circle cx="380" cy="290" r="6" fill="${acc}"/>
        `)
      },
      {
        id: "plate-2",
        title: "Plate II · Dendro-Climate Growth Ring Chronology",
        category: "Climatology",
        caption: "Concentric anomaly rings cross-referencing dry decades (1782, 1877, 1918) against harvest petitions.",
        alt: "Concentric botanical tree-ring SVG diagram marking historical drought years.",
        src: svgPlate("#F4F1E8", "#1C1B18", "#2D5A3F", (fg, acc) => `
          <g transform="translate(400,265)" fill="none">
            <circle r="185" stroke="${fg}" stroke-width="1.2" stroke-opacity="0.35"/>
            <circle r="158" stroke="${fg}" stroke-width="2" stroke-dasharray="10 4"/>
            <circle r="130" stroke="${acc}" stroke-width="3.5"/>
            <circle r="102" stroke="${fg}" stroke-width="1.2" stroke-opacity="0.5"/>
            <circle r="74" stroke="${acc}" stroke-width="2" stroke-dasharray="5 3"/>
            <circle r="44" stroke="${fg}" stroke-width="1.5"/>
            <circle r="12" fill="${acc}"/>
            <line x1="-220" y1="0" x2="220" y2="0" stroke="${fg}" stroke-opacity="0.22"/>
            <line x1="0" y1="-210" x2="0" y2="210" stroke="${fg}" stroke-opacity="0.22"/>
          </g>
          <text x="64" y="76" font-family="serif" font-size="18" fill="${fg}">FOLIO FIG. 02 — DENDROCHRONOLOGY ANOMALY INDEX</text>
        `)
      },
      {
        id: "plate-3",
        title: "Plate III · Tank-Cascade Hydraulic Schematic",
        category: "Hydro-Archives",
        caption: "Architectural section of linked village tanks transferring overflow across stepped contours.",
        alt: "Architectural elevation SVG illustration of terraced village irrigation tanks and sluice gates.",
        src: svgPlate("#ECE8DC", "#1C1B18", "#264273", (fg, acc) => `
          <g stroke="${fg}" fill="none" stroke-width="1.6">
            <rect x="90" y="150" width="170" height="75" fill="${acc}" fill-opacity="0.14"/>
            <rect x="310" y="235" width="180" height="80" fill="${acc}" fill-opacity="0.18"/>
            <rect x="540" y="325" width="170" height="80" fill="${acc}" fill-opacity="0.24"/>
            <path d="M260,185 L310,245 M490,275 L540,335" stroke="${acc}" stroke-width="2.5" stroke-dasharray="6 4"/>
            <line x1="70" y1="430" x2="730" y2="430" stroke-width="2"/>
          </g>
          <text x="64" y="76" font-family="serif" font-size="18" fill="${fg}">FOLIO FIG. 03 — STEPPED TANK CASCADE SECTION</text>
        `)
      },
      {
        id: "plate-4",
        title: "Plate IV · Dryland Herbarium Specimen Folio",
        category: "Botany",
        caption: "Stylized botanical archival sheet documenting drought-hardy pearl millet cultivars.",
        alt: "Minimalist botanical herbarium plate SVG showing millet stems and catalog grid.",
        src: svgPlate("#F6F3EB", "#1C1B18", "#8A4B08", (fg, acc) => `
          <g stroke="${fg}" fill="none">
            <path d="M400,440 C400,320 390,220 365,120" stroke-width="2.5"/>
            <path d="M400,440 C405,340 430,240 460,145" stroke-width="2"/>
            <ellipse cx="362" cy="140" rx="18" ry="44" transform="rotate(-14 362 140)" fill="${acc}" fill-opacity="0.2" stroke="${acc}" stroke-width="1.8"/>
            <ellipse cx="462" cy="162" rx="15" ry="38" transform="rotate(14 462 162)" fill="${acc}" fill-opacity="0.2" stroke="${acc}" stroke-width="1.8"/>
            <path d="M398,320 Q320,285 280,315" stroke-width="1.5"/>
            <path d="M402,290 Q475,260 520,295" stroke-width="1.5"/>
            <rect x="550" y="345" width="180" height="95" stroke-opacity="0.45"/>
            <line x1="566" y1="375" x2="710" y2="375" stroke-opacity="0.3"/>
            <line x1="566" y1="402" x2="680" y2="402" stroke-opacity="0.3"/>
          </g>
          <text x="64" y="76" font-family="serif" font-size="18" fill="${fg}">FOLIO FIG. 04 — HERBARIUM SPECIMEN SHEET</text>
        `)
      }
    ]
  };
})();
