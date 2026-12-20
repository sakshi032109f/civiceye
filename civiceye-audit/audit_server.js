const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 4000;

const ORIGINAL_DIR = 'C:\\Users\\ACER\\civiceye';
const LEDGER_PATH = path.join(ORIGINAL_DIR, 'ledger.json');

app.use(express.static(path.join(__dirname, 'public')));
app.use('/captures', express.static(path.join(ORIGINAL_DIR, 'captures')));
app.use('/reports', express.static(path.join(ORIGINAL_DIR, 'reports')));

function calcFailureTime(constructedIso, detectedRaw) {
  const start = new Date(constructedIso);
  const end = detectedRaw && !isNaN(new Date(detectedRaw)) ? new Date(detectedRaw) : new Date();
  const totalDays = Math.max(0, Math.floor((end - start) / 86400000));
  const months = (totalDays / 30.4).toFixed(1);
  return `${totalDays} Days (~${months} Months) after road completion`;
}

app.get('/api/audit-reports', (req, res) => {
  try {
    let raw = [];
    if (fs.existsSync(LEDGER_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf8'));
      raw = Array.isArray(parsed) ? parsed : (parsed.complaints || []);
    }

    const enriched = raw.map((item, idx) => {
      const isNH16 = (item.contractor || '').includes('Kalinga') || Number(item.latitude) < 22;
      const constructedIso = isNH16 ? '2025-02-14' : '2024-11-10';
      const detectedRaw = item.created_at || item.timestamp || new Date().toISOString();

      return {
        ...item,
        ticket: `#PTH-${item.id || idx + 1}`,
        road_name: item.road_name || (isNH16
          ? 'NH-16 Service Corridor (Rasulgarh - Palasuni Stretch)'
          : 'NH-44 Urban Connector (Sector-14 Bypass Road)'),
        contractor_name: item.contractor || (isNH16
          ? 'Kalinga Infra & Highways Pvt. Ltd. (Class-A Special)'
          : 'Bharat Roadways & Civil Infra Ltd. (Class-A)'),
        tender_code: item.tender_id || (isNH16
          ? 'NHAI/OD/NH-16/2025-26/084'
          : 'PWD/IND/NH-44/2025-26/119'),
        tender_award_basis: isNH16
          ? 'L1 (Lowest Evaluated Responsive Bid) - 14.8% below BoQ estimate'
          : 'QCBS (70% Technical + 30% Financial) - Rank #1 (86.4/100)',
        why_this_contractor: isNH16
          ? 'Out of 5 bidders on e-Procurement, 2 failed turnover pre-qualification; among 3 qualified firms, Kalinga quoted the lowest price (Rs 1.85 Cr vs Rs 2.17 Cr SoR) and passed eligibility gates.'
          : '4 firms bid; Bharat Roadways scored highest in hot-mix plant & paver fleet capacity and prior highway execution, outranking lower L1 bid under QCBS rules.',
        contractor_previous_details: isNH16
          ? 'Past 5 Yrs: 6 State/NH works executed; 2 prior DLP pothole notices (2023-24) & Rs 18.5 Lakh security deposit hold on Cuttack-Chandikhole stretch.'
          : 'Past 5 Yrs: 9 urban/highway contracts executed; 88% on-time delivery; 1 minor drainage notice in 2024 (resolved within DLP).',
        accepted_construction_time: isNH16
          ? 'Accepted: 6 Months (LoA) | Actual: 8.5 Months (DELAYED by 2.5 Months)'
          : 'Accepted: 8 Months (LoA) | Actual: 7.5 Months (AHEAD OF TIME by 0.5 Months)',
        constructed_date: isNH16 ? '14 Feb 2025' : '10 Nov 2024',
        first_pothole_after: calcFailureTime(constructedIso, detectedRaw),
        material_used: isNH16
          ? 'VG-30 Bitumen + 40mm Bituminous Concrete (BC) over 250mm WMM base'
          : 'CRMB-60 Modified Bitumen + 50mm Dense Bituminous Macadam (DBM)',
        material_selection_basis: isNH16
          ? 'Mandated by MoRTH/IRC:37 for high-rainfall coastal corridor (>1,400mm/yr) & heavy commercial axle load (>20 MSA) to resist stripping.'
          : 'Specified under IRC:SP:53 for high-traffic urban arterial roads to prevent thermal cracking and braking rutting.',
        material_quality_audit: isNH16
          ? 'AUDIT FLAGGED: Core sample shows low binder content (4.1% vs 5.4% required) - DLP Penalty Hold Active'
          : 'AUDIT SUSPECT: Localized binder stripping & sub-base moisture ingress - Core lab test ordered',
        dlp_period: isNH16 ? '5 Years (Active till 31 Mar 2028)' : '5 Years (Active till 31 Dec 2027)',
        sanctioned_amount: item.sanctioned_budget_inr
          ? `Rs ${(Number(item.sanctioned_budget_inr) / 10000000).toFixed(2)} Cr`
          : (isNH16 ? 'Rs 1.85 Cr' : 'Rs 1.24 Cr'),
        last_repaired_time: item.last_repaired || (isNH16 ? '18 Nov 2026, 04:30 PM' : '02 Nov 2026, 11:15 AM'),
        pothole_detected_time: item.created_at || item.timestamp || new Date().toLocaleString('en-IN'),
        reappeared_after_days: item.recurrence_days || (isNH16 ? 22 : 38)
      };
    });

    res.json({ ok: true, count: enriched.length, reports: enriched });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.listen(PORT, () => console.log(`Audit Portal running on http://localhost:${PORT}`));
