import { Building2, Mail, MapPin, Phone, PhoneCall, Send } from "lucide-react";

export type BranchContactInfo = {
  id: string;
  publicId?: string | null;
  name: string;
  branchName: string;
  branchNameSomali: string;
  institutionName: string;
  displayName: string;
  location: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
};

function sanitizeTel(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/[^\d+]/g, "");
  return cleaned.length >= 3 ? cleaned : null;
}

function sanitizeEmail(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? trimmed : null;
}

export function BranchContactCard({
  contact,
  title = "Branch Contact Details",
  subtitle = "Direct office contact for your current active branch",
  emptyMessage = "No active branch enrollment found.",
}: {
  contact: BranchContactInfo | null | undefined;
  title?: string;
  subtitle?: string;
  emptyMessage?: string;
}) {
  if (!contact) {
    return (
      <section className="rounded-xl border border-dashed border-slate-200 bg-white p-3.5 text-center shadow-2xs">
        <p className="text-xs font-medium text-slate-500">{emptyMessage}</p>
      </section>
    );
  }

  const telHref = sanitizeTel(contact.contactPhone);
  const mailHref = sanitizeEmail(contact.contactEmail);

  return (
    <section className="rounded-xl border border-blue-200/80 bg-gradient-to-br from-blue-50/45 via-slate-50/70 to-white p-3 shadow-2xs">
      {/* Header + Quick Action Buttons */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between pb-2.5 border-b border-blue-100/70">
        <div className="flex items-center gap-2 min-w-0">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-blue-600 text-white shadow-2xs">
            <Building2 className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-900 truncate">
                {title}
              </h3>
              <span className="rounded-md bg-blue-100/80 px-1.5 py-0.5 text-[10px] font-bold text-blue-800 border border-blue-200/70 truncate">
                {contact.branchNameSomali}
              </span>
            </div>
            <p className="text-[10px] sm:text-[11px] text-slate-500 truncate">{subtitle}</p>
          </div>
        </div>

        {/* Call Now & Send Email actions */}
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5 shrink-0">
          {telHref ? (
            <a
              href={`tel:${telHref}`}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-2xs hover:bg-blue-700 transition-colors"
            >
              <PhoneCall className="h-3 w-3 shrink-0" />
              <span>Call Now</span>
            </a>
          ) : (
            <span className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 cursor-not-allowed">
              <PhoneCall className="h-3 w-3 shrink-0" />
              <span>Call Now</span>
            </span>
          )}

          {mailHref ? (
            <a
              href={`mailto:${encodeURIComponent(mailHref)}`}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-blue-700 shadow-2xs hover:bg-blue-50 transition-colors"
            >
              <Send className="h-3 w-3 shrink-0" />
              <span>Send Email</span>
            </a>
          ) : (
            <span className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 cursor-not-allowed">
              <Send className="h-3 w-3 shrink-0" />
              <span>Send Email</span>
            </span>
          )}
        </div>
      </div>

      {/* Inner Mini-Cards */}
      <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="rounded-lg border border-blue-100/90 bg-white px-2.5 py-1.5 shadow-2xs">
          <div className="flex items-center gap-1 text-[10px] font-semibold text-blue-700/80">
            <MapPin className="h-3 w-3 text-blue-600 shrink-0" />
            <span>Branch &amp; Location</span>
          </div>
          <p className="mt-0.5 text-xs font-bold text-slate-900 truncate" title={contact.displayName}>
            {contact.displayName}
          </p>
          <p className="text-[10px] text-slate-500 truncate" title={contact.location ?? "Address not set"}>
            {contact.location || "Address not provided"}
          </p>
        </div>

        <div className="rounded-lg border border-emerald-100/90 bg-white px-2.5 py-1.5 shadow-2xs">
          <div className="flex items-center gap-1 text-[10px] font-semibold text-emerald-700/80">
            <Phone className="h-3 w-3 text-emerald-600 shrink-0" />
            <span>Contact Phone</span>
          </div>
          <p className="mt-0.5 text-xs font-bold text-slate-900 truncate" title={contact.contactPhone ?? "Not provided"}>
            {contact.contactPhone || "Not provided"}
          </p>
          <p className="text-[10px] text-slate-500 truncate">
            {telHref ? "Tap Call Now to dial" : "No phone configured"}
          </p>
        </div>

        <div className="rounded-lg border border-indigo-100/90 bg-white px-2.5 py-1.5 shadow-2xs">
          <div className="flex items-center gap-1 text-[10px] font-semibold text-indigo-700/80">
            <Mail className="h-3 w-3 text-indigo-600 shrink-0" />
            <span>Contact Email</span>
          </div>
          <p className="mt-0.5 text-xs font-bold text-slate-900 truncate" title={contact.contactEmail ?? "Not provided"}>
            {contact.contactEmail || "Not provided"}
          </p>
          <p className="text-[10px] text-slate-500 truncate">
            {mailHref ? "Tap Send Email to write" : "No email configured"}
          </p>
        </div>
      </div>
    </section>
  );
}
