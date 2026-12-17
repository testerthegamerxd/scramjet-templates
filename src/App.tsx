import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import type { Controller as ScramjetController, Frame } from "@mercuryworkshop/scramjet-controller";
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Check,
  CircleHelp,
  Compass,
  Home,
  LockKeyhole,
  LogIn,
  LogOut,
  MessageCircle,
  MessageSquareText,
  Radio,
  Search,
  Send,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  X,
} from "lucide-react";

type User = {
  id: number;
  username: string;
  role: "user" | "admin";
  createdAt: string;
  lastActive: string;
};

type ChatUser = {
  id: number;
  username: string;
  online: boolean;
};

type ChatMessage = {
  id: number;
  userId: number;
  username: string;
  body: string;
  createdAt: string;
};

type AdminUser = User & {
  online: boolean;
  banned: boolean;
};

type Screen = "home" | "browser" | "chat" | "settings" | "admin" | "login" | "signup";

type ApiError = Error & { status?: number };

type BrowserConfig = {
  enabled: boolean;
  allowedHosts: string[];
  wispUrl: string | null;
  reason: string | null;
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    const error = new Error(data.error ?? "That request couldn't be completed.") as ApiError;
    error.status = response.status;
    throw error;
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function friendlyDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [screen, setScreen] = useState<Screen>("home");
  const [authReady, setAuthReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [pendingAddress, setPendingAddress] = useState("");

  useEffect(() => {
    api<{ user: User | null }>("/api/auth/me")
      .then(({ user: current }) => setUser(current))
      .catch(() => setUser(null))
      .finally(() => setAuthReady(true));
  }, []);

  useEffect(() => {
    if (screen === "admin" && user?.role !== "admin") setScreen("home");
    if (["chat", "settings", "browser"].includes(screen) && !user) setScreen("home");
  }, [screen, user]);

  const changeScreen = (next: Screen) => {
    setNotice("");
    if (["chat", "settings", "browser"].includes(next) && !user) {
      setScreen("login");
      setNotice("Sign in to continue.");
      return;
    }
    if (next === "admin" && user?.role !== "admin") return;
    setScreen(next);
  };

  const handleLogout = async () => {
    try {
      await api<void>("/api/auth/logout", { method: "POST" });
      setUser(null);
      setScreen("home");
      setNotice("You’ve signed out.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not sign out.");
    }
  };

  const handleAuthenticated = (nextUser: User) => {
    setUser(nextUser);
    setScreen(pendingAddress ? "browser" : "home");
    setNotice(`Welcome to Fanny, ${nextUser.username}!`);
  };

  const startSearch = (address: string) => {
    setPendingAddress(address);
    if (user) {
      changeScreen("browser");
      return;
    }
    setScreen("login");
    setNotice("Sign in to browse.");
  };

  if (!authReady) {
    return (
      <main className="loading-screen" aria-label="Loading Fanny">
        <img src="/fanny-mascot.webp" alt="" />
        <span className="wordmark">Fanny</span>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />
      <header className="topbar">
        <button className="brand-lockup" onClick={() => changeScreen("home")} aria-label="Fanny home">
          <img src="/fanny-mascot.webp" alt="" className="brand-mark" />
          <span className="wordmark">Fanny</span>
        </button>
        <nav className="main-nav" aria-label="Main navigation">
          <NavButton active={screen === "home"} onClick={() => changeScreen("home")} icon={<Home size={17} />}>
            Home
          </NavButton>
          {user && (
            <>
              <NavButton active={screen === "browser"} onClick={() => changeScreen("browser")} icon={<Compass size={17} />}>
                Browse
              </NavButton>
              <NavButton active={screen === "chat"} onClick={() => changeScreen("chat")} icon={<MessageCircle size={17} />}>
                Community
              </NavButton>
              <NavButton active={screen === "settings"} onClick={() => changeScreen("settings")} icon={<Settings size={17} />}>
                Settings
              </NavButton>
              {user.role === "admin" && (
                <NavButton active={screen === "admin"} onClick={() => changeScreen("admin")} icon={<ShieldCheck size={17} />}>
                  Admin
                </NavButton>
              )}
            </>
          )}
        </nav>
        <div className="account-actions">
          {user ? (
            <>
              <span className="user-chip"><span className="presence-dot" />{user.username}</span>
              <button className="icon-action" onClick={handleLogout} title="Sign out" aria-label="Sign out">
                <LogOut size={18} />
              </button>
            </>
          ) : (
            <>
              <button className="text-action" onClick={() => changeScreen("login")}>Sign in</button>
              <button className="primary-button compact" onClick={() => changeScreen("signup")}>Create account</button>
            </>
          )}
        </div>
      </header>

      {notice && (
        <div className="notice" role="status">
          <span>{notice}</span>
          <button onClick={() => setNotice("")} aria-label="Dismiss notification"><X size={15} /></button>
        </div>
      )}

      <main className={`page-content page-${screen}`}>
        {screen === "home" && <HomePage user={user} onNavigate={changeScreen} onSearch={startSearch} />}
        {user && (
          <div hidden={screen !== "browser"}>
            <BrowserPage
              active={screen === "browser"}
              initialAddress={pendingAddress}
              onInitialAddressConsumed={() => setPendingAddress("")}
              onHome={() => changeScreen("home")}
            />
          </div>
        )}
        {screen === "chat" && user && <ChatPage user={user} onError={setNotice} />}
        {screen === "settings" && user && <SettingsPage onError={setNotice} />}
        {screen === "admin" && user?.role === "admin" && <AdminPage onError={setNotice} />}
        {(screen === "login" || screen === "signup") && (
          <AuthPage
            mode={screen}
            onModeChange={(mode) => {
              setNotice("");
              setScreen(mode);
            }}
            onAuthenticated={handleAuthenticated}
            onError={setNotice}
          />
        )}
      </main>
      <footer className="site-footer">
        <span>Made with a little bit of blue <span aria-label="heart">♥</span></span>
        <span>Fanny community</span>
      </footer>
    </div>
  );
}

function NavButton({
  active,
  children,
  icon,
  onClick,
}: {
  active: boolean;
  children: string;
  icon: ReactNode;
  onClick: () => void;
}) {
  return (
    <button className={`nav-link${active ? " active" : ""}`} onClick={onClick}>
      {icon}<span>{children}</span>
    </button>
  );
}

function HomePage({
  user,
  onNavigate,
  onSearch,
}: {
  user: User | null;
  onNavigate: (screen: Screen) => void;
  onSearch: (address: string) => void;
}) {
  const [query, setQuery] = useState("");

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (query.trim()) onSearch(query.trim());
  };

  return (
    <section className="home-page">
      <div className="hero">
        <div className="hero-mascot-wrap">
          <img src="/fanny-mascot.webp" className="hero-mascot" alt="Fanny's blue fan mascot" />
          <span className="mascot-sparkle sparkle-a"><Sparkles size={16} /></span>
          <span className="mascot-sparkle sparkle-b"><Sparkles size={12} /></span>
        </div>
        <p className="eyebrow">{user ? `A little corner of the web for ${user.username}` : "A little corner of the web"}</p>
        <h1 className="hero-title">fanny</h1>
        <p className="hero-copy">Good things are better when they’re shared.</p>
        <form className="hero-search" aria-describedby="browse-explainer" onSubmit={submitSearch}>
          <Search size={20} aria-hidden="true" />
          <input
            className="search-placeholder"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search DuckDuckGo or enter an approved website"
            aria-label="Search DuckDuckGo or enter a website"
          />
          <button className="search-submit" type="submit" disabled={!query.trim()} aria-label="Search or open website">
            <ArrowRight size={19} />
          </button>
        </form>
        <p className="search-helper" id="browse-explainer">
          Browse access is currently limited to approved, configured destinations.
        </p>
        <div className="quick-links">
          <button className="quick-link" onClick={() => onNavigate(user ? "browser" : "login")}>
            <span className="quick-icon"><Compass size={19} /></span>
            <span>Browse</span>
          </button>
          <button className="quick-link" onClick={() => onNavigate(user ? "chat" : "login")}>
            <span className="quick-icon quick-icon-pink"><MessageCircle size={19} /></span>
            <span>Community</span>
          </button>
          <button className="quick-link" onClick={() => onNavigate(user ? "settings" : "signup")}>
            <span className="quick-icon quick-icon-lavender"><Settings size={19} /></span>
            <span>Your space</span>
          </button>
        </div>
        {!user && (
          <div className="welcome-card">
            <div className="welcome-icon"><Users size={20} /></div>
            <div>
              <strong>Find your people</strong>
              <p>Join the Fanny community and say hello.</p>
            </div>
            <button className="secondary-button" onClick={() => onNavigate("signup")}>Join us <ArrowRight size={15} /></button>
          </div>
        )}
        {user && (
          <div className="welcome-card">
            <div className="welcome-icon"><MessageCircle size={20} /></div>
            <div>
              <strong>Your community is here</strong>
              <p>Catch up with everyone in the live chat.</p>
            </div>
            <button className="secondary-button" onClick={() => onNavigate("chat")}>Open chat <ArrowRight size={15} /></button>
          </div>
        )}
      </div>
      <div className="home-bottom-note"><Shield size={14} /> Safe, friendly, and made for our community</div>
    </section>
  );
}

function BrowserPage({
  active,
  initialAddress,
  onInitialAddressConsumed,
  onHome,
}: {
  active: boolean;
  initialAddress: string;
  onInitialAddressConsumed: () => void;
  onHome: () => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const frameRef = useRef<Frame | null>(null);
  const controllerRef = useRef<ScramjetController | null>(null);
  const initializingRef = useRef(false);
  const mountedRef = useRef(false);
  const consumedAddressRef = useRef("");
  const [config, setConfig] = useState<BrowserConfig | null>(null);
  const [configError, setConfigError] = useState("");
  const [address, setAddress] = useState("");
  const [currentUrl, setCurrentUrl] = useState("");
  const [status, setStatus] = useState("Waiting");
  const [browserError, setBrowserError] = useState("");
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let activeRequest = true;
    api<BrowserConfig>("/api/browser/config")
      .then((browserConfig) => {
        if (activeRequest) setConfig(browserConfig);
      })
      .catch((error: unknown) => {
        if (activeRequest) {
          setConfigError(error instanceof Error ? error.message : "Could not load browser settings.");
        }
      });
    return () => {
      activeRequest = false;
    };
  }, []);

  useEffect(() => {
    if (!active || !config?.enabled || controllerRef.current || initializingRef.current) return;
    initializingRef.current = true;
    setStatus("Starting secure browser…");
    setBrowserError("");

    void (async () => {
      try {
        if (!("serviceWorker" in navigator)) {
          throw new Error("This browser does not support service workers.");
        }
        const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        await navigator.serviceWorker.ready;
        const worker = navigator.serviceWorker.controller ?? registration.active;
        if (!worker) throw new Error("The browser service worker did not become active.");

        const [{ Controller }, { defaultConfig }, { default: EpoxyTransport }] = await Promise.all([
          import("@mercuryworkshop/scramjet-controller"),
          import("@mercuryworkshop/scramjet"),
          import("@mercuryworkshop/epoxy-transport"),
        ]);
        if (!config.wispUrl) throw new Error("The Wisp endpoint is not configured.");
        const transport = new EpoxyTransport({ wisp: config.wispUrl });
        await transport.init();
        if (!mountedRef.current) return;

        const controller = new Controller({
          serviceworker: worker,
          transport,
          scramjetConfig: defaultConfig,
        });
        await controller.wait();
        if (!mountedRef.current || !iframeRef.current) return;

        const frame = controller.createFrame(iframeRef.current);
        controllerRef.current = controller;
        frameRef.current = frame;
        setReady(true);
        setStatus("Ready");
      } catch (error) {
        if (mountedRef.current) {
          setBrowserError(error instanceof Error ? error.message : "Scramjet could not start.");
          setStatus("Unavailable");
        }
      } finally {
        initializingRef.current = false;
      }
    })();
  }, [active, config]);

  const navigate = useCallback((value: string) => {
    if (!config?.enabled || !frameRef.current) {
      setBrowserError("The Scramjet browser is not ready yet.");
      return;
    }
    const raw = value.trim();
    if (!raw) return;
    let destination: URL;
    try {
      if (/^[a-z][a-z\d+.-]*:/i.test(raw) && !/^https:\/\//i.test(raw)) {
        throw new Error("Only HTTPS websites are supported.");
      }
      if (/\s/.test(raw)) {
        destination = new URL(`https://duckduckgo.com/?q=${encodeURIComponent(raw)}`);
      } else {
        destination = new URL(/^https:\/\//i.test(raw) ? raw : `https://${raw}`);
      }
      if (
        destination.protocol !== "https:" ||
        destination.username ||
        destination.password ||
        (destination.port && destination.port !== "443")
      ) {
        throw new Error("Use an HTTPS website on the standard secure port.");
      }
    } catch (error) {
      setBrowserError(error instanceof Error ? error.message : "Enter a valid HTTPS address or search query.");
      return;
    }

    const host = destination.hostname.toLowerCase();
    const permitted = config.allowedHosts.some((allowedHost) =>
      host === allowedHost || host.endsWith(`.${allowedHost}`),
    );
    if (!permitted) {
      setBrowserError(`“${host}” is not on Fanny’s approved host list.`);
      return;
    }

    setAddress(destination.href);
    setCurrentUrl(destination.href);
    setBrowserError("");
    setLoading(true);
    setStatus("Loading");
    try {
      frameRef.current.go(destination.href);
    } catch (error) {
      setLoading(false);
      setStatus("Unavailable");
      setBrowserError(error instanceof Error ? error.message : "Could not open that website.");
    }
  }, [config]);

  useEffect(() => {
    if (!initialAddress) {
      consumedAddressRef.current = "";
      return;
    }
    if (!active || !ready || consumedAddressRef.current === initialAddress) return;
    consumedAddressRef.current = initialAddress;
    navigate(initialAddress);
    onInitialAddressConsumed();
  }, [active, initialAddress, navigate, onInitialAddressConsumed, ready]);

  const submitAddress = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    navigate(address);
  };

  const browserEnabled = Boolean(config?.enabled && ready);

  return (
    <section className="content-page browser-page">
      <PageHeading eyebrow="Your browsing nook" title="Browse" subtitle="A calm place to explore the web." icon={<Compass size={23} />} />
      <div className="browser-window panel">
        <form className="browser-toolbar" onSubmit={submitAddress}>
          <div className="browser-controls" aria-label="Browser navigation">
            <button type="button" disabled={!ready} title="Back" onClick={() => frameRef.current?.back()}><ArrowLeft size={17} /></button>
            <button type="button" disabled={!ready} title="Forward" onClick={() => frameRef.current?.forward()}><ArrowRight size={17} /></button>
            <button type="button" disabled={!ready || !currentUrl} title="Refresh" onClick={() => frameRef.current?.reload()}><Radio size={16} /></button>
            <button type="button" title="Fanny home" onClick={onHome}><Home size={16} /></button>
          </div>
          <div className="browser-address">
            <LockKeyhole size={15} />
            <input
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              placeholder={config?.enabled ? "Search DuckDuckGo or enter an approved HTTPS website" : "Browsing is not configured"}
              aria-label="Browser address or search"
              disabled={!config?.enabled}
            />
            <span className="browser-status">{status}</span>
          </div>
          <button className="browser-go" type="submit" disabled={!config?.enabled || !address.trim()} aria-label="Go to address">
            <ArrowRight size={16} />
          </button>
        </form>
        {config?.enabled ? (
          <div className="browser-frame-wrap">
            {loading && <div className="frame-loading"><span className="loading-spinner" /> Loading {currentUrl}</div>}
            <iframe
              ref={iframeRef}
              title="Fanny Scramjet browser"
              className="browser-frame"
              onLoad={() => {
                setLoading(false);
                setStatus("Ready");
              }}
            />
            {browserError && !ready && <p className="browser-error browser-init-error" role="status">{browserError}</p>}
          </div>
        ) : (
          <div className="browser-empty">
            <div className="browser-empty-icon"><ShieldCheck size={28} /></div>
            <h2>{configError ? "Could not load browser settings" : config?.enabled ? "Starting Scramjet…" : "Browsing is not configured yet"}</h2>
            <p>{configError || config?.reason || "Scramjet is preparing the approved browsing environment."}</p>
            {browserError && <p className="browser-error">{browserError}</p>}
            {config?.enabled && <span className="browser-preparing">{status}</span>}
            <div className="browser-hint"><CircleHelp size={17} /><span>Fanny allows only configured domains. The Wisp service must also enforce the same allowlist for links and page requests.</span></div>
          </div>
        )}
      </div>
      {browserError && browserEnabled && <p className="browser-error browser-error-inline" role="status">{browserError}</p>}
      {config?.enabled && <p className="browser-footnote"><LockKeyhole size={14} /> Approved hosts: {config.allowedHosts.join(", ")}</p>}
    </section>
  );
}

