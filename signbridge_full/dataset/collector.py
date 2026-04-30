"""
SignBridge — Webcam Landmark Dataset Collector
Captures ISL signs via webcam and saves .npy landmark files for training.

Usage:
  python dataset/collector.py --mode static  --label A      --samples 200
  python dataset/collector.py --mode dynamic --label hello  --samples 100
  python dataset/collector.py --list-labels
"""

import argparse, os, time, sys
import numpy as np
import cv2

try:
    import mediapipe as mp
except ImportError:
    print("[ERROR] mediapipe not installed. Run: pip install -r requirements.txt")
    sys.exit(1)

mp_holistic = mp.solutions.holistic
mp_draw     = mp.solutions.drawing_utils

STATIC_OUT  = os.path.join("dataset", "landmarks", "static")
DYNAMIC_OUT = os.path.join("dataset", "landmarks", "dynamic")
SEQ_LEN     = 60
CAM_W, CAM_H = 640, 480
FONT = cv2.FONT_HERSHEY_SIMPLEX

STATIC_LABELS = [
    "A","B","C","D","E","F","G","H","I","J","K","L","M",
    "N","O","P","Q","R","S","T","U","V","W","X","Y","Z",
    "0","1","2","3","4","5","6","7","8","9"
]
DYNAMIC_LABELS = [
    "hello","thank_you","please","sorry","yes","no","help","water",
    "food","home","school","work","name","how_are_you","good_morning",
    "good_night","i_love_you","see_you_later","where","what","when",
    "who","why","how","come","go","sit","stand","eat","drink",
    "sleep","wake_up","open","close","hot","cold","good","bad",
    "happy","sad","sick","doctor","police","emergency","stop","start",
    "wait","understand","repeat","slow_down"
]


def extract_landmarks(results):
    """Returns flat 162-dim float32 array or None if no hands detected."""
    L, R = results.left_hand_landmarks, results.right_hand_landmarks
    if not L and not R:
        return None
    ZERO = type("P", (), {"x":0.0,"y":0.0,"z":0.0})()
    def to_pts(lm, n):
        return [(lm.landmark[i].x, lm.landmark[i].y, lm.landmark[i].z) for i in range(min(n, len(lm.landmark)))] \
               if lm else [(0.,0.,0.)]*n
    right_pts = to_pts(R, 21)
    left_pts  = to_pts(L, 21)
    POSE_IDX  = [11,12,13,14,15,16,23,24,25,26,27,28]
    pose_pts  = [(results.pose_landmarks.landmark[i].x,
                  results.pose_landmarks.landmark[i].y,
                  results.pose_landmarks.landmark[i].z)
                 for i in POSE_IDX] if results.pose_landmarks else [(0.,0.,0.)]*12
    flat = []
    for x, y, z in right_pts + left_pts + pose_pts:
        flat += [x, y, z]
    return np.array(flat, dtype=np.float32)


def put(img, text, pos, color=(255,255,255), scale=0.7, thick=2):
    cv2.putText(img, text, pos, FONT, scale, (0,0,0), thick+2)
    cv2.putText(img, text, pos, FONT, scale, color, thick)


def hud(img, label, mode, done, total, msg=""):
    h, w = img.shape[:2]
    cv2.rectangle(img, (0,0), (w,52), (15,15,15), -1)
    put(img, f"SignBridge | Mode:{mode.upper()}  Label:'{label}'  [{done}/{total}]",
        (10, 32), color=(80,240,120))
    if msg:
        cv2.rectangle(img, (0,h-52),(w,h),(15,15,15),-1)
        put(img, msg, (10, h-18), color=(240,200,60))


# ── Static collection ────────────────────────────────────────────────────────
def collect_static(label, n_samples):
    out = os.path.join(STATIC_OUT, label)
    os.makedirs(out, exist_ok=True)
    existing = len([f for f in os.listdir(out) if f.endswith(".npy")])
    print(f"\n[Collector] STATIC  label='{label}'  existing={existing}  target={n_samples}")
    print("  Controls: SPACE = capture one sample | Q = quit\n")

    cap = cv2.VideoCapture(0)
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, CAM_W)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, CAM_H)
    collected = existing

    with mp_holistic.Holistic(min_detection_confidence=0.7,
                               min_tracking_confidence=0.7,
                               model_complexity=1) as hl:
        while cap.isOpened() and collected < n_samples:
            ok, frame = cap.read()
            if not ok: break
            frame = cv2.flip(frame, 1)
            rgb   = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            res   = hl.process(rgb)
            mp_draw.draw_landmarks(frame, res.right_hand_landmarks, mp_holistic.HAND_CONNECTIONS)
            mp_draw.draw_landmarks(frame, res.left_hand_landmarks,  mp_holistic.HAND_CONNECTIONS)
            hud(frame, label, "static", collected, n_samples,
                "SPACE = capture sample | Q = quit")
            cv2.imshow("SignBridge Collector", frame)
            key = cv2.waitKey(1) & 0xFF
            if key == ord(" "):
                lm = extract_landmarks(res)
                if lm is not None:
                    np.save(os.path.join(out, f"sample_{collected:04d}.npy"), lm)
                    collected += 1
                    print(f"  Saved {collected}/{n_samples}")
                else:
                    print("  ⚠ No hands detected — try again")
            elif key == ord("q"):
                break

    cap.release(); cv2.destroyAllWindows()
    print(f"[Collector] Done. Saved {collected - existing} new samples to {out}/")


