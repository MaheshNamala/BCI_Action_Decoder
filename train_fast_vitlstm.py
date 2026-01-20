import argparse, json, time, os
from pathlib import Path
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from torch.utils.data import DataLoader, Dataset
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score

DEFAULT_MANIFEST = r"D:\Mahesh\BCI_ViT\outputs_embeddings\manifest_emb.json"
DEFAULT_OUT = r"D:\Mahesh\BCI_ViT\outputs_train\fast_vitlstm"
NUM_CLASSES = 2

class EmbSeqDatasetSimple(Dataset):
    def __init__(self, manifest_list, seq_subsample=2):
        self.manifest = [m for m in manifest_list if int(m.get("label", -1)) >= 0 and Path(m["seq"]).exists()]
        self.seq_subsample = max(1, int(seq_subsample))

    def __len__(self):
        return len(self.manifest)

    def __getitem__(self, idx):
        it = self.manifest[idx]
        arr = np.load(it["seq"])["emb"]
        if self.seq_subsample > 1:
            arr = arr[::self.seq_subsample]
        arr = arr.astype("float32")
        label = int(it.get("label", -1))
        tid = it.get("trial_id", "")
        return arr, label, tid

def collate_fn(batch):
    seqs, labels, tids = zip(*batch)
    lengths = [s.shape[0] for s in seqs]
    maxL = max(lengths)
    D = seqs[0].shape[1]
    X = np.zeros((len(seqs), maxL, D), dtype="float32")
    mask = np.zeros((len(seqs), maxL), dtype="float32")
    for i, s in enumerate(seqs):
        L = s.shape[0]
        X[i, :L, :] = s
        mask[i, :L] = 1.0
    return torch.from_numpy(X), torch.from_numpy(mask), torch.tensor(labels, dtype=torch.long), tids

class FastViTLSTM(nn.Module):
    def __init__(self, embed_dim=192, lstm_hidden=256, lstm_layers=1, num_classes=2, mlp_ensemble=True):
        super().__init__()
        self.lstm = nn.LSTM(input_size=embed_dim, hidden_size=lstm_hidden, num_layers=lstm_layers, batch_first=True)
        self.pool_proj = nn.Linear(embed_dim, lstm_hidden)
        self.head = nn.Sequential(
            nn.Linear(lstm_hidden * 2, lstm_hidden),
            nn.ReLU(),
            nn.Dropout(0.3),
            nn.Linear(lstm_hidden, num_classes)
        )
        self.mlp_ensemble = mlp_ensemble
        if mlp_ensemble:
            self.mlp = nn.Sequential(
                nn.Linear(embed_dim, 256),
                nn.ReLU(),
                nn.Linear(256, num_classes)
            )

    def forward(self, X, mask):
        lengths = mask.sum(dim=1).long().cpu().numpy()
        packed = nn.utils.rnn.pack_padded_sequence(X, lengths, batch_first=True, enforce_sorted=False)
        _, (h_n, _) = self.lstm(packed)
        h_last = h_n[-1]
        mean_pool = (X * mask.unsqueeze(-1)).sum(dim=1) / (mask.sum(dim=1, keepdim=True) + 1e-8)
        max_pool = (X + (1 - mask).unsqueeze(-1) * -1e9).max(dim=1)[0]
        proj = self.pool_proj(mean_pool)
        concat = torch.cat([h_last, proj], dim=1)
        out_main = self.head(concat)
        if self.mlp_ensemble:
            out_mlp = self.mlp(mean_pool)
            return 0.85 * out_main + 0.15 * out_mlp
        return out_main

def train_epoch(model, loader, opt, device):
    model.train()
    losses = []
    for X, mask, y, _ in loader:
        X, mask, y = X.to(device), mask.to(device), y.to(device)
        logits = model(X, mask)
        loss = F.cross_entropy(logits, y)
        opt.zero_grad()
        loss.backward()
        opt.step()
        losses.append(loss.item())
    return float(np.mean(losses)) if losses else 0.0

def eval_model(model, loader, device):
    model.eval()
    ys_true, ys_pred = [], []
    with torch.no_grad():
        for X, mask, y, _ in loader:
            X, mask = X.to(device), mask.to(device)
            logits = model(X, mask)
            preds = logits.argmax(dim=1).cpu().numpy().tolist()
            ys_pred += preds
            ys_true += y.numpy().tolist()
    return accuracy_score(ys_true, ys_pred) if ys_true else 0.0

def main(manifest_path, out_dir, device, epochs, batch, seq_subsample, lstm_hidden, mlp_ensemble):
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    manifest = json.load(open(manifest_path, "r", encoding="utf8"))
    labeled = [m for m in manifest if int(m.get("label", -1)) >= 0 and Path(m.get("seq", "")).exists()]
    labels = [int(x["label"]) for x in labeled]
    idx = list(range(len(labeled)))
    tr, test = train_test_split(idx, test_size=0.15, stratify=labels, random_state=42)
    tr, val = train_test_split(tr, test_size=0.15 / 0.85, stratify=[labels[i] for i in tr], random_state=42)
    train_manifest = [labeled[i] for i in tr]
    val_manifest = [labeled[i] for i in val]
    test_manifest = [labeled[i] for i in test]

    train_ds = EmbSeqDatasetSimple(train_manifest, seq_subsample)
    val_ds = EmbSeqDatasetSimple(val_manifest, seq_subsample)
    test_ds = EmbSeqDatasetSimple(test_manifest, seq_subsample)

    train_loader = DataLoader(train_ds, batch_size=batch, shuffle=True, collate_fn=collate_fn, num_workers=0)
    val_loader = DataLoader(val_ds, batch_size=batch, shuffle=False, collate_fn=collate_fn, num_workers=0)
    test_loader = DataLoader(test_ds, batch_size=batch, shuffle=False, collate_fn=collate_fn, num_workers=0)

    sample = np.load(train_manifest[0]["seq"])["emb"]
    emb_dim = int(sample.shape[1])
    model = FastViTLSTM(embed_dim=emb_dim, lstm_hidden=lstm_hidden, num_classes=NUM_CLASSES, mlp_ensemble=mlp_ensemble)
    model.to(device)

    opt = torch.optim.AdamW(model.parameters(), lr=3e-4, weight_decay=1e-5)
    best_val, best_state, best_epoch = -1.0, None, 0

    for ep in range(1, epochs + 1):
        train_loss = train_epoch(model, train_loader, opt, device)
        val_acc = eval_model(model, val_loader, device)
        if val_acc > best_val:
            best_val, best_state, best_epoch = val_acc, model.state_dict(), ep
            torch.save({"state": best_state, "epoch": ep, "val_acc": best_val}, out / "best_model.pth")

    if best_state is not None:
        model.load_state_dict(best_state)

    test_acc = eval_model(model, test_loader, device)
    json.dump({"best_val": best_val, "best_epoch": best_epoch, "test_acc": test_acc}, open(out / "metrics.json", "w"), indent=2)

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest_emb", default=DEFAULT_MANIFEST)
    parser.add_argument("--out_dir", default=DEFAULT_OUT)
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--epochs", type=int, default=15)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--seq_subsample", type=int, default=2)
    parser.add_argument("--lstm_hidden", type=int, default=256)
    parser.add_argument("--mlp_ensemble", action="store_true")
    args = parser.parse_args()
    main(args.manifest_emb, args.out_dir, args.device, args.epochs, args.batch, args.seq_subsample, args.lstm_hidden, args.mlp_ensemble)