function AuthPage({
  mode,
  onModeChange,
  onAuthenticated,
  onError,
}: {
  mode: "login" | "signup";
  onModeChange: (mode: "login" | "signup") => void;
  onAuthenticated: (user: User) => void;
  onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    onError("");
    try {
      const { user } = await api<{ user: User }>(`/api/auth/${mode}`, {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      onAuthenticated(user);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not sign you in.");
    } finally {
      setBusy(false);
    }
  };

  const signingUp = mode === "signup";
  return (
    <section className="auth-page">
      <div className="auth-card panel">
        <img className="auth-mascot" src="/fanny-mascot.webp" alt="Fanny's blue fan mascot" />
        <div className="auth-brand wordmark">Fanny</div>
        <p className="auth-eyebrow">{signingUp ? "Come on in" : "Welcome back"}</p>
        <h1>{signingUp ? "Make yourself at home" : "It’s good to see you"}</h1>
        <p className="auth-subtitle">{signingUp ? "Create your account and meet the community." : "Sign in to pick up where you left off."}</p>
        <form className="auth-form" onSubmit={submit}>
          <label htmlFor="username">Username</label>
          <input
            id="username"
            autoComplete="username"
            minLength={3}
            maxLength={24}
            pattern="[A-Za-z0-9_-]{3,24}"
            placeholder="Your username"
            required
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete={signingUp ? "new-password" : "current-password"}
            minLength={signingUp ? 8 : undefined}
            maxLength={128}
            placeholder={signingUp ? "At least 8 characters" : "Your password"}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <button className="primary-button auth-submit" disabled={busy}>
            {busy ? "One moment…" : signingUp ? "Create my account" : "Sign in"}
            {signingUp ? <UserPlus size={17} /> : <LogIn size={17} />}
          </button>
        </form>
        <p className="auth-switch">
          {signingUp ? "Already have an account?" : "New to Fanny?"}{" "}
          <button onClick={() => onModeChange(signingUp ? "login" : "signup")}>
            {signingUp ? "Sign in" : "Create an account"}
          </button>
        </p>
        <div className="auth-safe"><LockKeyhole size={14} /> Passwords are securely hashed and never shown in your profile.</div>
      </div>
    </section>
  );
}

function ChatPage({ user, onError }: { user: User; onError: (message: string) => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [people, setPeople] = useState<ChatUser[]>([]);
  const [draft, setDraft] = useState("");
  const [connected, setConnected] = useState(false);
  const [sending, setSending] = useState(false);
  const socketRef = useRef<WebSocket | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const refreshPeople = useCallback(async () => {
    try {
      const response = await api<{ users: ChatUser[] }>("/api/chat/users");
      setPeople(response.users);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not load community members.");
    }
  }, [onError]);

  useEffect(() => {
    let active = true;
    api<{ messages: ChatMessage[] }>("/api/chat/messages")
      .then(({ messages: history }) => {
        if (active) {
          setMessages((current) => {
            const knownIds = new Set(history.map((message) => message.id));
            return [...history, ...current.filter((message) => !knownIds.has(message.id))]
              .sort((left, right) => left.id - right.id)
              .slice(-100);
          });
        }
      })
      .catch((error: ApiError) => {
        if (active) onError(error.message);
      });
    void refreshPeople();

    const scheme = window.location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(`${scheme}//${window.location.host}/ws/chat`);
    socketRef.current = socket;
    socket.addEventListener("open", () => setConnected(true));
    socket.addEventListener("close", () => setConnected(false));
    socket.addEventListener("error", () => {
      setConnected(false);
      onError("Live chat is temporarily unavailable.");
    });
    socket.addEventListener("message", (event) => {
      let packet:
        | { type: "message"; message: ChatMessage }
        | { type: "presence"; users: ChatUser[] }
        | { type: "error"; error: string };
      try {
        packet = JSON.parse(String(event.data)) as typeof packet;
      } catch {
        onError("Received an invalid chat update.");
        return;
      }
      if (packet.type === "message") {
        setMessages((current) => [...current.filter((item) => item.id !== packet.message.id), packet.message].slice(-100));
      } else if (packet.type === "presence") {
        setPeople(packet.users);
      } else if (packet.type === "error") {
        onError(packet.error);
      }
    });
    return () => {
      active = false;
      socket.close();
      socketRef.current = null;
    };
  }, [onError, refreshPeople]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body || !socketRef.current || socketRef.current.readyState !== WebSocket.OPEN || sending) return;
    setSending(true);
    socketRef.current.send(JSON.stringify({ type: "message", body }));
    setDraft("");
    window.setTimeout(() => setSending(false), 350);
  };

  const onlineCount = people.filter((person) => person.online).length;

  return (
    <section className="content-page chat-page">
      <PageHeading eyebrow="The Fanny community" title="Little chats, big smiles" subtitle="Say hello and catch up with everyone." icon={<MessageCircle size={23} />} />
      <div className="chat-layout">
        <aside className="people-panel panel">
          <div className="people-heading"><div><h2>People</h2><p>{onlineCount} online</p></div><span className="live-pill"><i /> Live</span></div>
          <div className="people-list">
            {people.map((person) => (
              <div className="person-row" key={person.id}>
                <span className={`avatar${person.id === user.id ? " avatar-own" : ""}`}>{person.username.slice(0, 1).toUpperCase()}</span>
                <span className="person-name">{person.username}{person.id === user.id && <small>you</small>}</span>
                <span className={`presence-dot${person.online ? "" : " offline"}`} title={person.online ? "Online" : "Offline"} />
              </div>
            ))}
            {people.length === 0 && <p className="empty-copy">No members just yet.</p>}
          </div>
          <div className="people-footer"><Shield size={14} /> Be kind. Keep it friendly.</div>
        </aside>
        <div className="chat-panel panel">
          <div className="chat-topline">
            <div className="chat-room-avatar"><MessageSquareText size={19} /></div>
            <div><h2>Community lounge</h2><p><span className={`presence-dot${connected ? "" : " offline"}`} /> {connected ? "Connected and ready" : "Connecting to chat…"}</p></div>
          </div>
          <div className="message-list" ref={listRef} aria-live="polite">
            {messages.length === 0 ? (
              <div className="chat-empty"><span className="empty-bubble"><MessageCircle size={23} /></span><strong>It’s a little quiet in here</strong><span>Start the conversation with a friendly hello.</span></div>
            ) : messages.map((message) => (
              <article className={`message-row${message.userId === user.id ? " message-own" : ""}`} key={message.id}>
                <span className="avatar message-avatar">{message.username.slice(0, 1).toUpperCase()}</span>
                <div className="message-body">
                  <div className="message-meta"><strong>{message.username}</strong><time dateTime={message.createdAt}>{friendlyDate(message.createdAt)}</time></div>
                  <p>{message.body}</p>
                </div>
              </article>
            ))}
          </div>
          <form className="chat-compose" onSubmit={send}>
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value.slice(0, 1000))}
              maxLength={1000}
              placeholder={connected ? "Write a little something…" : "Waiting for chat to connect…"}
              aria-label="Chat message"
              disabled={!connected}
            />
            <span className="character-count">{draft.length}/1000</span>
            <button className="send-button" disabled={!draft.trim() || !connected || sending} aria-label="Send message"><Send size={17} /></button>
          </form>
        </div>
      </div>
    </section>
  );
}

