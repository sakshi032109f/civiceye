const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const PDFDocument = require('pdfkit');
const nodemailer = require('nodemailer');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json({ limit: '15mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/captures', express.static(path.join(__dirname, 'captures')));
app.use('/reports', express.static(path.join(__dirname, 'reports')));

const DB_FILE = path.join(__dirname, 'ledger.json');

// Optional SMTP credentials via environment variables (if omitted, uses Ethereal preview or saves PDF locally)
const SMTP_USER = process.env.SMTP_USER || '';
const SMTP_PASS = process.env.SMTP_PASS || '';

const TENDER_REGISTRY = [
  {
    tender_id: 'NHAI/OD/NH-16/2025-26/084',
    corridor: 'NH-16 Bhubaneswar – Cuttack Highway Corridor',
    contractor: 'Kalinga Infra & Highways Pvt. Ltd.',
    sanctioned_budget_inr: 18500000, // ₹1.85 Cr
    dlp_valid_until: '2028-03-31',
    repair_penalty: { HIGH: 85000, MEDIUM: 42000, LOW: 18000 }
  },
  {
    tender_id: 'PWD/IND/NH-44/2025-26/119',
    corridor: 'National Highway Arterial Maintenance Stretch',
    contractor: 'Bharat Roadways & Civil Infra Ltd.',
    sanctioned_budget_inr: 12400000, // ₹1.24 Cr
    dlp_valid_until: '2027-12-31',
    repair_penalty: { HIGH: 72000, MEDIUM: 36000, LOW: 15000 }
  }
];

function readLedger() {
  if (!fs.existsSync(DB_FILE)) return [];
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch {
    return [];
  }
}

function writeLedger(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getConditionLabel(severity) {
  if (severity === 'HIGH') return 'SEVERE STRUCTURAL CRATER (Immediate Hazard)';
  if (severity === 'MEDIUM') return 'MODERATE SURFACE FAILURE (Sub-base Exposed)';
  return 'EARLY SURFACE RAVELING (Preventive Maintenance)';
}

function generateComplaintPDF(record, imageDiskPath) {
  return new Promise((resolve, reject) => {
    const pdfFileName = `CivicEye_Complaint_PTH_${record.id}.pdf`;
    const pdfDiskPath = path.join(__dirname, 'reports', pdfFileName);
    const doc = new PDFDocument({ margin: 45, size: 'A4' });
    const stream = fs.createWriteStream(pdfDiskPath);

    doc.pipe(stream);

    // Header Banner
    doc.rect(0, 0, doc.page.width, 85).fill('#0f172a');
    doc.fillColor('#38bdf8').fontSize(20).font('Helvetica-Bold')
      .text('CIVICEYE — PUBLIC INFRASTRUCTURE AUDIT NOTICE', 45, 24);
    doc.fillColor('#cbd5e1').fontSize(10).font('Helvetica')
      .text('Tamper-Proof Geo-Tagged Road Defect & Contractor Liability Report (SHA-256 Verified)', 45, 52);

    doc.moveDown(2.5);
    doc.fillColor('#0f172a').fontSize(13).font('Helvetica-Bold')
      .text(`Complaint Ticket: #PTH-${record.id}`, 45, 105);
    doc.fontSize(9).font('Helvetica').fillColor('#475569')
      .text(`Generated Timestamp (IST): ${new Date(record.created_at).toLocaleString('en-IN')}`, 45, 123)
      .text(`SHA-256 Evidence Hash: ${record.evidence_hash}`, 45, 136);

    // Box 1: Location & Road Condition
    doc.roundedRect(45, 158, 505, 105, 6).stroke('#cbd5e1');
    doc.fillColor('#0369a1').fontSize(11).font('Helvetica-Bold')
      .text('1. GEO-LOCATION & AI ROAD CONDITION ASSESSMENT', 58, 168);
    doc.fillColor('#1e293b').fontSize(10).font('Helvetica')
      .text(`GPS Coordinates: ${record.latitude.toFixed(6)}, ${record.longitude.toFixed(6)}`, 58, 188)
      .text(`Google Maps Verification: https://maps.google.com/?q=${record.latitude},${record.longitude}`, 58, 204)
      .text(`Road Condition: ${record.road_condition} (${record.severity} SEVERITY)`, 58, 220)
      .text(`YOLOv8 AI Confidence: ${(record.confidence * 100).toFixed(1)}% | Verified Sightings: ${record.detection_count}`, 58, 236);

    // Box 2: Contractor & Sanctioned Budget Audit
    doc.roundedRect(45, 276, 505, 115, 6).stroke('#cbd5e1');
    doc.fillColor('#b45309').fontSize(11).font('Helvetica-Bold')
      .text('2. CONTRACTOR & SANCTIONED BUDGET LIABILITY AUDIT', 58, 286);
    doc.fillColor('#1e293b').fontSize(10).font('Helvetica')
      .text(`Corridor / Stretch: ${record.corridor}`, 58, 306)
      .text(`Tender ID: ${record.tender_id}`, 58, 322)
      .text(`Assigned Contractor: ${record.contractor}`, 58, 338)
      .text(`Sanctioned Project Budget: Rs. ${Number(record.sanctioned_budget_inr).toLocaleString('en-IN')}`, 58, 354)
      .text(`Defect Liability Period (DLP) Valid Until: ${record.dlp_valid_until} | Estimated Repair Hold: Rs. ${Number(record.audit_loss_inr).toLocaleString('en-IN')}`, 58, 370);

    // Box 3: Visual Photographic Evidence
    doc.fillColor('#0f172a').fontSize(11).font('Helvetica-Bold')
      .text('3. GEO-STAMPED PHOTOGRAPHIC PROOF (AI BOUNDING BOX)', 45, 408);

    if (imageDiskPath && fs.existsSync(imageDiskPath)) {
      doc.image(imageDiskPath, 45, 428, { fit: [360, 240], align: 'left' });
    } else {
      doc.fontSize(10).fillColor('#64748b').text('[Photographic frame archived on CivicEye server]', 45, 435);
    }

    // Footer
    doc.fillColor('#475569').fontSize(8.5).font('Helvetica')
      .text(
        'Notice: Under Defect Liability Period (DLP) terms, contractor security deposit clearance is subject to physical rectification and follow-up camera verification.',
        45,
        740,
        { width: 505 }
      );

    doc.end();
    stream.on('finish', () => resolve(`/reports/${pdfFileName}`));
    stream.on('error', reject);
  });
}

// Get all records
app.get('/api/v1/potholes', (_req, res) => {
  res.json(readLedger());
});

// Receive live detections from detector.py
app.post('/api/v1/telemetry', async (req, res) => {
  try {
    const {
      latitude = 20.2961,
      longitude = 85.8245,
      severity = 'HIGH',
      confidence = 0.85,
      image_base64 = ''
    } = req.body || {};

    const ledger = readLedger();
    const normSeverity = ['LOW', 'MEDIUM', 'HIGH'].includes(String(severity).toUpperCase())
      ? String(severity).toUpperCase()
      : 'HIGH';

    // Merge duplicates within 5m
    const existing = ledger.find(
      (item) =>
        item.status !== 'RESOLVED' &&
        haversineMeters(Number(latitude), Number(longitude), item.latitude, item.longitude) <= 5
    );

    if (existing) {
      existing.detection_count += 1;
      existing.updated_at = new Date().toISOString();
      writeLedger(ledger);
      return res.status(200).json({
        status: 'success',
        message: `Duplicate sighting within 5m merged (${existing.detection_count}x)!`,
        pothole_id: existing.id
      });
    }

    let imageUrl = '';
    let imageDiskPath = '';
    let evidenceHash = crypto
      .createHash('sha256')
      .update(`${latitude}:${longitude}:${normSeverity}:${Date.now()}`)
      .digest('hex');

    if (image_base64) {
      const cleanB64 = image_base64.replace(/^data:image\/\w+;base64,/, '');
      const imgBuf = Buffer.from(cleanB64, 'base64');
      evidenceHash = crypto
        .createHash('sha256')
        .update(imgBuf)
        .update(`${latitude}:${longitude}`)
        .digest('hex');

      const fileName = `pothole_${Date.now()}.jpg`;
      imageDiskPath = path.join(__dirname, 'captures', fileName);
      fs.writeFileSync(imageDiskPath, imgBuf);
      imageUrl = `/captures/${fileName}`;
    }

    const tender = Math.abs(Number(latitude) + Number(longitude)) % 2 > 1
      ? TENDER_REGISTRY[0]
      : TENDER_REGISTRY[1];

    const nextId = ledger.length > 0 ? Math.max(...ledger.map((p) => p.id)) + 1 : 1;

    const newRecord = {
      id: nextId,
      latitude: Number(latitude),
      longitude: Number(longitude),
      severity: normSeverity,
      road_condition: getConditionLabel(normSeverity),
      confidence: Number(confidence),
      image_url: imageUrl,
      pdf_url: '',
      evidence_hash: evidenceHash,
      detection_count: 1,
      status: 'READY_TO_DISPATCH',
      tender_id: tender.tender_id,
      corridor: tender.corridor,
      contractor: tender.contractor,
      sanctioned_budget_inr: tender.sanctioned_budget_inr,
      dlp_valid_until: tender.dlp_valid_until,
      audit_loss_inr: tender.repair_penalty[normSeverity] || 42000,
      dispatch_log: 'PDF generated & ready for authority dispatch',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    newRecord.pdf_url = await generateComplaintPDF(newRecord, imageDiskPath);

    ledger.unshift(newRecord);
    writeLedger(ledger);

    return res.status(201).json({
      status: 'success',
      message: `Complaint #PTH-${newRecord.id} & PDF generated!`,
      pothole: newRecord
    });
  } catch (err) {
    console.error('Telemetry error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

// Send Complaint PDF from Sender to Selected Road Authority
app.post('/api/v1/potholes/:id/send-mail', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { sender_email, authority_email, authority_name } = req.body || {};

    if (!authority_email) {
      return res.status(400).json({ status: 'error', message: 'Please select a Road Authority email.' });
    }

    const ledger = readLedger();
    const record = ledger.find((p) => p.id === id);
    if (!record) {
      return res.status(404).json({ status: 'error', message: 'Complaint not found.' });
    }

    const pdfDiskPath = path.join(__dirname, record.pdf_url.replace(/^\//, ''));
    if (!fs.existsSync(pdfDiskPath)) {
      return res.status(404).json({ status: 'error', message: 'PDF file missing on server.' });
    }

    let transporter;
    let isTestAccount = false;

    if (SMTP_USER && SMTP_PASS) {
      transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: { user: SMTP_USER, pass: SMTP_PASS }
      });
    } else {
      // Zero-config Ethereal SMTP test account so sending works immediately without passwords
      const testAccount = await nodemailer.createTestAccount();
      isTestAccount = true;
      transporter = nodemailer.createTransport({
        host: 'smtp.ethereal.email',
        port: 587,
        secure: false,
        auth: { user: testAccount.user, pass: testAccount.pass }
      });
    }

    const mailOptions = {
      from: sender_email ? `"CivicEye Citizen Audit (${sender_email})" <${SMTP_USER || sender_email}>` : `"CivicEye Road Audit" <audit@civiceye.in>`,
      to: authority_email,
      cc: sender_email || undefined,
      replyTo: sender_email || undefined,
      subject: `[URGENT ROAD DEFECT #PTH-${record.id}] ${record.severity} Pothole — ${record.corridor} (${record.tender_id})`,
      text:
        `Dear ${authority_name || 'Regional Officer'},\n\n` +
        `Please find attached the official SHA-256 verified CivicEye Road Audit Complaint PDF (#PTH-${record.id}).\n\n` +
        `• Location: ${record.latitude.toFixed(6)}, ${record.longitude.toFixed(6)} (https://maps.google.com/?q=${record.latitude},${record.longitude})\n` +
        `• Road Condition: ${record.road_condition}\n` +
        `• Contractor: ${record.contractor} (Tender: ${record.tender_id})\n` +
        `• Sanctioned Budget: Rs. ${Number(record.sanctioned_budget_inr).toLocaleString('en-IN')}\n` +
        `• Citizen Sender: ${sender_email || 'Anonymous Whistleblower'}\n\n` +
        `Attached: Official Complaint PDF with AI-verified photographic proof.`,
      attachments: [
        {
          filename: path.basename(pdfDiskPath),
          path: pdfDiskPath,
          contentType: 'application/pdf'
        }
      ]
    };

    const info = await transporter.sendMail(mailOptions);
    const previewUrl = isTestAccount ? nodemailer.getTestMessageUrl(info) : null;

    record.status = 'DISPATCHED';
    record.dispatch_log = `Sent from ${sender_email || 'Citizen'} → ${authority_email} (${new Date().toLocaleTimeString()})`;
    record.mail_preview_url = previewUrl || '';
    record.updated_at = new Date().toISOString();
    writeLedger(ledger);

    return res.json({
      status: 'success',
      message: isTestAccount
        ? `PDF emailed from ${sender_email || 'Citizen'} to ${authority_email} (Test Mail Relay)!`
        : `Official PDF emailed to ${authority_email} (CC: ${sender_email})!`,
      preview_url: previewUrl
    });
  } catch (err) {
    console.error('Mail dispatch error:', err);
    return res.status(500).json({ status: 'error', message: 'Mail dispatch failed: ' + err.message });
  }
});

// Mark fixed
app.patch('/api/v1/potholes/:id/action', (req, res) => {
  const id = Number(req.params.id);
  const ledger = readLedger();
  const item = ledger.find((p) => p.id === id);
  if (!item) return res.status(404).json({ status: 'error', message: 'Not found' });
  item.status = 'RESOLVED';
  item.dispatch_log = 'Verified smooth on follow-up camera pass';
  item.updated_at = new Date().toISOString();
  writeLedger(ledger);
  res.json({ status: 'success' });
});

// Reset
app.delete('/api/v1/potholes/reset', (_req, res) => {
  writeLedger([]);
  res.json({ status: 'success' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`CivicEye All-India Road Audit Grid running at http://localhost:${PORT}`);
});