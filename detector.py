import asyncio
import base64
import json
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import cv2
import numpy as np
import requests
from ultralytics import YOLO
from winrt.windows.devices.geolocation import Geolocator, PositionAccuracy

API_URL = "http://localhost:3000/api/v1/telemetry"
MODEL_PATH = "pothole_best.pt"
CONFIDENCE_THRESHOLD = 0.74
REQUIRED_STREAK = 3
COOLDOWN_SECONDS = 5

async def fetch_windows_location():
    locator = Geolocator()
    locator.desired_accuracy = PositionAccuracy.HIGH
    pos = await locator.get_geoposition_async()
    coord = pos.coordinate.point.position
    return round(coord.latitude, 6), round(coord.longitude, 6)

def get_device_location():
    try:
        return asyncio.run(fetch_windows_location())
    except Exception:
        try:
            geo = requests.get("http://ip-api.com/json/", timeout=5).json()
            if geo.get("status") == "success":
                return geo["lat"], geo["lon"]
        except Exception:
            pass
    return 20.21983, 85.73739

default_lat, default_lon = get_device_location()
model = YOLO(MODEL_PATH)

detection_streak = 0
last_sent_time = 0

def calculate_severity(box, w, h):
    x1, y1, x2, y2 = box.xyxy[0]
    ratio = float((x2 - x1) * (y2 - y1)) / float(w * h)
    if ratio > 0.08:
        return "HIGH"
    elif ratio > 0.03:
        return "MEDIUM"
    return "LOW"

class YoloFrameHandler(BaseHTTPRequestHandler):
    def _send_cors_json(self, code, payload):
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(json.dumps(payload).encode("utf-8"))

    def do_OPTIONS(self):
        self._send_cors_json(200, {"status": "ok"})

    def do_POST(self):
        global detection_streak, last_sent_time
        if self.path != "/analyze_frame":
            self._send_cors_json(404, {"error": "Not found"})
            return

        length = int(self.headers.get("Content-Length", 0))
        body = json.loads(self.rfile.read(length).decode("utf-8"))

        img_data = body.get("image_base64", "")
        if "," in img_data:
            img_data = img_data.split(",", 1)[1]

        lat = float(body.get("latitude") or default_lat)
        lon = float(body.get("longitude") or default_lon)

        np_arr = np.frombuffer(base64.b64decode(img_data), np.uint8)
        frame = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
        if frame is None:
            self._send_cors_json(400, {"error": "Invalid frame"})
            return

        h, w, _ = frame.shape
        results = model(frame, conf=CONFIDENCE_THRESHOLD, verbose=False)

        detections = []
        best_conf = 0.0
        detected_severity = "MEDIUM"
        annotated = frame.copy()

        for r in results:
            for box in r.boxes:
                x1, y1, x2, y2 = map(int, box.xyxy[0])
                area_ratio = float((x2 - x1) * (y2 - y1)) / float(w * h)
                if area_ratio > 0.40:
                    continue

                conf = float(box.conf[0])
                sev = calculate_severity(box, w, h)
                if conf > best_conf:
                    best_conf = conf
                    detected_severity = sev

                detections.append({
                    "x1": x1, "y1": y1, "x2": x2, "y2": y2,
                    "severity": sev, "confidence": round(conf, 2)
                })
                cv2.rectangle(annotated, (x1, y1), (x2, y2), (0, 0, 255), 2)
                cv2.putText(annotated, f"POTHOLE ({sev}) {conf:.2f}", (x1, max(y1 - 10, 20)),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 0, 255), 2)

        auto_filed = False
        if detections:
            detection_streak += 1
        else:
            detection_streak = 0

        now = time.time()
        if detection_streak >= REQUIRED_STREAK and (now - last_sent_time) > COOLDOWN_SECONDS:
            cv2.putText(annotated, f"YOLOv8 AUTO-PROOF | GPS: {lat:.5f}, {lon:.5f}", (12, h - 14),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.55, (56, 189, 248), 2)
            _, buf = cv2.imencode(".jpg", annotated, [int(cv2.IMWRITE_JPEG_QUALITY), 85])
            proof_b64 = base64.b64encode(buf).decode("utf-8")

            try:
                requests.post(API_URL, json={
                    "latitude": lat,
                    "longitude": lon,
                    "severity": detected_severity,
                    "confidence": round(best_conf, 3),
                    "image_base64": proof_b64
                }, timeout=8)
                last_sent_time = now
                detection_streak = 0
                auto_filed = True
            except Exception as e:
                print(f"Telemetry upload error: {e}")

        self._send_cors_json(200, {
            "detections": detections,
            "streak": detection_streak,
            "auto_filed": auto_filed
        })

    def log_message(self, format, *args):
        return

if __name__ == "__main__":
    print("CivicEye Shared-Camera YOLOv8 Service running on http://localhost:5000")
    ThreadingHTTPServer(("0.0.0.0", 5000), YoloFrameHandler).serve_forever()