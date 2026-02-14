import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  BrowserRouter as Router,
  Link,
  Navigate,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";
import "./App.css";
import { getApps, initializeApp } from "firebase/app";
import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getFirestore,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
} from "firebase/firestore";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
};

const missingFirebaseEnv = Object.entries({
  VITE_FIREBASE_API_KEY: firebaseConfig.apiKey,
  VITE_FIREBASE_PROJECT_ID: firebaseConfig.projectId,
  VITE_FIREBASE_APP_ID: firebaseConfig.appId,
})
  .filter(([, value]) => !value)
  .map(([key]) => key);

if (missingFirebaseEnv.length > 0) {
  throw new Error(`Missing Firebase env vars: ${missingFirebaseEnv.join(", ")}`);
}

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const db = getFirestore(app);

const CARDS_COL = "cards";

type Card = {
  id: string;
  jp: string;
  en: string;
  tags: string[];
  createdAt?: Timestamp;
};

type CardPayload = {
  jp?: unknown;
  en?: unknown;
  tags?: unknown;
  createdAt?: Timestamp;
};

function toFirestoreMessage(error: unknown): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";

  if (code === "permission-denied") {
    return "Firestore permission-denied: Firestore Rules で cards の read/write を許可してください。";
  }

  if (error instanceof Error) return error.message;
  return "Firestore access failed";
}

function useStickyState<T>(key: string, defaultValue: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const raw = window.localStorage.getItem(key);
    if (!raw) return defaultValue;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return defaultValue;
    }
  });

  useEffect(() => {
    window.localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);

  return [value, setValue];
}

function formatDate(ts?: Timestamp): string {
  if (!ts) return "";
  return ts.toDate().toLocaleString();
}

function maskText(text: string): string {
  const size = Math.min(Math.max(text.length, 4), 18);
  return "•".repeat(size);
}

function ReviewCard({
  card,
  currentIdx,
  total,
  hideJpDefault,
  hideEnDefault,
  onNext,
  onPrev,
  cardRef,
  isCardFullscreen,
  onExitFullscreen,
}: {
  card: Card;
  currentIdx: number;
  total: number;
  hideJpDefault: boolean;
  hideEnDefault: boolean;
  onNext: () => void;
  onPrev: () => void;
  cardRef: RefObject<HTMLDivElement | null>;
  isCardFullscreen: boolean;
  onExitFullscreen: () => void;
}) {
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    setRevealed(false);
  }, [card.id]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        event.preventDefault();
        if (hideJpDefault) {
          setRevealed((v) => !v);
        } else {
          setRevealed(true);
        }
      }
      if (event.code === "ArrowRight") onNext();
      if (event.code === "ArrowLeft") onPrev();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onNext, onPrev]);

  const showJp = !hideJpDefault || revealed;
  const showEn = !hideEnDefault || revealed;
  const progress = total > 0 ? ((currentIdx + 1) / total) * 100 : 0;
  const englishCentered = hideJpDefault && !showJp;

  return (
    <div className="review-container">
      <div className="progress-bar">
        <div className="progress-fill" style={{ width: `${progress}%` }} />
      </div>

      <div
        ref={cardRef}
        className="flashcard"
        onClick={() => {
          if (hideJpDefault && !showJp) setRevealed(true);
        }}
        onDoubleClick={() => {
          if (hideJpDefault && showJp) setRevealed(false);
        }}
      >
        {isCardFullscreen && (
          <button
            type="button"
            className="fullscreen-exit-btn"
            onClick={(event) => {
              event.stopPropagation();
              onExitFullscreen();
            }}
            aria-label="Exit full screen"
          >
            Exit Full Screen
          </button>
        )}

        <div className={`card-content ${englishCentered ? "english-centered" : ""}`}>
          {showJp && (
            <>
              <div className="card-label">JAPANESE</div>
              <div className="card-text">{card.jp}</div>
            </>
          )}

          {showJp && showEn && (
            <div style={{ height: "1px", background: "#f1f5f9", margin: "1.5rem 0" }} />
          )}

          <div className="card-label">ENGLISH</div>
          <div className={`card-text en ${showEn ? "" : "blurred"}`}>
            {showEn ? card.en : maskText(card.en)}
          </div>
        </div>

        {hideJpDefault && !showJp && (
          <div className="card-hint">Tap card: show Japanese / Double click: hide Japanese</div>
        )}
      </div>

      <div className="review-controls">
        <button className="btn btn-secondary" onClick={onPrev} type="button">
          Prev
        </button>
        <button className="btn btn-primary" onClick={onNext} type="button">
          Next
        </button>
      </div>
    </div>
  );
}

