"use client";

import { useCallback, useEffect, useState } from "react";
import Dashboard from "@/components/admin/Dashboard";
import OrdersAdmin from "@/components/admin/OrdersAdmin";
import ProductsAdmin from "@/components/admin/ProductsAdmin";
import type { Session } from "@/components/admin/types";
import { ADMIN_PASSWORD, adminPasswordFp, GITHUB_REPO, ghVerify } from "@/lib/admin";

// Сессия админки: живёт только в localStorage браузера владельца (см. components/admin/types).
const LS_KEY = "oktashop_admin_v1";
// Сколько живёт сессия до повторного ввода пароля (7 дней).
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
type Tab = "dash" | "products" | "orders";

const TABS: { id: Tab; label: string }[] = [
  { id: "dash", label: "ДАШБОРД" },
  { id: "products", label: "ТОВАРЫ" },
  { id: "orders", label: "ЗАКАЗЫ" },
];

export default function AdminPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [restored, setRestored] = useState(false);
  const [tab, setTab] = useState<Tab>("dash");

  // Восстановление сессии после перезагрузки: только если отпечаток пароля совпадает
  // и сессия не старше SESSION_MS. Сменил пароль → нужно вводить его заново.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const s = JSON.parse(raw) as Session & { pv?: string; at?: number };
        const fresh = s.pv === adminPasswordFp(ADMIN_PASSWORD);
        const young = Date.now() - (s.at ?? 0) < SESSION_MS;
        if (fresh && young) {
          setSession(s);
        } else {
          localStorage.removeItem(LS_KEY);
        }
      }
    } catch {
      localStorage.removeItem(LS_KEY);
    }
    setRestored(true);
  }, []);

  const login = useCallback((s: Session) => {
    localStorage.setItem(
      LS_KEY,
      JSON.stringify({ ...s, pv: adminPasswordFp(ADMIN_PASSWORD), at: Date.now() })
    );
    setSession(s);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(LS_KEY);
    setSession(null);
    setTab("dash");
  }, []);

  if (!restored) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-void font-mono text-dirty">
        ЗАГРУЗКА…
      </main>
    );
  }

  if (!session) return <LoginScreen onLogin={login} />;

  return (
    <main className="min-h-screen bg-void text-dirty">
      <header className="sticky top-0 z-20 border-b border-dirty/10 bg-void/95 px-5 py-4 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <span className="font-anton text-2xl tracking-wide">
              OKTASHOP<span className="text-lime">®</span>
            </span>
            <span className="font-mono text-[10px] tracking-[0.3em] text-dirty/50">
              АДМИНКА
            </span>
          </div>

          <nav className="flex gap-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`px-4 py-2 font-mono text-[11px] tracking-[0.15em] transition-colors ${
                  tab === t.id
                    ? "bg-lime text-void"
                    : "text-dirty/60 hover:text-dirty"
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-4 font-mono text-[11px] text-dirty/50">
            <span title={session.login}>
              GITHUB: <span className="text-lime">{session.login || "—"}</span>
            </span>
            <span title={session.workerUrl || "не задан"}>
              WORKER:{" "}
              <span className={session.workerUrl ? "text-lime" : "text-dirty/40"}>
                {session.workerUrl ? "ДА" : "НЕТ"}
              </span>
            </span>
            <button
              onClick={logout}
              className="border border-dirty/20 px-3 py-1 tracking-[0.15em] text-dirty/70 transition-colors hover:border-lime hover:text-lime"
            >
              ВЫЙТИ
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1400px] px-5 py-8">
        {tab === "dash" && <Dashboard session={session} />}
        {tab === "products" && <ProductsAdmin session={session} />}
        {tab === "orders" && <OrdersAdmin session={session} />}
      </div>
    </main>
  );
}

