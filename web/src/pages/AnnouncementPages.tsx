import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Archive,
  Bell,
  Bold,
  Building2,
  Clock,
  Italic,
  List,
  ListOrdered,
  Megaphone,
  Minus,
  Palette,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
  Underline,
  Users,
  X,
} from "lucide-react";
import { api } from "../lib/api";

type Announcement = {
  id: string;
  title: string;
  body: string;
  status: "PUBLISHED" | "DRAFT" | "ARCHIVED" | string;
  priority: "NORMAL" | "HIGH" | "URGENT" | string;
  audience: "ALL" | "PARENTS" | "TEACHERS" | "STAFF" | "STUDENTS" | "ALUMNI" | string;
  audiences?: string[];
  siblingIds?: string[];
  pinned: boolean;
  publishAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  schoolId?: string;
  schoolName?: string;
  schoolCode?: string;
};

type BranchOption = {
  id: string;
  name: string;
  code: string;
  orgName: string;
};

const audienceLabels: Record<string, string> = {
  ALL: "All Active Members",
  PARENTS: "Parents",
  TEACHERS: "Teachers",
  STAFF: "Staff & Accountants",
  STUDENTS: "Students",
  ALUMNI: "Alumni",
};

const audienceOptions: Array<{ value: string; label: string; hint: string }> = [
  { value: "ALL", label: "All Active Branch Members", hint: "Students, Parents, Teachers & Staff" },
  { value: "TEACHERS", label: "Teachers", hint: "Active branch teachers" },
  { value: "STAFF", label: "Staff & Accountants", hint: "Active staff & finance team" },
  { value: "PARENTS", label: "Parents / Guardians", hint: "Parents of active students" },
  { value: "STUDENTS", label: "Students", hint: "Active enrolled students" },
  { value: "ALUMNI", label: "Alumni", hint: "Graduated students" },
];

const editorColors = [
  { label: "Dark Slate", hex: "#0f172a" },
  { label: "Blue", hex: "#2563eb" },
  { label: "Emerald", hex: "#059669" },
  { label: "Amber", hex: "#d97706" },
  { label: "Rose", hex: "#e11d48" },
  { label: "Purple", hex: "#7c3aed" },
];

function sanitizeHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");
}

function isHtmlBody(text: string): boolean {
  return /<(p|b|strong|i|em|u|hr|ul|ol|li|div|br|span|font|h[1-6])\b/i.test(text);
}

function FormattedAnnouncementBody({ body }: { body: string }) {
  if (!isHtmlBody(body)) {
    return (
      <p className="mt-2 text-xs sm:text-sm text-slate-600 whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
        {body}
      </p>
    );
  }
  return (
    <div
      className="mt-2 text-xs sm:text-sm text-slate-700 break-words [overflow-wrap:anywhere] leading-relaxed space-y-1.5 [&_hr]:my-3 [&_hr]:border-slate-200 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_b]:font-bold [&_strong]:font-bold"
      dangerouslySetInnerHTML={{ __html: sanitizeHtml(body) }}
    />
  );
}

