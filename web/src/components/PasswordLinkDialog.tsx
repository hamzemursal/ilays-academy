import { useState } from "react";
import { Check, Copy, Link2, Mail, MessageCircle, ShieldCheck, User, X } from "lucide-react";

export function passwordLinkUrl(path: string) {
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return `${window.location.origin}${path.startsWith("/") ? path : `/${path}`}`;
}

export function PasswordLinkDialog({
  url,
  email,
  name,
  onClose,
}: {
  url: string;
  email?: string;
  name?: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const whatsApp = `https://wa.me/?text=${encodeURIComponent(`Set your new password here: ${url}`)}`;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 backdrop-blur-xs p-4" onClick={onClose}>
      <div
        className="w-full max-w-lg overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-700 px-6 py-5 text-white">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/25">
              <Link2 className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="text-lg font-bold tracking-tight">Portal Password Link Ready</h3>
              <p className="text-xs text-blue-100 mt-0.5">
                One-time setup link — expires automatically after password is saved.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="rounded-xl p-1.5 text-blue-100 hover:bg-white/15 hover:text-white transition cursor-pointer"
            onClick={onClose}
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Recipient Identity Card */}
          {(name || email) && (
            <div className="rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50/80 to-indigo-50/40 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                  Recipient Account
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                  <ShieldCheck className="h-3 w-3" />
                  Single-Use Link
                </span>
              </div>
              <div className="grid gap-2">
                {name && (
                  <div className="flex items-center gap-2.5 text-sm">
                    <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white text-blue-600 shadow-2xs border border-blue-100">
                      <User className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Name</div>
                      <div className="font-bold text-slate-900 truncate">{name}</div>
                    </div>
                  </div>
                )}
                {email && (
                  <div className="flex items-center gap-2.5 text-sm">
                    <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white text-indigo-600 shadow-2xs border border-indigo-100">
                      <Mail className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Email</div>
                      <div className="font-mono text-xs font-semibold text-slate-800 truncate">{email}</div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* One-time Link Box (read-only, no direct open button) */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/90 px-4 py-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">One-Time Setup Link</p>
            <p className="mt-1.5 select-all break-all font-mono text-xs leading-5 text-slate-700">
              {url}
            </p>
          </div>

          <p className="text-xs leading-5 text-slate-500">
            Copy this link or send it via WhatsApp to the account holder. Do not open it yourself so the one-time token stays valid for the user.
          </p>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
              onClick={onClose}
            >
              Close
            </button>
            <a
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 transition"
              href={whatsApp}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle className="h-4 w-4" />
              Send on WhatsApp
            </a>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-500 shadow-xs transition cursor-pointer"
              onClick={() => {
                void navigator.clipboard.writeText(url).then(() => setCopied(true)).catch(() => {
                  const area = document.createElement("textarea");
                  area.value = url;
                  area.setAttribute("readonly", "");
                  area.style.position = "fixed";
                  area.style.left = "-9999px";
                  document.body.appendChild(area);
                  area.select();
                  const ok = document.execCommand("copy");
                  area.remove();
                  if (ok) setCopied(true);
                });
              }}
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied!" : "Copy link"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