function SettingsPage({ onError }: { onError: (message: string) => void }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onError("");
    setSaved(false);
    if (newPassword !== confirmPassword) {
      onError("Your new passwords don’t match.");
      return;
    }
    setBusy(true);
    try {
      await api("/api/auth/password", {
        method: "PATCH",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSaved(true);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not update your password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="content-page settings-page">
      <PageHeading eyebrow="Make it yours" title="Your settings" subtitle="A few little things to keep your account feeling right." icon={<Settings size={23} />} />
      <div className="settings-grid">
        <section className="settings-card panel">
          <div className="settings-card-icon"><LockKeyhole size={20} /></div>
          <div className="settings-card-heading"><h2>Change password</h2><p>Choose a password you haven’t used elsewhere.</p></div>
          <form className="settings-form" onSubmit={changePassword}>
            <label htmlFor="current-password">Current password</label>
            <input id="current-password" type="password" autoComplete="current-password" minLength={8} required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
            <label htmlFor="new-password">New password</label>
            <input id="new-password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
            <label htmlFor="confirm-password">Confirm new password</label>
            <input id="confirm-password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
            {saved && <p className="success-message"><Check size={15} /> Password updated successfully.</p>}
            <button className="primary-button" disabled={busy}>{busy ? "Saving…" : "Save new password"} <Check size={16} /></button>
          </form>
        </section>
        <section className="settings-card settings-info panel">
          <div className="settings-card-icon settings-icon-light"><ShieldCheck size={20} /></div>
          <h2>Your account, kept safe</h2>
          <p>Your password is one-way hashed before it is stored. Your account session is protected by a secure, HTTP-only cookie.</p>
          <div className="privacy-badge"><Shield size={16} /> Fanny never displays your password</div>
        </section>
      </div>
    </section>
  );
}

function AdminPage({ onError }: { onError: (message: string) => void }) {
  const [overview, setOverview] = useState<{ users: number; joinedToday: number; banned: number; messages: number; online: number } | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [busyUser, setBusyUser] = useState<number | null>(null);

  const loadAdminData = useCallback(async () => {
    try {
      const [stats, directory] = await Promise.all([
        api<typeof overview>("/api/admin/overview"),
        api<{ users: AdminUser[] }>("/api/admin/users"),
      ]);
      setOverview(stats);
      setUsers(directory.users);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not load the admin dashboard.");
    }
  }, [onError]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const toggleBan = async (account: AdminUser) => {
    setBusyUser(account.id);
    try {
      await api(`/api/admin/users/${account.id}/ban`, {
        method: "PATCH",
        body: JSON.stringify({ banned: !account.banned }),
      });
      await loadAdminData();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not update that account.");
    } finally {
      setBusyUser(null);
    }
  };

  return (
    <section className="content-page admin-page">
      <PageHeading eyebrow="A little behind-the-scenes" title="Admin panel" subtitle="Community overview and account management." icon={<ShieldCheck size={23} />} />
      <div className="admin-stats">
        <StatCard icon={<Users size={19} />} label="Registered members" value={overview?.users} detail={`${overview?.joinedToday ?? 0} joined today`} />
        <StatCard icon={<Radio size={19} />} label="Online now" value={overview?.online} detail="Live connections" />
        <StatCard icon={<Ban size={19} />} label="Banned accounts" value={overview?.banned} detail="Access restricted" />
        <StatCard icon={<MessageCircle size={19} />} label="Chat messages" value={overview?.messages} detail="All-time total" />
      </div>
      <section className="admin-table-card panel">
        <div className="table-heading"><div><h2>Community accounts</h2><p>Account details and current connection status.</p></div><span className="member-count">{users.length} members</span></div>
        <div className="account-table-wrap">
          <table className="account-table">
            <thead><tr><th>Member</th><th>Status</th><th>Role</th><th>Joined</th><th>Last active</th><th>Account</th></tr></thead>
            <tbody>
              {users.map((account) => (
                <tr key={account.id}>
                  <td><div className="table-user"><span className="avatar">{account.username.slice(0, 1).toUpperCase()}</span><strong>{account.username}</strong></div></td>
                  <td><span className={`status-label${account.online ? " status-online" : ""}`}><i />{account.online ? "Online" : "Offline"}</span></td>
                  <td><span className={`role-label${account.role === "admin" ? " role-admin" : ""}`}>{account.role}</span></td>
                  <td>{friendlyDate(account.createdAt)}</td>
                  <td>{friendlyDate(account.lastActive)}</td>
                  <td>
                    <button className={`account-action${account.banned ? " action-unban" : ""}`} disabled={busyUser === account.id || account.role === "admin"} onClick={() => void toggleBan(account)}>
                      {account.banned ? <><Check size={14} /> Unban</> : <><Ban size={14} /> Ban</>}
                    </button>
                  </td>
                </tr>
              ))}
              {users.length === 0 && <tr><td className="table-empty" colSpan={6}>No accounts to show yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="admin-note"><Shield size={14} /> Admin permissions are checked by the server for every dashboard action.</p>
      </section>
    </section>
  );
}

function StatCard({ icon, label, value, detail }: { icon: ReactNode; label: string; value?: number; detail: string }) {
  return (
    <article className="stat-card panel">
      <span className="stat-icon">{icon}</span>
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value ?? "—"}</strong>
      <span className="stat-detail">{detail}</span>
    </article>
  );
}

function PageHeading({ eyebrow, title, subtitle, icon }: { eyebrow: string; title: string; subtitle: string; icon: ReactNode }) {
  return (
    <div className="page-heading">
      <div className="heading-icon">{icon}</div>
      <div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="heading-subtitle">{subtitle}</p></div>
    </div>
  );
}

export default App;