function RichTextEditor({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const [showColors, setShowColors] = useState(false);

  useEffect(() => {
    if (editorRef.current && editorRef.current.innerHTML !== value) {
      editorRef.current.innerHTML = value;
    }
  }, [value]);

  function exec(command: string, arg?: string) {
    editorRef.current?.focus();
    document.execCommand(command, false, arg);
    if (editorRef.current) {
      onChange(editorRef.current.innerHTML);
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden focus-within:border-[#2563eb] focus-within:ring-2 focus-within:ring-blue-100 transition">
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-100 bg-slate-50/90 px-2.5 py-1.5">
        <button
          type="button"
          onClick={() => exec("bold")}
          className="rounded-lg p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 hover:shadow-2xs transition"
          title="Bold"
        >
          <Bold className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => exec("italic")}
          className="rounded-lg p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 hover:shadow-2xs transition"
          title="Italic"
        >
          <Italic className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => exec("underline")}
          className="rounded-lg p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 hover:shadow-2xs transition"
          title="Underline"
        >
          <Underline className="h-3.5 w-3.5" />
        </button>

        <span className="mx-1 h-4 w-px bg-slate-200" />

        <button
          type="button"
          onClick={() => exec("insertUnorderedList")}
          className="rounded-lg p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 hover:shadow-2xs transition"
          title="Bullet List"
        >
          <List className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => exec("insertOrderedList")}
          className="rounded-lg p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 hover:shadow-2xs transition"
          title="Numbered List"
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => exec("insertHorizontalRule")}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-white hover:text-slate-900 hover:shadow-2xs transition"
          title="Insert Horizontal Line"
        >
          <Minus className="h-3.5 w-3.5" />
          <span>Line</span>
        </button>

        <span className="mx-1 h-4 w-px bg-slate-200" />

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowColors((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-white hover:text-slate-900 hover:shadow-2xs transition"
            title="Text Color"
          >
            <Palette className="h-3.5 w-3.5 text-indigo-600" />
            <span>Color</span>
          </button>
          {showColors && (
            <div className="absolute left-0 top-full z-20 mt-1 flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
              {editorColors.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => {
                    exec("foreColor", c.hex);
                    setShowColors(false);
                  }}
                  title={c.label}
                  className="h-5 w-5 rounded-full border border-slate-200 transition hover:scale-110"
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder ?? "Write your professional announcement here..."}
        onInput={(e) => onChange(e.currentTarget.innerHTML)}
        className="min-h-[150px] max-h-[320px] overflow-y-auto px-3.5 py-2.5 text-xs sm:text-sm text-slate-800 outline-none empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400 [&_hr]:my-2.5 [&_hr]:border-slate-200 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
      />
    </div>
  );
}

function AnnouncementCard({
  row,
  onEdit,
  onPublish,
  onUnpublish,
  onArchive,
  onTogglePin,
  onDelete,
  showBranch,
}: {
  row: Announcement;
  onEdit: (row: Announcement) => void;
  onPublish: (row: Announcement) => void;
  onUnpublish: (row: Announcement) => void;
  onArchive: (row: Announcement) => void;
  onTogglePin: (row: Announcement) => void;
  onDelete: (row: Announcement) => void;
  showBranch?: boolean;
}) {
  const isPinned = row.pinned;
  const isUrgent = row.priority === "URGENT";
  const isHigh = row.priority === "HIGH";

  const priorityBadge = isUrgent
    ? "bg-rose-50 text-rose-700 border-rose-200"
    : isHigh
      ? "bg-amber-50 text-amber-700 border-amber-200"
      : "bg-slate-100 text-slate-600 border-slate-200";

  const statusBadge =
    row.status === "PUBLISHED"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : row.status === "DRAFT"
        ? "bg-slate-100 text-slate-600 border-slate-200"
        : "bg-purple-50 text-purple-700 border-purple-200";

  const formattedDate = new Date(row.createdAt).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <article
      className={`relative overflow-hidden rounded-2xl border bg-white p-5 shadow-xs transition-all hover:border-blue-200 ${
        isPinned ? "border-amber-200/90 ring-1 ring-amber-100" : "border-slate-200/80"
      }`}
    >
      {isPinned && (
        <div className="mb-2.5 inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 border border-amber-200/60">
          <Pin className="h-3 w-3 fill-amber-500" />
          <span>PINNED TO TOP</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            {showBranch && row.schoolName && (
              <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                <Building2 className="h-2.5 w-2.5" />
                {row.schoolName} {row.schoolCode ? `(${row.schoolCode})` : ""}
              </span>
            )}
            <span className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold ${priorityBadge}`}>
              {row.priority}
            </span>
            {(row.audiences?.length ? row.audiences : [row.audience]).map((aud) => (
              <span
                key={aud}
                className="inline-flex items-center gap-1 rounded-md bg-blue-50 border border-blue-100 px-2 py-0.5 text-[10px] font-bold text-[#2563eb]"
              >
                <Users className="h-2.5 w-2.5" />
                {audienceLabels[aud] ?? aud}
              </span>
            ))}
            <span className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold ${statusBadge}`}>
              {row.status}
            </span>
          </div>

          <h2 className="text-base font-bold text-slate-900 tracking-tight">{row.title}</h2>
          <FormattedAnnouncementBody body={row.body} />

          <div className="mt-4 flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {formattedDate}
            </span>
          </div>
        </div>

        <div className="flex sm:flex-col items-center sm:items-end gap-1.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
          <button
            type="button"
            onClick={() => onEdit(row)}
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition"
            title="Edit Announcement"
          >
            <Pencil className="h-3 w-3" />
            <span>Edit</span>
          </button>

          {row.status === "DRAFT" && (
            <button
              type="button"
              onClick={() => onPublish(row)}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-xs font-bold text-white shadow-2xs transition"
              title="Publish Draft"
            >
              <Send className="h-3 w-3" />
              <span>Publish</span>
            </button>
          )}

          {row.status === "PUBLISHED" && (
            <button
              type="button"
              onClick={() => onUnpublish(row)}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800 transition"
              title="Recall / Unpublish back to Draft"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Unpublish</span>
            </button>
          )}

          {row.status !== "ARCHIVED" && (
            <button
              type="button"
              onClick={() => onArchive(row)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-600 transition"
              title="Archive Announcement"
            >
              <Archive className="h-3 w-3" />
              <span>Archive</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onTogglePin(row)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
              isPinned
                ? "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
            title={isPinned ? "Unpin Notice" : "Pin Notice"}
          >
            <Pin className="h-3 w-3" />
            <span>{isPinned ? "Unpin" : "Pin"}</span>
          </button>

          <button
            type="button"
            onClick={() => onDelete(row)}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-600 transition"
            title="Delete Announcement"
          >
            <Trash2 className="h-3 w-3" />
            <span>Delete</span>
          </button>
        </div>
      </div>
    </article>
  );
}

function AudienceSelector({
  selected,
  onChange,
}: {
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  function toggle(value: string) {
    if (value === "ALL") {
      onChange(["ALL"]);
      return;
    }
    const withoutAll = selected.filter((item) => item !== "ALL");
    const next = withoutAll.includes(value)
      ? withoutAll.filter((item) => item !== value)
      : [...withoutAll, value];
    onChange(next.length ? next : ["ALL"]);
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {audienceOptions.map((opt) => {
        const active = selected.includes(opt.value);
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => toggle(opt.value)}
            className={`flex items-start gap-2.5 rounded-xl border px-3 py-2 text-left transition ${
              active
                ? "border-[#2563eb] bg-blue-50/70 text-slate-900"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            <input
              type="checkbox"
              readOnly
              checked={active}
              className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-[#2563eb]"
            />
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-800">{opt.label}</p>
              <p className="text-[10px] text-slate-500">{opt.hint}</p>
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function SchoolAnnouncementsPage() {
  const [rows, setRows] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingSiblingIds, setEditingSiblingIds] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<"ALL" | "PUBLISHED" | "DRAFT" | "ARCHIVED">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [audienceFilter, setAudienceFilter] = useState("ALL");

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audiences, setAudiences] = useState<string[]>(["ALL"]);
  const [priority, setPriority] = useState<"NORMAL" | "HIGH" | "URGENT">("NORMAL");
  const [pinned, setPinned] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [modalError, setModalError] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    setLoading(true);
    try {
      const data = await api<Announcement[]>("/api/v1/announcements");
      setRows(data);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : "Could not load announcements.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleCreate(publishNow: boolean) {
    const plainText = body.replace(/<[^>]+>/g, "").trim();
    if (!title.trim()) {
      setModalError("Please enter a Title");
      return;
    }
    if (title.trim().length < 3) {
      setModalError("Title must be at least 3 characters long.");
      return;
    }
    if (!plainText) {
      setModalError("Please enter the Message Content before continuing.");
      return;
    }
    if (plainText.length < 3) {
      setModalError("Message content must be at least 3 characters long.");
      return;
    }

    setModalError("");
    setSubmitting(true);
    try {
      if (editingId) {
        await api(`/api/v1/announcements/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify({
            title: title.trim(),
            body: body.trim(),
            audiences,
            siblingIds: editingSiblingIds,
            priority,
            pinned,
            publishNow,
          }),
        });
      } else {
        await api("/api/v1/announcements", {
          method: "POST",
          body: JSON.stringify({
            title: title.trim(),
            body: body.trim(),
            audiences,
            priority,
            pinned,
            publishNow,
          }),
        });
      }

      setTitle("");
      setBody("");
      setAudiences(["ALL"]);
      setPriority("NORMAL");
      setPinned(false);
      setEditingId(null);
      setEditingSiblingIds([]);
      setModalError("");
      setCreateOpen(false);
      setMessage(
        publishNow
          ? "Announcement published successfully."
          : editingId
            ? "Draft updated successfully."
            : "Draft saved successfully.",
      );
      await load();
    } catch (caught) {
      setModalError(caught instanceof Error ? caught.message : "Failed to save announcement.");
    } finally {
      setSubmitting(false);
    }
  }

  function openEditModal(row: Announcement) {
    setError("");
    setModalError("");
    setEditingId(row.id);
    setEditingSiblingIds(row.siblingIds?.length ? row.siblingIds : [row.id]);
    setTitle(row.title);
    setBody(row.body);
    setAudiences(row.audiences?.length ? row.audiences : [row.audience || "ALL"]);
    setPriority((row.priority as "NORMAL" | "HIGH" | "URGENT") || "NORMAL");
    setPinned(Boolean(row.pinned));
    setCreateOpen(true);
  }

  async function handleTogglePin(announcement: Announcement) {
    try {
      await api(`/api/v1/announcements/${announcement.id}/pin`, {
        method: "POST",
        body: JSON.stringify({ pinned: !announcement.pinned, ids: announcement.siblingIds ?? [announcement.id] }),
      });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to update pin status.");
    }
  }

  async function handlePublish(row: Announcement) {
    try {
      await api(`/api/v1/announcements/${row.id}/publish`, {
        method: "POST",
        body: JSON.stringify({ ids: row.siblingIds ?? [row.id] }),
      });
      setMessage("Announcement published.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to publish announcement.");
    }
  }

  async function handleUnpublish(row: Announcement) {
    try {
      await api(`/api/v1/announcements/${row.id}/unpublish`, {
        method: "POST",
        body: JSON.stringify({ ids: row.siblingIds ?? [row.id] }),
      });
      setMessage("Announcement recalled and moved back to Draft for all recipients.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to unpublish announcement.");
    }
  }

  async function handleArchive(row: Announcement) {
    try {
      await api(`/api/v1/announcements/${row.id}/archive`, {
        method: "POST",
        body: JSON.stringify({ ids: row.siblingIds ?? [row.id] }),
      });
      setMessage("Announcement archived.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to archive announcement.");
    }
  }

  async function handleDelete(row: Announcement) {
    if (!confirm("Are you sure you want to permanently delete this announcement?")) return;
    try {
      await api(`/api/v1/announcements/${row.id}`, {
        method: "DELETE",
        body: JSON.stringify({ ids: row.siblingIds ?? [row.id] }),
      });
      setMessage("Announcement deleted.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to delete announcement.");
    }
  }

  const filteredRows = rows.filter((r) => {
    if (activeTab !== "ALL" && r.status !== activeTab) return false;
    const rowAudiences = r.audiences?.length ? r.audiences : [r.audience];
    if (audienceFilter !== "ALL" && !rowAudiences.includes(audienceFilter)) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return r.title.toLowerCase().includes(q) || r.body.toLowerCase().includes(q);
    }
    return true;
  });

  const publishedCount = rows.filter((r) => r.status === "PUBLISHED").length;
  const draftCount = rows.filter((r) => r.status === "DRAFT").length;
  const archivedCount = rows.filter((r) => r.status === "ARCHIVED").length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-[#2563eb]">
            <Megaphone className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Branch Announcements</h1>
            <p className="text-xs text-slate-500">
              Broadcast formatted notices to active branch staff, teachers, parents, and students.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setError("");
            setModalError("");
            setEditingId(null);
            setTitle("");
            setBody("");
            setAudiences(["ALL"]);
            setPriority("NORMAL");
            setPinned(false);
            setCreateOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563eb] hover:bg-blue-700 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" />
          <span>New Announcement</span>
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500" />
          <span>{error}</span>
        </div>
      )}

      {message && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <span>{message}</span>
          <button type="button" onClick={() => setMessage("")} className="text-emerald-600 hover:text-emerald-800">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {createOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Compose Branch Announcement</h2>
                <p className="text-xs text-slate-500">Format with bold, horizontal lines, lists, and colors.</p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalError && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500" />
                <span>{modalError}</span>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Title (Ciwaan) *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Holiday Notice / Mid-term Exam Schedule"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm font-medium text-slate-900 focus:border-[#2563eb] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Target Audience (Active Branch Members) *
                </label>
                <AudienceSelector selected={audiences} onChange={setAudiences} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as "NORMAL" | "HIGH" | "URGENT")}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#2563eb] focus:outline-none"
                  >
                    <option value="NORMAL">Normal Priority</option>
                    <option value="HIGH">High Priority</option>
                    <option value="URGENT">Urgent Notice</option>
                  </select>
                </div>

                <label className="mt-4 sm:mt-5 flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pinned}
                    onChange={(e) => setPinned(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#2563eb]"
                  />
                  <Pin className="h-3.5 w-3.5 text-amber-500" />
                  <span>Pin to top of feed</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Message Content *
                </label>
                <RichTextEditor value={body} onChange={setBody} />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleCreate(false)}
                className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 shadow-2xs transition disabled:opacity-50"
              >
                Save as Draft
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleCreate(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563eb] hover:bg-blue-700 px-5 py-2 text-xs font-bold text-white shadow-sm transition disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Publish Now</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0">
          {(
            [
              ["ALL", `All (${rows.length})`],
              ["PUBLISHED", `Published (${publishedCount})`],
              ["DRAFT", `Drafts (${draftCount})`],
              ["ARCHIVED", `Archived (${archivedCount})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition whitespace-nowrap ${
                activeTab === key
                  ? "bg-[#2563eb] text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search notices..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:border-[#2563eb] focus:outline-none"
            />
          </div>

          <select
            value={audienceFilter}
            onChange={(e) => setAudienceFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-[#2563eb] focus:outline-none"
          >
            <option value="ALL">All Audiences</option>
            <option value="PARENTS">Parents</option>
            <option value="TEACHERS">Teachers</option>
            <option value="STUDENTS">Students</option>
            <option value="STAFF">Staff & Accountants</option>
            <option value="ALUMNI">Alumni</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs font-semibold text-slate-400">Loading announcements...</div>
      ) : filteredRows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center">
          <Megaphone className="mx-auto h-8 w-8 text-slate-300 mb-2" />
          <h3 className="text-sm font-bold text-slate-800">No Announcements Found</h3>
          <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
            Create your first branch announcement to broadcast updates to staff, parents, and students.
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {filteredRows.map((row) => (
            <AnnouncementCard
              key={row.id}
              row={row}
              onEdit={openEditModal}
              onPublish={(item) => void handlePublish(item)}
              onUnpublish={(item) => void handleUnpublish(item)}
              onArchive={(item) => void handleArchive(item)}
              onTogglePin={(item) => void handleTogglePin(item)}
              onDelete={(item) => void handleDelete(item)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function SuperAdminAnnouncementsPage() {
  const [rows, setRows] = useState<Announcement[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingSiblingIds, setEditingSiblingIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [branchFilter, setBranchFilter] = useState("ALL");

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [allBranches, setAllBranches] = useState(true);
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);
  const [audiences, setAudiences] = useState<string[]>(["ALL"]);
  const [priority, setPriority] = useState<"NORMAL" | "HIGH" | "URGENT">("NORMAL");
  const [pinned, setPinned] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [modalError, setModalError] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    setLoading(true);
    try {
      const [list, branchList] = await Promise.all([
        api<Announcement[]>("/api/v1/superadmin/announcements"),
        api<BranchOption[]>("/api/v1/superadmin/announcement-branches"),
      ]);
      setRows(list);
      setBranches(branchList);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load organization announcements.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleCreate(publishNow: boolean) {
    const plainText = body.replace(/<[^>]+>/g, "").trim();
    if (!title.trim()) {
      setModalError("Please enter a Title.");
      return;
    }
    if (title.trim().length < 3) {
      setModalError("Title must be at least 3 characters long.");
      return;
    }
    if (!allBranches && selectedBranchIds.length === 0) {
      setModalError("Select at least one branch or choose All Active Branches.");
      return;
    }
    if (!plainText) {
      setModalError("Please enter the Message Content before continuing.");
      return;
    }
    if (plainText.length < 3) {
      setModalError("Message content must be at least 3 characters long.");
      return;
    }

    setModalError("");
    setSubmitting(true);
    try {
      let msg = "";
      if (editingId) {
        await api(`/api/v1/superadmin/announcements/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify({
            title: title.trim(),
            body: body.trim(),
            audiences,
            siblingIds: editingSiblingIds,
            priority,
            pinned,
            publishNow,
          }),
        });
        msg = publishNow ? "Announcement published successfully." : "Draft updated successfully.";
      } else {
        const res = await api<{ ok: boolean; count: number }>("/api/v1/superadmin/announcements", {
          method: "POST",
          body: JSON.stringify({
            title: title.trim(),
            body: body.trim(),
            schoolIds: allBranches ? "ALL" : selectedBranchIds,
            audiences,
            priority,
            pinned,
            publishNow,
          }),
        });
        msg = `${publishNow ? "Published" : "Saved"} ${res.count} announcement(s) across selected branches.`;
      }
      setTitle("");
      setBody("");
      setAllBranches(true);
      setSelectedBranchIds([]);
      setAudiences(["ALL"]);
      setPriority("NORMAL");
      setPinned(false);
      setEditingId(null);
      setEditingSiblingIds([]);
      setModalError("");
      setCreateOpen(false);
      setMessage(msg);
      await load();
    } catch (caught) {
      setModalError(caught instanceof Error ? caught.message : "Failed to send announcement.");
    } finally {
      setSubmitting(false);
    }
  }

  function openEditModal(row: Announcement) {
    setError("");
    setModalError("");
    setEditingId(row.id);
    setEditingSiblingIds(row.siblingIds?.length ? row.siblingIds : [row.id]);
    setTitle(row.title);
    setBody(row.body);
    setAllBranches(false);
    setSelectedBranchIds(row.schoolId ? [row.schoolId] : []);
    setAudiences(row.audiences?.length ? row.audiences : [row.audience || "ALL"]);
    setPriority((row.priority as "NORMAL" | "HIGH" | "URGENT") || "NORMAL");
    setPinned(Boolean(row.pinned));
    setCreateOpen(true);
  }

  async function action(id: string, path: string, method: "POST" | "DELETE" = "POST", payload?: unknown) {
    try {
      await api(`/api/v1/superadmin/announcements/${id}${path}`, {
        method,
        ...(payload ? { body: JSON.stringify(payload) } : {}),
      });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Action failed.");
    }
  }

  const filteredRows = rows.filter((r) => {
    if (branchFilter !== "ALL" && r.schoolId !== branchFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        r.title.toLowerCase().includes(q) ||
        r.body.toLowerCase().includes(q) ||
        (r.schoolName ?? "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
            <Megaphone className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Super Admin Announcements</h1>
            <p className="text-xs text-slate-500">
              Send organization-wide or targeted branch notices to specific groups or all active members.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setError("");
            setModalError("");
            setEditingId(null);
            setTitle("");
            setBody("");
            setAllBranches(true);
            setSelectedBranchIds([]);
            setAudiences(["ALL"]);
            setPriority("NORMAL");
            setPinned(false);
            setCreateOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" />
          <span>New Broadcast</span>
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500" />
          <span>{error}</span>
        </div>
      )}

      {message && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <span>{message}</span>
          <button type="button" onClick={() => setMessage("")} className="text-emerald-600 hover:text-emerald-800">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {createOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Super Admin Broadcast</h2>
                <p className="text-xs text-slate-500">Choose branches, specific roles or everyone, and format your message.</p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalError && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500" />
                <span>{modalError}</span>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Title (Ciwaan) *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Eid Holiday Notice / Term 2 Academic Circular"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm font-medium text-slate-900 focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Target Branches *
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allBranches}
                      onChange={(e) => setAllBranches(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                    />
                    <span>All Active Branches ({branches.length})</span>
                  </label>
                </div>
                {!allBranches && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto rounded-xl border border-slate-200 p-2.5 bg-slate-50/50">
                    {branches.map((b) => {
                      const checked = selectedBranchIds.includes(b.id);
                      return (
                        <label
                          key={b.id}
                          className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer ${
                            checked ? "border-indigo-500 bg-indigo-50 text-indigo-900 font-semibold" : "border-slate-200 bg-white text-slate-700"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedBranchIds((prev) =>
                                prev.includes(b.id) ? prev.filter((id) => id !== b.id) : [...prev, b.id],
                              )
                            }
                            className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                          />
                          <span className="truncate">{b.name} ({b.code})</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Target People / Groups *
                </label>
                <AudienceSelector selected={audiences} onChange={setAudiences} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as "NORMAL" | "HIGH" | "URGENT")}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-indigo-600 focus:outline-none"
                  >
                    <option value="NORMAL">Normal Priority</option>
                    <option value="HIGH">High Priority</option>
                    <option value="URGENT">Urgent Notice</option>
                  </select>
                </div>

                <label className="mt-4 sm:mt-5 flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pinned}
                    onChange={(e) => setPinned(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                  <Pin className="h-3.5 w-3.5 text-amber-500" />
                  <span>Pin to top of feed</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Message Content *
                </label>
                <RichTextEditor value={body} onChange={setBody} />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleCreate(false)}
                className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 shadow-2xs transition disabled:opacity-50"
              >
                Save as Draft
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleCreate(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-5 py-2 text-xs font-bold text-white shadow-sm transition disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Publish Broadcast</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search broadcasts..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
          />
        </div>
        <select
          value={branchFilter}
          onChange={(e) => setBranchFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-indigo-600 focus:outline-none"
        >
          <option value="ALL">All Branches</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({b.code})
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs font-semibold text-slate-400">Loading broadcasts...</div>
      ) : filteredRows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center">
          <Megaphone className="mx-auto h-8 w-8 text-slate-300 mb-2" />
          <p className="text-sm font-bold text-slate-800">No Broadcasts Yet</p>
          <p className="text-xs text-slate-400 mt-1">Click &ldquo;New Broadcast&rdquo; to message branches or specific groups.</p>
        </div>
      ) : (
        <div className="grid gap-4">
          {filteredRows.map((row) => (
            <AnnouncementCard
              key={row.id}
              row={row}
              showBranch
              onEdit={openEditModal}
              onPublish={(item) => void action(item.id, "/publish", "POST", { ids: item.siblingIds ?? [item.id] })}
              onUnpublish={(item) => void action(item.id, "/unpublish", "POST", { ids: item.siblingIds ?? [item.id] })}
              onArchive={(item) => void action(item.id, "/archive", "POST", { ids: item.siblingIds ?? [item.id] })}
              onTogglePin={(item) =>
                void action(item.id, "/pin", "POST", { pinned: !item.pinned, ids: item.siblingIds ?? [item.id] })
              }
              onDelete={(item) => {
                if (confirm("Delete this announcement?"))
                  void action(item.id, "", "DELETE", { ids: item.siblingIds ?? [item.id] });
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function AnnouncementsInboxPage() {
  const [rows, setRows] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    try {
      const data = await api<Announcement[]>("/api/v1/announcements/inbox");
      setRows(data);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : "Could not load announcements.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-[#2563eb]">
          <Bell className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-base font-bold text-slate-900">Announcements & Notices</h1>
          <p className="text-xs text-slate-500">
            Official updates, holiday notices, and exam result notifications from school administration.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-xs font-semibold text-slate-400">Loading notices...</div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center">
          <Bell className="mx-auto h-8 w-8 text-slate-300 mb-2" />
          <p className="text-sm font-bold text-slate-800">No Announcements</p>
          <p className="text-xs text-slate-400 mt-1">New notices and exam updates will appear here automatically.</p>
        </div>
      ) : (
        <div className="grid gap-3.5">
          {rows.map((row) => {
            const formattedDate = new Date(row.publishAt ?? row.createdAt).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
            });
            const isUrgent = row.priority === "URGENT";
            const isHigh = row.priority === "HIGH";

            return (
              <article
                key={row.id}
                className={`rounded-2xl border bg-white p-5 shadow-xs transition-all ${
                  row.pinned
                    ? "border-amber-200 ring-1 ring-amber-100"
                    : isUrgent
                      ? "border-rose-200"
                      : "border-slate-200/80"
                }`}
              >
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  {row.pinned && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                      <Pin className="h-2.5 w-2.5 fill-amber-500" />
                      PINNED
                    </span>
                  )}
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                      isUrgent
                        ? "bg-rose-50 border-rose-200 text-rose-700"
                        : isHigh
                          ? "bg-amber-50 border-amber-200 text-amber-700"
                          : "bg-slate-100 border-slate-200 text-slate-700"
                    }`}
                  >
                    {row.priority}
                  </span>
                  <span className="rounded-md bg-blue-50 border border-blue-100 px-2 py-0.5 text-[10px] font-bold text-[#2563eb]">
                    {audienceLabels[row.audience] ?? row.audience}
                  </span>
                  <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-slate-400">
                    <Clock className="h-3 w-3" />
                    {formattedDate}
                  </span>
                </div>

                <h2 className="text-sm sm:text-base font-bold text-slate-900">{row.title}</h2>
                <FormattedAnnouncementBody body={row.body} />
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
