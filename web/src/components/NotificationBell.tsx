import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, CheckCheck, ExternalLink, Settings2, Volume2, VolumeX, BellRing, AlertCircle } from "lucide-react";
import { api } from "../lib/api";

export interface EmpNotificationItem {
  id: string;
  eventType: "FINE_ISSUED" | "FINE_CANCELLED" | "FINE_REFUNDED" | "CONDUCT_REPORT_SHARED" | "GENERAL";
  title: string;
  body: string;
  actionUrl: string | null;
  entityType: string | null;
  entityId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface EmpNotificationPreferences {
  inAppEnabled: boolean;
  browserPushEnabled: boolean;
  soundEnabled: boolean;
}

function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(740, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(988, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // Ignore autoplay / audio context restrictions
  }
}

function eventBadge(eventType: EmpNotificationItem["eventType"]) {
  switch (eventType) {
    case "FINE_ISSUED":
      return { label: "Fine Issued", cls: "bg-teal-50 text-[#0F766E] border-teal-200" };
    case "FINE_CANCELLED":
      return { label: "Fine Cancelled", cls: "bg-slate-100 text-slate-700 border-slate-200" };
    case "FINE_REFUNDED":
      return { label: "Refunded", cls: "bg-violet-50 text-violet-700 border-violet-200" };
    case "CONDUCT_REPORT_SHARED":
      return { label: "Conduct Report", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" };
    default:
      return { label: "Notice", cls: "bg-blue-50 text-blue-700 border-blue-200" };
  }
}

export function NotificationBell({ announcementsPath }: { announcementsPath?: string }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [items, setItems] = useState<EmpNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [prefs, setPrefs] = useState<EmpNotificationPreferences>({
    inAppEnabled: true,
    browserPushEnabled: false,
    soundEnabled: false,
  });
  const [permissionState, setPermissionState] = useState<NotificationPermission | "unsupported">(() =>
    typeof window !== "undefined" && "Notification" in window ? window.Notification.permission : "unsupported",
  );
  const [pushMessage, setPushMessage] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);

  async function loadNotifications() {
    try {
      const res = await api<{
        items: EmpNotificationItem[];
        unreadCount: number;
        preferences: EmpNotificationPreferences;
      }>("/api/v1/notifications?limit=30");
      setItems(res.items ?? []);
      setUnreadCount(res.unreadCount ?? 0);
      if (res.preferences) setPrefs(res.preferences);
      for (const n of res.items ?? []) seenIdsRef.current.add(n.id);
      initializedRef.current = true;
    } catch {
      // Ignore transient poll errors
    }
  }

  useEffect(() => {
    void loadNotifications();
    const timer = window.setInterval(async () => {
      try {
        const res = await api<{ unreadCount: number; latest: EmpNotificationItem[] }>("/api/v1/notifications/unread-count");
        setUnreadCount(res.unreadCount ?? 0);
        if (initializedRef.current && res.latest?.length) {
          const fresh = res.latest.filter((n) => !seenIdsRef.current.has(n.id));
          if (fresh.length > 0) {
            for (const n of fresh) seenIdsRef.current.add(n.id);
            if (prefs.soundEnabled) playNotificationChime();
            if (
              prefs.browserPushEnabled &&
              typeof window !== "undefined" &&
              "Notification" in window &&
              window.Notification.permission === "granted"
            ) {
              for (const n of fresh.slice(0, 2)) {
                const notif = new window.Notification(n.title, { body: n.body });
                if (n.actionUrl) {
                  notif.onclick = () => {
                    window.focus();
                    navigate(n.actionUrl!);
                  };
                }
              }
            }
            if (open) void loadNotifications();
          }
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 30000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.soundEnabled, prefs.browserPushEnabled, open]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  async function markReadAndOpen(item: EmpNotificationItem) {
    if (!item.readAt) {
      try {
        await api(`/api/v1/notifications/${item.id}/read`, { method: "POST" });
        setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, readAt: new Date().toISOString() } : x)));
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        // Continue navigation even if mark-read fails
      }
    }
    setOpen(false);
    if (item.actionUrl) {
      navigate(item.actionUrl);
    }
  }

  async function markAllRead() {
    try {
      await api("/api/v1/notifications/read-all", { method: "POST" });
      const nowIso = new Date().toISOString();
      setItems((prev) => prev.map((x) => ({ ...x, readAt: x.readAt ?? nowIso })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  }

  async function savePreferences(next: Partial<EmpNotificationPreferences>) {
    const merged = { ...prefs, ...next };
    setPrefs(merged);
    try {
      await api("/api/v1/notifications/preferences", {
        method: "PUT",
        body: JSON.stringify(merged),
      });
    } catch {
      // ignore
    }
  }

  async function toggleBrowserPush() {
    setPushMessage("");
    if (typeof window === "undefined" || !("Notification" in window)) {
      setPermissionState("unsupported");
      setPushMessage("Your browser does not support desktop push notifications.");
      return;
    }

    if (prefs.browserPushEnabled) {
      await savePreferences({ browserPushEnabled: false });
      return;
    }

    if (window.Notification.permission === "denied") {
      setPermissionState("denied");
      setPushMessage("Notifications are blocked in your browser. Click the site lock icon in the address bar and allow Notifications, then try again.");
      return;
    }

    const result =
      window.Notification.permission === "granted"
        ? "granted"
        : await window.Notification.requestPermission();
    setPermissionState(result);

    if (result !== "granted") {
      setPushMessage("Browser notification permission was not granted.");
      return;
    }

    if ("serviceWorker" in navigator) {
      try {
        await navigator.serviceWorker.register("/sw.js");
      } catch {
        // Service worker optional for foreground Web Notifications
      }
    }
    await savePreferences({ browserPushEnabled: true });
    setPushMessage("Browser notifications enabled.");
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadNotifications();
        }}
        className="relative grid h-9 w-9 place-items-center rounded-xl border border-blue-200/80 bg-white text-blue-600 shadow-xs hover:border-blue-300 hover:bg-blue-50/50 transition-colors cursor-pointer"
        title="Notifications"
        aria-label="Open notifications"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white shadow-xs">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-88 sm:w-96 rounded-2xl border border-slate-200 bg-white shadow-2xl z-50 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 bg-slate-50/70">
            <div>
              <h3 className="text-xs font-extrabold text-slate-900">Notifications</h3>
              <p className="text-[11px] text-slate-500">{unreadCount} unread</p>
            </div>
            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <CheckCheck className="h-3 w-3 text-[#0F766E]" />
                  <span>Mark all read</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowPrefs((v) => !v)}
                className={`rounded-lg border p-1.5 transition cursor-pointer ${
                  showPrefs ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
                title="Notification settings"
                aria-label="Notification settings"
              >
                <Settings2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {showPrefs && (
            <div className="border-b border-slate-100 bg-slate-50/50 p-3.5 space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Notification Preferences</div>

              <label className="flex items-center justify-between text-xs font-semibold text-slate-700 cursor-pointer">
                <span className="inline-flex items-center gap-1.5">
                  <Bell className="h-3.5 w-3.5 text-blue-600" />
                  In-App Notifications
                </span>
                <input
                  type="checkbox"
                  checked={prefs.inAppEnabled}
                  onChange={(e) => void savePreferences({ inAppEnabled: e.target.checked })}
                  className="h-4 w-4 accent-blue-600"
                />
              </label>

              <label className="flex items-center justify-between text-xs font-semibold text-slate-700 cursor-pointer">
                <span className="inline-flex items-center gap-1.5">
                  {prefs.soundEnabled ? <Volume2 className="h-3.5 w-3.5 text-[#0F766E]" /> : <VolumeX className="h-3.5 w-3.5 text-slate-400" />}
                  Notification Sound
                </span>
                <input
                  type="checkbox"
                  checked={prefs.soundEnabled}
                  onChange={(e) => void savePreferences({ soundEnabled: e.target.checked })}
                  className="h-4 w-4 accent-[#0F766E]"
                />
              </label>

              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span className="inline-flex items-center gap-1.5">
                  <BellRing className="h-3.5 w-3.5 text-indigo-600" />
                  Browser Push ({permissionState})
                </span>
                <button
                  type="button"
                  onClick={() => void toggleBrowserPush()}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                    prefs.browserPushEnabled
                      ? "bg-[#0F766E] text-white"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {prefs.browserPushEnabled ? "Enabled" : "Enable"}
                </button>
              </div>

              {pushMessage && (
                <div className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{pushMessage}</span>
                </div>
              )}
            </div>
          )}

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {items.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No notifications yet.
              </div>
            ) : (
              items.map((item) => {
                const badge = eventBadge(item.eventType);
                return (
                  <div
                    key={item.id}
                    className={`p-3.5 transition ${item.readAt ? "bg-white" : "bg-blue-50/40"}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {new Date(item.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="mt-1.5 text-xs font-bold text-slate-900">{item.title}</div>
                    <p className="mt-0.5 text-[11px] text-slate-600 leading-relaxed">{item.body}</p>
                    <div className="mt-2 flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => void markReadAndOpen(item)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
                      >
                        <span>View Details</span>
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {announcementsPath && (
            <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-center">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate(announcementsPath);
                }}
                className="text-[11px] font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                View School Announcements →
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