# ── Dynamic collection ───────────────────────────────────────────────────────
def collect_dynamic(label, n_samples):
    slug = label.replace(" ", "_")
    out  = os.path.join(DYNAMIC_OUT, slug)
    os.makedirs(out, exist_ok=True)
    existing = len([f for f in os.listdir(out) if f.endswith(".npy")])
    print(f"\n[Collector] DYNAMIC  label='{label}'  existing={existing}  target={n_samples}")
    print("  3-second countdown → perform sign → auto-saves | Q = quit\n")

    cap = cv2.VideoCapture(0)
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, CAM_W)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, CAM_H)
    collected = existing

    with mp_holistic.Holistic(min_detection_confidence=0.6,
                               min_tracking_confidence=0.6,
                               model_complexity=1) as hl:
        while cap.isOpened() and collected < n_samples:
            # Countdown
            t0 = time.time()
            while time.time() - t0 < 3:
                ok, frame = cap.read()
                if not ok: break
                frame = cv2.flip(frame, 1)
                left  = 3 - int(time.time() - t0)
                hud(frame, label, "dynamic", collected, n_samples,
                    f"Get ready... {left}s  |  Q = quit")
                cv2.imshow("SignBridge Collector", frame)
                if cv2.waitKey(1) & 0xFF == ord("q"):
                    cap.release(); cv2.destroyAllWindows(); return

            # Record sequence
            seq, f_count = [], 0
            while f_count < SEQ_LEN:
                ok, frame = cap.read()
                if not ok: break
                frame = cv2.flip(frame, 1)
                rgb   = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                res   = hl.process(rgb)
                mp_draw.draw_landmarks(frame, res.right_hand_landmarks, mp_holistic.HAND_CONNECTIONS)
                mp_draw.draw_landmarks(frame, res.left_hand_landmarks,  mp_holistic.HAND_CONNECTIONS)
                lm = extract_landmarks(res)
                seq.append(lm if lm is not None else np.zeros(162, dtype=np.float32))
                # Progress bar
                prog = int((f_count / SEQ_LEN) * 200)
                cv2.rectangle(frame, (20,60), (20+prog, 80), (80,240,120), -1)
                cv2.rectangle(frame, (20,60), (220, 80), (200,200,200), 1)
                hud(frame, label, "dynamic", collected, n_samples,
                    f"Recording... {f_count}/{SEQ_LEN} frames")
                cv2.imshow("SignBridge Collector", frame)
                cv2.waitKey(1)
                f_count += 1

            if len(seq) == SEQ_LEN:
                arr = np.stack(seq)   # (60, 162)
                np.save(os.path.join(out, f"sample_{collected:04d}.npy"), arr)
                collected += 1
                print(f"  Saved sequence {collected}/{n_samples}")

    cap.release(); cv2.destroyAllWindows()
    print(f"[Collector] Done. Saved {collected - existing} new sequences to {out}/")


# ── Entry point ───────────────────────────────────────────────────────────────
if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="SignBridge Dataset Collector")
    ap.add_argument("--mode",    choices=["static","dynamic"], help="static=alphabets, dynamic=words")
    ap.add_argument("--label",   type=str, help="Sign label to collect")
    ap.add_argument("--samples", type=int, default=200, help="Number of samples (default 200)")
    ap.add_argument("--list-labels", action="store_true", help="Print all available labels")
    args = ap.parse_args()

    if args.list_labels:
        print("\nStatic labels (alphabets + digits):")
        print("  " + "  ".join(STATIC_LABELS))
        print("\nDynamic labels (words):")
        print("  " + "  ".join(DYNAMIC_LABELS))
        sys.exit(0)

    if not args.mode or not args.label:
        ap.print_help(); sys.exit(1)

    if args.mode == "static":
        collect_static(args.label, args.samples)
    else:
        collect_dynamic(args.label, args.samples)
