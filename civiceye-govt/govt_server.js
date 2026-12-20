const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 4800;
const HTML_PATH = path.join(__dirname, 'public', 'index.html');

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(fs.readFileSync(HTML_PATH, 'utf8'));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('CivicEye Government Authority & Escalation Portal LIVE at http://localhost:4800');
});