function ListItem({
  card,
  hideJp,
  hideEn,
  onDelete,
}: {
  card: Card;
  hideJp: boolean;
  hideEn: boolean;
  onDelete: (id: string) => void;
}) {
  const [revealed, setRevealed] = useState(false);
  const showJp = !hideJp || revealed;
  const showEn = !hideEn || revealed;

  return (
    <div className="list-item" onClick={() => setRevealed((v) => !v)}>
      <div style={{ flex: 1 }}>
        <div className="list-text-main">{showJp ? card.jp : maskText(card.jp)}</div>
        <div className="list-text-sub">{showEn ? card.en : maskText(card.en)}</div>

        {card.tags.length > 0 && (
          <div>
            {card.tags.map((tag) => (
              <span key={tag} className="tag-badge">
                #{tag}
              </span>
            ))}
          </div>
        )}

        {card.createdAt && (
          <div style={{ marginTop: 8, fontSize: 12, color: "#64748b" }}>{formatDate(card.createdAt)}</div>
        )}
      </div>

      <button
        className="btn btn-ghost btn-icon"
        title="Delete"
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onDelete(card.id);
        }}
      >
        X
      </button>
    </div>
  );
}

function HomePage() {
  const [cards, setCards] = useState<Card[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<"list" | "review">("review");
  const reviewCardRef = useRef<HTMLDivElement>(null);
  const [isCardFullscreen, setIsCardFullscreen] = useState(false);
  const [hideJpAll, setHideJpAll] = useStickyState<boolean>("pref_hide_jp", false);
  const [hideEnAll, setHideEnAll] = useStickyState<boolean>("pref_hide_en_v2", false);

  const [qText, setQText] = useState("");
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const q = query(collection(db, CARDS_COL), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const nextCards: Card[] = snap.docs.map((d) => {
          const data = d.data() as CardPayload;
          return {
            id: d.id,
            jp: String(data.jp ?? ""),
            en: String(data.en ?? ""),
            tags: Array.isArray(data.tags) ? data.tags.map((t) => String(t)) : [],
            createdAt: data.createdAt,
          };
        });

        setCards(nextCards);
        setLoading(false);
      },
      (error) => {
        console.error(error);
        setLoadError(toFirestoreMessage(error));
        setLoading(false);
      }
    );

    return () => unsub();
  }, []);

  const filtered = useMemo(() => {
    const keyword = qText.trim().toLowerCase();
    if (!keyword) return cards;

    return cards.filter((card) => {
      const haystack = `${card.jp} ${card.en} ${card.tags.join(" ")}`.toLowerCase();
      return haystack.includes(keyword);
    });
  }, [cards, qText]);

  useEffect(() => {
    if (filtered.length === 0) {
      setIdx(0);
      return;
    }
    if (idx >= filtered.length) {
      setIdx(0);
    }
  }, [filtered.length, idx]);

  const handleDelete = async (id: string) => {
    if (!window.confirm("Delete this card?")) return;
    try {
      await deleteDoc(doc(db, CARDS_COL, id));
    } catch (error) {
      alert(toFirestoreMessage(error));
    }
  };

  const hasCards = filtered.length > 0;
  const safeIndex = hasCards ? ((idx % filtered.length) + filtered.length) % filtered.length : 0;
  const currentCard = hasCards ? filtered[safeIndex] : null;
  const isReviewMode = viewMode === "review";

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsCardFullscreen(Boolean(document.fullscreenElement));
    };

    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, []);

  async function toggleCardFullscreen() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }

      if (!isReviewMode || !currentCard || !reviewCardRef.current) return;
      await reviewCardRef.current.requestFullscreen();
    } catch (error) {
      console.error(error);
      alert("Full Screen への切り替えに失敗しました");
    }
  }

  return (
    <div className={`app-container ${isReviewMode ? "review-active" : ""}`}>
      <header className="app-header">
        <h1 className="app-title">Tango App</h1>
        <div className="header-actions">
          <button
            className="btn btn-secondary btn-compact"
            onClick={toggleCardFullscreen}
            type="button"
            disabled={!isReviewMode || !currentCard}
          >
            {isCardFullscreen ? "Exit Full Screen" : "Full Screen"}
          </button>
          <Link to="/add" className="btn btn-primary">
            + Add
          </Link>
        </div>
      </header>

      <div className={`controls-wrapper ${isReviewMode ? "review-controls-wrapper" : ""}`}>
        <div className="segment-control">
          <button
            className={`segment-btn ${viewMode === "list" ? "active" : ""}`}
            onClick={() => setViewMode("list")}
            type="button"
          >
            List
          </button>
          <button
            className={`segment-btn ${viewMode === "review" ? "active" : ""}`}
            onClick={() => setViewMode("review")}
            type="button"
          >
            Review
          </button>
        </div>

        <input
          className="search-box"
          placeholder="Search..."
          value={qText}
          onChange={(e) => setQText(e.target.value)}
        />

        <div className="toggle-row">
          <label className="toggle-label">
            <input
              type="checkbox"
              checked={hideJpAll}
              onChange={(e) => setHideJpAll(e.target.checked)}
            />
            Hide Japanese
          </label>
          <label className="toggle-label">
            <input
              type="checkbox"
              checked={hideEnAll}
              onChange={(e) => setHideEnAll(e.target.checked)}
            />
            Hide English
          </label>
        </div>
      </div>

      <div className={`content-area ${isReviewMode ? "review-content" : ""}`}>
        {loading && <div style={{ textAlign: "center", color: "#64748b" }}>Loading...</div>}

        {loadError && (
          <div style={{ marginBottom: 12, color: "#be123c" }}>
            {loadError}
          </div>
        )}

        {!loading && !hasCards && (
          <div style={{ textAlign: "center", padding: "2rem" }}>
            <p>No cards yet.</p>
            <Link to="/add" className="btn btn-secondary">
              Add first card
            </Link>
          </div>
        )}

        {!loading && viewMode === "review" && currentCard && (
          <ReviewCard
            card={currentCard}
            currentIdx={safeIndex}
            total={filtered.length}
            hideJpDefault={hideJpAll}
            hideEnDefault={hideEnAll}
            onNext={() => setIdx((i) => i + 1)}
            onPrev={() => setIdx((i) => i - 1)}
            cardRef={reviewCardRef}
            isCardFullscreen={isCardFullscreen}
            onExitFullscreen={toggleCardFullscreen}
          />
        )}

        {!loading && viewMode === "list" && (
          <div>
            {filtered.map((card) => (
              <ListItem
                key={card.id}
                card={card}
                hideJp={hideJpAll}
                hideEn={hideEnAll}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function AddPage() {
  const nav = useNavigate();
  const enRef = useRef<HTMLInputElement>(null);

  const [jp, setJp] = useState("");
  const [en, setEn] = useState("");
  const [tags, setTags] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSave = jp.trim().length > 0 && en.trim().length > 0;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSave || saving) return;

    setSaving(true);
    setError(null);

    try {
      await addDoc(collection(db, CARDS_COL), {
        jp: jp.trim(),
        en: en.trim(),
        tags: tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
        createdAt: serverTimestamp(),
      });

      nav("/");
    } catch (e) {
      console.error(e);
      setError(toFirestoreMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="header-actions">
          <button onClick={() => nav(-1)} className="btn btn-ghost" type="button">
            Back
          </button>
        </div>
        <h1 className="app-title">Add Card</h1>
        <div style={{ width: 60 }} />
      </header>

      <div className="content-area">
        <form onSubmit={submit}>
          <div className="form-group">
            <label className="form-label" htmlFor="jp-input">
              Japanese
            </label>
            <input
              id="jp-input"
              className="form-input"
              value={jp}
              onChange={(e) => setJp(e.target.value)}
              placeholder="Example: tabe-ru"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  enRef.current?.focus();
                }
              }}
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="en-input">
              English
            </label>
            <input
              id="en-input"
              ref={enRef}
              className="form-input"
              value={en}
              onChange={(e) => setEn(e.target.value)}
              placeholder="Example: to eat"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="tags-input">
              Tags (comma separated)
            </label>
            <input
              id="tags-input"
              className="form-input"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="verb, N5"
            />
          </div>

          {error && <div style={{ marginBottom: 12, color: "#be123c" }}>{error}</div>}

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: "100%", marginTop: "1rem" }}
            disabled={!canSave || saving}
          >
            {saving ? "Saving..." : "Save"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/add" element={<AddPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  );
}


