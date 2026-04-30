"""
SignBridge — Static Sign Classifier Training
Model: MLP with residual connections on 162-dim landmark vectors
Input:  dataset/landmarks/static/<LABEL>/sample_XXXX.npy
Output: models/isl_static.onnx  +  models/isl_static_labels.json

Run: python model/train/static_classifier.py
"""

import os, json, sys
import numpy as np

try:
    import tensorflow as tf
    from tensorflow import keras
    from tensorflow.keras import layers
    from sklearn.model_selection import train_test_split
    from sklearn.preprocessing import LabelEncoder
    from sklearn.metrics import classification_report
    import tf2onnx, onnx
except ImportError as e:
    print(f"[ERROR] Missing package: {e}\nRun: pip install -r requirements.txt")
    sys.exit(1)

DATA_DIR   = os.path.join("dataset", "landmarks", "static")
OUT_KERAS  = os.path.join("models", "isl_static.keras")
OUT_ONNX   = os.path.join("models", "isl_static.onnx")
OUT_LABELS = os.path.join("models", "isl_static_labels.json")

CFG = dict(landmark_dim=162, batch=64, epochs=80, lr=1e-4, dropout=0.4)


def load_data():
    if not os.path.exists(DATA_DIR):
        print(f"[ERROR] Data directory not found: {DATA_DIR}")
        print("  Run collector.py first to collect landmark data.")
        sys.exit(1)

    classes = sorted([d for d in os.listdir(DATA_DIR) if os.path.isdir(os.path.join(DATA_DIR, d))])
    if not classes:
        print(f"[ERROR] No class folders found in {DATA_DIR}")
        print("  Run: python dataset/collector.py --mode static --label A")
        sys.exit(1)

    X, y = [], []
    for cls in classes:
        path  = os.path.join(DATA_DIR, cls)
        files = [f for f in os.listdir(path) if f.endswith(".npy")]
        for f in files:
            vec = np.load(os.path.join(path, f))
            if vec.shape == (CFG["landmark_dim"],):
                X.append(vec); y.append(cls)

    print(f"[Data] {len(X)} samples across {len(classes)} classes: {classes}")
    return np.array(X, dtype=np.float32), np.array(y)


def augment(X):
    noise = np.random.normal(0, 0.01, X.shape).astype(np.float32)
    return X + noise


def build_model(n_classes):
    inp = keras.Input(shape=(CFG["landmark_dim"],))
    x   = layers.Dense(512, activation="relu")(inp)
    x   = layers.BatchNormalization()(x)
    x   = layers.Dropout(CFG["dropout"])(x)
    sk  = layers.Dense(256)(x)
    x   = layers.Dense(256, activation="relu")(x)
    x   = layers.BatchNormalization()(x)
    x   = layers.Dropout(CFG["dropout"])(x)
    x   = layers.Dense(256, activation="relu")(x)
    x   = layers.Add()([x, sk])
    x   = layers.LayerNormalization()(x)
    x   = layers.Dense(128, activation="relu")(x)
    x   = layers.Dropout(CFG["dropout"] * 0.5)(x)
    out = layers.Dense(n_classes, activation="softmax")(x)
    return keras.Model(inp, out, name="ISL_Static")


def train():
    X, y_raw = load_data()
    le = LabelEncoder(); y = le.fit_transform(y_raw)
    os.makedirs("models", exist_ok=True)
    with open(OUT_LABELS, "w") as f:
        json.dump({"labels": list(le.classes_)}, f, indent=2)

    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.1, stratify=y, random_state=42)
    X_tr, X_va, y_tr, y_va = train_test_split(X_tr, y_tr, test_size=0.15, stratify=y_tr, random_state=42)
    X_tr = np.concatenate([X_tr, augment(X_tr), augment(X_tr)])
    y_tr = np.tile(y_tr, 3)

    model = build_model(len(le.classes_)); model.summary()
    model.compile(optimizer=keras.optimizers.AdamW(CFG["lr"], weight_decay=1e-5),
                  loss="sparse_categorical_crossentropy", metrics=["accuracy"])

    cbs = [
        keras.callbacks.EarlyStopping(monitor="val_accuracy", patience=12, restore_best_weights=True),
        keras.callbacks.ReduceLROnPlateau(monitor="val_loss", factor=0.5, patience=6, min_lr=1e-6),
        keras.callbacks.ModelCheckpoint(OUT_KERAS, save_best_only=True),
    ]
    model.fit(X_tr, y_tr, validation_data=(X_va, y_va),
              batch_size=CFG["batch"], epochs=CFG["epochs"], callbacks=cbs)

    loss, acc = model.evaluate(X_te, y_te, verbose=0)
    print(f"\n[Eval] Test accuracy: {acc*100:.2f}%")
    y_pred = np.argmax(model.predict(X_te, verbose=0), axis=1)
    print(classification_report(y_te, y_pred, target_names=le.classes_))

    # Export ONNX
    print(f"\n[Export] Converting to ONNX…")
    sig = [tf.TensorSpec(shape=(None, CFG["landmark_dim"]), dtype=tf.float32, name="landmarks")]
    tf2onnx.convert.from_keras(model, input_signature=sig, opset=17, output_path=OUT_ONNX)
    size = os.path.getsize(OUT_ONNX) / 1e6
    print(f"[Export] Saved: {OUT_ONNX}  ({size:.1f} MB)")
    print(f"[Export] Saved: {OUT_LABELS}")
    print("\n✓ Now copy to extension: cp models/isl_static.onnx extension/models/")


if __name__ == "__main__":
    for gpu in tf.config.list_physical_devices("GPU"):
        tf.config.experimental.set_memory_growth(gpu, True)
    train()