/** Экран входа: пароль + необязательные ключи (GitHub-токен, Worker). */
function LoginScreen({ onLogin }: { onLogin: (s: Session) => void }) {
  const [pass, setPass] = useState("");
  const [token, setToken] = useState("");
  const [workerUrl, setWorkerUrl] = useState("");
  const [workerKey, setWorkerKey] = useState("");
  const [showKeys, setShowKeys] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (pass !== ADMIN_PASSWORD) {
      setError("Неверный пароль");
      return;
    }
    setBusy(true);
    try {
      let login = "";
      if (token.trim()) {
        login = await ghVerify(token.trim()); // проверяем токен сразу
      }
      onLogin({ token: token.trim(), login, workerUrl: workerUrl.trim(), workerKey: workerKey.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-void px-5 text-dirty">
      <form
        onSubmit={submit}
        className="w-full max-w-md border border-dirty/10 bg-asphalt/30 p-8"
      >
        <h1 className="font-anton text-4xl leading-none">
          OKTASHOP<span className="text-lime">.</span>
        </h1>
        <p className="mt-1 font-mono text-[11px] tracking-[0.3em] text-dirty/50">
          АДМИН-ПАНЕЛЬ
        </p>

        <label className="mt-8 block font-mono text-[11px] tracking-[0.2em] text-dirty/60">
          ПАРОЛЬ
        </label>
        <input
          type="password"
          value={pass}
          onChange={(e) => setPass(e.target.value)}
          autoFocus
          className="mt-2 w-full border border-dirty/20 bg-void px-4 py-3 font-mono text-sm text-dirty outline-none focus:border-lime"
        />

        <button
          type="button"
          onClick={() => setShowKeys((v) => !v)}
          className="mt-4 font-mono text-[11px] tracking-[0.15em] text-dirty/50 hover:text-lime"
        >
          {showKeys ? "— СКРЫТЬ КЛЮЧИ" : "+ ПОДКЛЮЧИТЬ GITHUB И ЗАКАЗЫ"}
        </button>

        {showKeys && (
          <div className="mt-3 space-y-3 border-l-2 border-lime/50 pl-4">
            <div>
              <label className="block font-mono text-[10px] tracking-[0.15em] text-dirty/60">
                GITHUB-ТОКЕН (PAT, права repo) — для изменения товаров
              </label>
              <input
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="github_pat_…"
                className="mt-1 w-full border border-dirty/20 bg-void px-3 py-2 font-mono text-xs text-dirty outline-none focus:border-lime"
              />
            </div>
            <div>
              <label className="block font-mono text-[10px] tracking-[0.15em] text-dirty/60">
                WORKER URL — для заказов
              </label>
              <input
                value={workerUrl}
                onChange={(e) => setWorkerUrl(e.target.value)}
                placeholder="https://oktashop-order.xxx.workers.dev"
                className="mt-1 w-full border border-dirty/20 bg-void px-3 py-2 font-mono text-xs text-dirty outline-none focus:border-lime"
              />
            </div>
            <div>
              <label className="block font-mono text-[10px] tracking-[0.15em] text-dirty/60">
                ADMIN-КЛЮЧ WORKER (ADMIN_KEY)
              </label>
              <input
                type="password"
                value={workerKey}
                onChange={(e) => setWorkerKey(e.target.value)}
                className="mt-1 w-full border border-dirty/20 bg-void px-3 py-2 font-mono text-xs text-dirty outline-none focus:border-lime"
              />
            </div>
          </div>
        )}

        {error && (
          <p className="mt-4 font-mono text-xs text-[#ff5c5c]">{error}</p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="mt-6 w-full bg-lime px-6 py-4 font-mono text-[11px] tracking-[0.25em] text-void transition-colors hover:bg-dirty disabled:opacity-50"
        >
          {busy ? "ПРОВЕРКА…" : "ВОЙТИ"}
        </button>

        <p className="mt-4 font-mono text-[10px] leading-relaxed text-dirty/40">
          Токен и ключи хранятся только в этом браузере (localStorage). Без
          токена доступен просмотр статистики, но не изменение товаров.
          Репозиторий: {GITHUB_REPO}.
        </p>
      </form>
    </main>
  );
}
