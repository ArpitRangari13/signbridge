"""
SignBridge — Dynamic Sign Classifier Training
Model: Bidirectional LSTM + Multi-Head Attention
Input:  dataset/landmarks/dynamic/<LABEL>/sample_XXXX.npy  (shape: 60 x 162)
Output: models/isl_dynamic.onnx  +  models/isl_dynamic_labels.json

Run: python model/train/dynamic_classifier.py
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

DATA_DIR   = os.path.join("dataset", "landmarks", "dynamic")
OUT_KERAS  = os.path.join("models", "isl_dynamic.keras")
OUT_ONNX   = os.path.join("models", "isl_dynamic.onnx")
OUT_LABELS = os.path.join("models", "isl_dynamic_labels.json")

CFG = dict(seq_len=60, lm_dim=162, batch=32, epochs=100, lr=5e-4, dropout=0.35, lstm=128, heads=4)


def load_data():
    if not os.path.exists(DATA_DIR):
        print(f"[ERROR] Data dir not found: {DATA_DIR}")
        print("  Run collector.py first.")
        sys.exit(1)

    classes = sorted([d for d in os.listdir(DATA_DIR) if os.path.isdir(os.path.join(DATA_DIR, d))])
    if not classes:
        print(f"[ERROR] No class folders in {DATA_DIR}")
        print("  Run: python dataset/collector.py --mode dynamic --label hello")
        sys.exit(1)

    X, y = [], []
    for cls in classes:
        path  = os.path.join(DATA_DIR, cls)
        files = [f for f in os.listdir(path) if f.endswith(".npy")]
        for f in files:
            seq = np.load(os.path.join(path, f))
            if seq.shape == (CFG["seq_len"], CFG["lm_dim"]):
                X.append(seq); y.append(cls.replace("_", " "))

    print(f"[Data] {len(X)} sequences across {len(classes)} classes")
    return np.array(X, dtype=np.float32), np.array(y)


def augment_seq(seq):
    s = seq + np.random.normal(0, 0.008, seq.shape).astype(np.float32)
    drop = np.random.choice(CFG["seq_len"], np.random.randint(1, 4), replace=False)
    s[drop] = 0.
    s = np.roll(s, np.random.randint(-3, 4), axis=0)
    return s


class TemporalAttention(layers.Layer):
    def __init__(self, heads, key_dim, **kw):
        super().__init__(**kw)
        self.attn = layers.MultiHeadAttention(num_heads=heads, key_dim=key_dim, dropout=0.1)
        self.norm = layers.LayerNormalization()
    def call(self, x, training=False):
        return self.norm(x + self.attn(x, x, training=training))
    def get_config(self):
        return super().get_config()


def build_model(n_classes):
    inp = keras.Input(shape=(CFG["seq_len"], CFG["lm_dim"]))
    x   = layers.Conv1D(128, 3, padding="same", activation="relu")(inp)
    x   = layers.Conv1D(128, 3, padding="same", activation="relu")(x)
    x   = layers.LayerNormalization()(x)
    x   = layers.Dropout(0.2)(x)
    x   = layers.Bidirectional(layers.LSTM(CFG["lstm"], return_sequences=True, dropout=0.2))(x)
    x   = layers.Bidirectional(layers.LSTM(CFG["lstm"]//2, return_sequences=True, dropout=0.2))(x)
    x   = TemporalAttention(CFG["heads"], CFG["lstm"]//CFG["heads"])(x)
    avg = layers.GlobalAveragePooling1D()(x)
    mx  = layers.GlobalMaxPooling1D()(x)
    x   = layers.Concatenate()([avg, mx])
    x   = layers.Dense(256, activation="gelu")(x)
    x   = layers.LayerNormalization()(x)
    x   = layers.Dropout(CFG["dropout"])(x)
    x   = layers.Dense(128, activation="gelu")(x)
    x   = layers.Dropout(CFG["dropout"]*0.5)(x)
    out = layers.Dense(n_classes, activation="softmax")(x)
    return keras.Model(inp, out, name="ISL_Dynamic")


def train():
    X, y_raw = load_data()
    le = LabelEncoder(); y = le.fit_transform(y_raw)
    os.makedirs("models", exist_ok=True)
    with open(OUT_LABELS, "w") as f:
        json.dump({"labels": list(le.classes_)}, f, indent=2)

    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.1, stratify=y, random_state=42)
    X_tr, X_va, y_tr, y_va = train_test_split(X_tr, y_tr, test_size=0.15, stratify=y_tr, random_state=42)
    X_aug = np.stack([augment_seq(s.copy()) for s in X_tr])
    X_tr  = np.concatenate([X_tr, X_aug]); y_tr = np.tile(y_tr, 2)

    model = build_model(len(le.classes_)); model.summary()
    model.compile(
        optimizer=keras.optimizers.AdamW(CFG["lr"], weight_decay=1e-5),
        loss=keras.losses.SparseCategoricalCrossentropy(label_smoothing=0.1),
        metrics=["accuracy"]
    )
    cbs = [
        keras.callbacks.EarlyStopping(monitor="val_accuracy", patience=15, restore_best_weights=True),
        keras.callbacks.ReduceLROnPlateau(monitor="val_loss", factor=0.5, patience=7, min_lr=1e-6),
        keras.callbacks.ModelCheckpoint(OUT_KERAS, save_best_only=True),
        keras.callbacks.TensorBoard(log_dir="logs/dynamic"),
    ]
    model.fit(X_tr, y_tr, validation_data=(X_va, y_va),
              batch_size=CFG["batch"], epochs=CFG["epochs"], callbacks=cbs)

    loss, acc = model.evaluate(X_te, y_te, verbose=0)
    print(f"\n[Eval] Test accuracy: {acc*100:.2f}%")
    y_pred = np.argmax(model.predict(X_te, verbose=0), axis=1)
    print(classification_report(y_te, y_pred, target_names=le.classes_))

    print("\n[Export] Converting to ONNX…")
    sig = [tf.TensorSpec(shape=(None, CFG["seq_len"], CFG["lm_dim"]), dtype=tf.float32, name="sequence")]
    tf2onnx.convert.from_keras(model, input_signature=sig, opset=17, output_path=OUT_ONNX)
    size = os.path.getsize(OUT_ONNX) / 1e6
    print(f"[Export] Saved: {OUT_ONNX}  ({size:.1f} MB)")
    print(f"[Export] Saved: {OUT_LABELS}")
    print("\n✓ Now copy to extension: cp models/isl_dynamic.onnx extension/models/")


if __name__ == "__main__":
    for gpu in tf.config.list_physical_devices("GPU"):
        tf.config.experimental.set_memory_growth(gpu, True)
    train()
