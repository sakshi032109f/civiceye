const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 4500;

const CIVICEYE_DIR = 'C:\\Users\\ACER\\civiceye';
const LEDGER_PATH = path.join(CIVICEYE_DIR, 'ledger.json');
const OBJECTIONS_PATH = path.join(__dirname, 'public_objections.json');

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/captures', express.static(path.join(CIVICEYE_DIR, 'captures')));

// Active & Recently Handed-Over Road Tenders Open for Public Scrutiny
const PUBLIC_PROJECTS = [
  {
    project_id: 'TND-OD-2026-084',
    road_name: 'NH-16 Service Corridor (Rasulgarh - Palasuni Stretch)',
    ward_zone: 'Bhubaneswar Zone-II (NHAI / State PWD)',
    status: 'RECENTLY COMPLETED (UNDER 5-YR DLP WATCH)',
    contractor: 'Kalinga Infra & Highways Pvt. Ltd. (Class-A Special)',
    budget: 'Rs 1.85 Cr (2.4 km Stretch)',
    selection_basis: 'L1 Lowest Bidder (14.8% below SoR estimate)',
    govt_justification: 'Selected out of 3 technically qualified bidders purely on lowest financial quote (Rs 1.85 Cr vs Rs 2.17 Cr estimate) under e-Procurement Rule 174.',
    promised_materials: [
      'Sub-base: 250mm Wet Mix Macadam (WMM) compacted to 98% MDD',
      'Binder Course: 50mm Dense Bituminous Macadam (DBM)',
      'Wearing Course: 40mm Bituminous Concrete (BC) with VG-30 Grade Bitumen (5.4% binder content)',
      'Drainage: Covered RCC side-drain with 1.5% camber slope'
    ],
    citizen_checklist: [
      'Check if bitumen looks dull/dry or crumbles by hand (sign of low binder %)',
      'Check if road surface has dips/waterlogging after light rain',
      'Verify thickness of top blacktop layer at road edges (must be 40mm)'
    ],
    lat_match_max: 22.0
  },
  {
    project_id: 'TND-OD-2026-119',
    road_name: 'Jaydev Vihar - Nandankanan Arterial Link (Phase-II)',
    ward_zone: 'Bhubaneswar North (BMC / Works Dept)',
    status: 'UNDER ACTIVE CONSTRUCTION (68% COMPLETE)',
    contractor: 'Utkal Urban Roads & Infra Consortium',
    budget: 'Rs 3.40 Cr (4.1 km Stretch)',
    selection_basis: 'QCBS (70% Technical Plant Score + 30% Financial Quote)',
    govt_justification: 'Awarded via Quality-Cum-Cost Based Selection because contractor owns an automated drum-mix hot plant within 18 km, ensuring bitumen temperature stays above 150°C during laying.',
    promised_materials: [
      'Base Layer: 200mm Granular Sub-Base (GSB) + 250mm WMM',
      'Bitumen Grade: CRMB-60 (Crumb Rubber Modified Bitumen) for heavy bus/truck load',
      'Surface Layer: 50mm Bituminous Concrete laid at minimum 140°C rolling temp',
      'Curing & Rolling: 3-stage vibratory + pneumatic tyred roller compaction'
    ],
    citizen_checklist: [
      'Check if hot-mix arrives steaming (cold mix below 120°C causes potholes in 30 days)',
      'Check if road is being paved over wet mud/standing water without tack coat',
      'Verify display board at site shows Engineer-in-Charge phone & tender ID'
    ],
    lat_match_max: 99.0
  }
];

function readObjections() {
  if (!fs.existsSync(OBJECTIONS_PATH)) {
    const seed = [
      {
        id: 'OBJ-101',
        project_id: 'TND-OD-2026-084',
        citizen_name: 'R. Mohanty (Local Commuter & Civil Engineer)',
        category: 'Substandard Bitumen / Thin Layer',
        statement: 'Top BC layer measured barely 22mm near Palasuni junction instead of 40mm specified in tender; loose aggregate visible within 10 days of laying.',
        timestamp: '02 Dec 2026, 05:15 PM',
        upvotes: 19
      },
      {
        id: 'OBJ-102',
        project_id: 'TND-OD-2026-119',
        citizen_name: 'S. Das (Ward-12 Resident)',
        category: 'Paving During Waterlogging',
        statement: 'Contractor laid tack coat and bituminous mix on damp base at 11 PM without drying surface near Jaydev Vihar.',
        timestamp: '10 Dec 2026, 09:40 AM',
        upvotes: 11
      }
    ];
    fs.writeFileSync(OBJECTIONS_PATH, JSON.stringify(seed, null, 2));
    return seed;
  }
  return JSON.parse(fs.readFileSync(OBJECTIONS_PATH, 'utf8'));
}

function readCivicEyeDetections() {
  if (!fs.existsSync(LEDGER_PATH)) return [];
  const parsed = JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf8'));
  return Array.isArray(parsed) ? parsed : (parsed.complaints || []);
}

app.get('/api/public-watch', (req, res) => {
  try {
    const objections = readObjections();
    const detections = readCivicEyeDetections();

    const enrichedProjects = PUBLIC_PROJECTS.map((proj, idx) => {
      const projObjections = objections.filter(o => o.project_id === proj.project_id);
      const linkedDetections = idx === 0
        ? detections
        : detections.filter(d => Number(d.latitude) >= 22.0);

      return {
        ...proj,
        objections: projObjections,
        objection_count: projObjections.length,
        civiceye_detections: linkedDetections,
        early_failure_detected: linkedDetections.length > 0
      };
    });

    res.json({ ok: true, projects: enrichedProjects, total_civiceye_alerts: detections.length });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/objections', (req, res) => {
  try {
    const { project_id, citizen_name, category, statement } = req.body;
    if (!project_id || !statement) {
      return res.status(400).json({ ok: false, error: 'Project ID and objection details are required.' });
    }
    const list = readObjections();
    const entry = {
      id: 'OBJ-' + (101 + list.length),
      project_id,
      citizen_name: citizen_name && citizen_name.trim() ? citizen_name.trim() : 'Anonymous Citizen (Verified GPS)',
      category: category || 'Material Quality / Tender Irregularity',
      statement: statement.trim(),
      timestamp: new Date().toLocaleString('en-IN'),
      upvotes: 1
    };
    list.unshift(entry);
    fs.writeFileSync(OBJECTIONS_PATH, JSON.stringify(list, null, 2));
    res.json({ ok: true, objection: entry });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/objections/:id/upvote', (req, res) => {
  try {
    const list = readObjections();
    const item = list.find(o => o.id === req.params.id);
    if (item) {
      item.upvotes = (item.upvotes || 1) + 1;
      fs.writeFileSync(OBJECTIONS_PATH, JSON.stringify(list, null, 2));
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.listen(PORT, () => console.log(`CivicEye Public Watch Portal running on http://localhost:${PORT}`));
