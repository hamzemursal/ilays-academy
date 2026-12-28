import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Briefcase,
  Sparkles,
  UsersRound,
  CheckCircle2,
  AlertCircle,
  Plus,
  Search,
  Check,
  X,
  Building2,
  ShieldAlert,
  ShieldCheck,
  Power,
  Layers,
  HelpCircle,
  Clock,
  ThumbsUp,
  ThumbsDown,
  Eye,
  ExternalLink,
  Phone,
  Mail,
  Shield,
  User,
} from "lucide-react";
import { api } from "../lib/api";
import { AdminAvatar } from "./AdminAvatar";
import { EditablePositionCombobox } from "./EditablePositionCombobox";
import { PasswordLinkDialog, passwordLinkUrl } from "./PasswordLinkDialog";

type CategoryWithPositions = {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  staffCount: number;
  positions: Array<{
    id: string;
    name: string;
    description: string | null;
    isActive: boolean;
    staffCount: number;
  }>;
};

type PositionRequest = {
  id: string;
  schoolId: string;
  categoryId: string;
  title: string;
  reason: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reviewedAt: string | null;
  reviewNotes: string | null;
  createdAt: string;
  school: { id: string; name: string };
  category: { id: string; name: string };
  reviewer?: { firstName: string; lastName: string } | null;
};

type RegistryPerson = {
  id: string;
  publicId: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string | null;
  phone: string | null;
  photoUrl?: string | null;
  nationalId?: string | null;
  designation?: string | null;
  category?: string | null;
  globalStatus: "ACTIVE" | "INACTIVE";
  userStatus: string;
  schools: Array<{
    schoolId: string;
    schoolName: string;
    relationshipStatus: string;
    position?: string;
  }>;
  childrenCount?: number;
  createdAt: string;
};

export function SuperAdminStaffPositionsTab() {
  const [categories, setCategories] = useState<CategoryWithPositions[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [showAddCategory, setShowAddCategory] = useState(false);
  const [catName, setCatName] = useState("");
  const [catDesc, setCatDesc] = useState("");

  const [addPosCategory, setAddPosCategory] = useState<CategoryWithPositions | null>(null);
  const [posName, setPosName] = useState("");
  const [posDesc, setPosDesc] = useState("");

  async function load() {
    setLoading(true);
    try {
      const data = await api<CategoryWithPositions[]>("/api/v1/superadmin/staff-categories");
      setCategories(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load staff categories.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    try {
      await api("/api/v1/superadmin/staff-categories", {
        method: "POST",
        body: JSON.stringify({ name: catName.trim(), description: catDesc.trim() || undefined }),
      });
      setMessage(`Category "${catName}" created.`);
      setShowAddCategory(false);
      setCatName("");
      setCatDesc("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create category.");
    }
  }

  async function handleCreatePosition(e: React.FormEvent) {
    e.preventDefault();
    if (!addPosCategory) return;
    setError("");
    setMessage("");
    try {
      await api("/api/v1/superadmin/job-positions", {
        method: "POST",
        body: JSON.stringify({
          categoryId: addPosCategory.id,
          name: posName.trim(),
          description: posDesc.trim() || undefined,
        }),
      });
      setMessage(`Position "${posName}" added to ${addPosCategory.name}.`);
      setAddPosCategory(null);
      setPosName("");
      setPosDesc("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create position.");
    }
  }

  async function handleTogglePosition(posId: string, currentActive: boolean) {
    setError("");
    try {
      await api(`/api/v1/superadmin/job-positions/${posId}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !currentActive }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not toggle position.");
    }
  }

  async function handleToggleCategory(catId: string, currentActive: boolean) {
    setError("");
    try {
      await api(`/api/v1/superadmin/staff-categories/${catId}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !currentActive }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not toggle category.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
            <Briefcase className="h-3 w-3" />
            Centralized Job Architecture
          </div>
          <h3 className="mt-1 text-base sm:text-lg font-bold text-slate-950">
            Staff Categories & Job Positions
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Define organization-wide non-teaching departments and standardized job positions available to all schools.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddCategory(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-500 transition cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add New Category</span>
        </button>
      </div>

      {message && (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {message}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-medium text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-10 text-center text-xs text-slate-400">Loading categories and positions...</div>
      ) : (
        <div className="grid gap-3 sm:gap-4 md:grid-cols-2">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs transition hover:shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-base font-bold text-slate-900">{cat.name}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${cat.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                          }`}
                      >
                        {cat.isActive ? "Active" : "Disabled"}
                      </span>
                    </div>
                    {cat.description && (
                      <p className="mt-1 text-xs text-slate-500">{cat.description}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleCategory(cat.id, cat.isActive)}
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 transition"
                      title={cat.isActive ? "Disable Category" : "Enable Category"}
                    >
                      <Power className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddPosCategory(cat);
                        setPosName("");
                        setPosDesc("");
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Position
                    </button>
                  </div>
                </div>

                <div className="mt-3.5 space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Defined Positions ({cat.positions.length})
                  </div>

                  {cat.positions.length > 0 ? (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {cat.positions.map((pos) => (
                        <div
                          key={pos.id}
                          className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${pos.isActive
                            ? "border-slate-200 bg-slate-50/70 text-slate-800"
                            : "border-slate-200 bg-slate-100/50 text-slate-400 line-through"
                            }`}
                        >
                          <span>{pos.name}</span>
                          <button
                            type="button"
                            onClick={() => handleTogglePosition(pos.id, pos.isActive)}
                            className="rounded-full p-0.5 text-slate-400 hover:text-slate-700"
                            title={pos.isActive ? "Deactivate position" : "Activate position"}
                          >
                            <Power className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 italic">No job positions defined under this category yet.</p>
                  )}
                </div>
              </div>

              <div className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-400">
                <span>Total Employed Staff: <strong className="text-slate-700 font-bold">{cat.staffCount}</strong></span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Category Modal */}
      {showAddCategory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateCategory}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-slate-100"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h4 className="text-base font-bold text-slate-900">Create Staff Category</h4>
              <button type="button" onClick={() => setShowAddCategory(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <label className="text-xs font-semibold text-slate-700">
                Category Name *
                <input
                  required
                  placeholder="e.g. Facilities & Maintenance, Transportation"
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm outline-none focus:border-blue-500 focus:bg-white"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Description (Optional)
                <textarea
                  rows={2}
                  placeholder="Briefly describe the functions of this staff department..."
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 p-2 text-sm outline-none focus:border-blue-500 focus:bg-white"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setShowAddCategory(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-500"
              >
                Save Category
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Position Modal */}
      {addPosCategory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreatePosition}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-slate-100"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h4 className="text-base font-bold text-slate-900">Add Position</h4>
                <p className="text-xs text-slate-500">Under: {addPosCategory.name}</p>
              </div>
              <button type="button" onClick={() => setAddPosCategory(null)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <label className="text-xs font-semibold text-slate-700">
                Job Position Title *
                <input
                  required
                  placeholder="e.g. Bus Driver, Security Guard, Head Cook"
                  value={posName}
                  onChange={(e) => setPosName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm outline-none focus:border-blue-500 focus:bg-white"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Description (Optional)
                <textarea
                  rows={2}
                  placeholder="Key duties or qualifications..."
                  value={posDesc}
                  onChange={(e) => setPosDesc(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 p-2 text-sm outline-none focus:border-blue-500 focus:bg-white"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setAddPosCategory(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-500"
              >
                Create Position
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function SuperAdminPositionRequestsTab() {
  const [requests, setRequests] = useState<PositionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [statusFilter, setStatusFilter] = useState("ALL");
  const [reviewModalTarget, setReviewModalTarget] = useState<{ req: PositionRequest; action: "APPROVED" | "REJECTED" } | null>(null);
  const [reviewNotes, setReviewNotes] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const data = await api<PositionRequest[]>("/api/v1/superadmin/position-requests");
      setRequests(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load position requests.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleConfirmReview() {
    if (!reviewModalTarget) return;
    setSubmittingReview(true);
    setError("");
    try {
      await api(`/api/v1/superadmin/position-requests/${reviewModalTarget.req.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: reviewModalTarget.action,
          reviewNotes: reviewNotes.trim() || undefined,
        }),
      });
      setMessage(
        reviewModalTarget.action === "APPROVED"
          ? `Request for "${reviewModalTarget.req.title}" was approved and position created!`
          : `Request for "${reviewModalTarget.req.title}" was rejected.`
      );
      setReviewModalTarget(null);
      setReviewNotes("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to review request.");
    } finally {
      setSubmittingReview(false);
    }
  }

  const filtered = requests.filter((r) =>
    statusFilter === "ALL" ? true : r.status === statusFilter
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
            <Sparkles className="h-3 w-3" />
            Position Requests Review
          </div>
          <h3 className="mt-1 text-base sm:text-lg font-bold text-slate-950">
            School Position Requests
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Review and approve custom job titles requested by individual School Admins. Approving automatically publishes the position network-wide.
          </p>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-blue-500 cursor-pointer"
        >
          <option value="ALL">All Requests ({requests.length})</option>
          <option value="PENDING">Pending Review ({requests.filter((r) => r.status === "PENDING").length})</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </div>

      {message && (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {message}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-medium text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-10 text-center text-xs text-slate-400">Loading position requests...</div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((req) => (
            <div
              key={req.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs hover:border-slate-300 transition"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2.5">
                  <span className="font-bold text-slate-900 text-base">{req.title}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${req.status === "PENDING"
                      ? "bg-amber-50 text-amber-700 border border-amber-200"
                      : req.status === "APPROVED"
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-rose-50 text-rose-700 border border-rose-200"
                      }`}
                  >
                    {req.status}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600 font-medium">
                    {req.category.name}
                  </span>
                </div>

                <div className="text-xs text-slate-500">
                  Requested by <strong className="text-slate-700">{req.school.name}</strong> on {new Date(req.createdAt).toLocaleDateString()}
                </div>

                {req.reason && (
                  <p className="mt-1 text-xs text-slate-600 bg-slate-50 rounded-xl p-2.5 max-w-2xl">
                    &quot;{req.reason}&quot;
                  </p>
                )}

                {req.reviewNotes && (
                  <p className="mt-1 text-xs text-slate-500 italic">
                    Review notes: {req.reviewNotes}
                  </p>
                )}
              </div>

              {req.status === "PENDING" && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setReviewModalTarget({ req, action: "APPROVED" });
                      setReviewNotes("");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-500 transition active:scale-95"
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReviewModalTarget({ req, action: "REJECTED" });
                      setReviewNotes("");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition active:scale-95"
                  >
                    <ThumbsDown className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))}

          {!filtered.length && (
            <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-400">
              No position requests found for status &quot;{statusFilter}&quot;.
            </div>
          )}
        </div>
      )}

      {/* Review Modal */}
      {reviewModalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-slate-100">
            <h4 className="text-base font-bold text-slate-900">
              {reviewModalTarget.action === "APPROVED" ? "Approve Position Request" : "Reject Position Request"}
            </h4>
            <p className="mt-1 text-xs text-slate-500">
              {reviewModalTarget.action === "APPROVED"
                ? `Approving will automatically create the job position "${reviewModalTarget.req.title}" under ${reviewModalTarget.req.category.name} and make it active for all schools.`
                : `Specify why the request for "${reviewModalTarget.req.title}" is being rejected.`}
            </p>

            <div className="mt-4">
              <label className="text-xs font-semibold text-slate-700">
                Review Notes (Optional)
                <textarea
                  rows={3}
                  placeholder="Notes for the requesting school..."
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 text-sm outline-none focus:border-blue-500 focus:bg-white"
                />
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setReviewModalTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingReview}
                onClick={handleConfirmReview}
                className={`rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-sm transition ${reviewModalTarget.action === "APPROVED"
                  ? "bg-emerald-600 hover:bg-emerald-500"
                  : "bg-rose-600 hover:bg-rose-500"
                  }`}
              >
                {submittingReview
                  ? "Processing..."
                  : reviewModalTarget.action === "APPROVED"
                    ? "Confirm Approval"
                    : "Confirm Rejection"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function SuperAdminGlobalRegistryTab({ initialType = "teachers" }: { initialType?: "teachers" | "staff" | "guardians" } = {}) {
  const [registryType, setRegistryType] = useState<"teachers" | "staff" | "guardians">(initialType);
  const [selectedPerson, setSelectedPerson] = useState<RegistryPerson | null>(null);
  const [people, setPeople] = useState<RegistryPerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [toggleTarget, setToggleTarget] = useState<RegistryPerson | null>(null);
  const [toggleReason, setToggleReason] = useState("");
  const [toggling, setToggling] = useState(false);

  // Cross-school registration for Super Admin
  const [schools, setSchools] = useState<Array<{ id: string; name: string }>>([]);
  const [categories, setCategories] = useState<CategoryWithPositions[]>([]);
  const [showCreateTeacherModal, setShowCreateTeacherModal] = useState(false);
  const [showCreateStaffModal, setShowCreateStaffModal] = useState(false);
  const [creatingTeacher, setCreatingTeacher] = useState(false);
  const [creatingStaff, setCreatingStaff] = useState(false);
  const [passwordLink, setPasswordLink] = useState<{ url: string; email?: string; name?: string } | null>(null);

  const [teacherForm, setTeacherForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    qualification: "",
    nationalId: "",
    address: "",
    schoolId: "",
  });

  const [staffForm, setStaffForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    designation: "",
    positionId: "",
    schoolId: "",
    createLogin: true,
  });

  useEffect(() => {
    api<Array<{ id: string; name: string }>>("/api/v1/superadmin/schools")
      .then((res) => setSchools(res || []))
      .catch(() => { });
    api<CategoryWithPositions[]>("/api/v1/staff-categories")
      .then((res) => setCategories(res || []))
      .catch(() => { });
  }, []);

  useEffect(() => {
    if (initialType) setRegistryType(initialType);
  }, [initialType]);

  async function load() {
    setLoading(true);
    try {
      const data = await api<RegistryPerson[]>(
        `/api/v1/superadmin/registry/${registryType}?q=${encodeURIComponent(q.trim())}&status=${statusFilter}`
      );
      setPeople(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load global registry.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [registryType, statusFilter]);

  async function handleCreateTeacher(e: React.FormEvent) {
    e.preventDefault();
    setCreatingTeacher(true);
    setError("");
    setMessage("");
    try {
      const res = await api<{ id: string; publicId: string; setPasswordPath?: string }>("/api/v1/teachers", {
        method: "POST",
        body: JSON.stringify({
          firstName: teacherForm.firstName.trim(),
          lastName: teacherForm.lastName.trim(),
          email: teacherForm.email.trim(),
          phone: teacherForm.phone.trim(),
          qualification: teacherForm.qualification.trim() || undefined,
          nationalId: teacherForm.nationalId.trim() || undefined,
          address: teacherForm.address.trim() || undefined,
          schoolId: teacherForm.schoolId || undefined,
        }),
      });
      setMessage(`Teacher ${teacherForm.firstName} ${teacherForm.lastName} registered successfully.`);
      setShowCreateTeacherModal(false);
      if (res.setPasswordPath) {
        setPasswordLink({
          url: passwordLinkUrl(res.setPasswordPath),
          email: teacherForm.email.trim(),
          name: `${teacherForm.firstName.trim()} ${teacherForm.lastName.trim()}`.trim(),
        });
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to register teacher.");
    } finally {
      setCreatingTeacher(false);
    }
  }

  async function handleCreateStaff(e: React.FormEvent) {
    e.preventDefault();
    setCreatingStaff(true);
    setError("");
    setMessage("");
    try {
      const res = await api<{ id: string; publicId: string; setPasswordPath?: string }>("/api/v1/staff", {
        method: "POST",
        body: JSON.stringify({
          firstName: staffForm.firstName.trim(),
          lastName: staffForm.lastName.trim(),
          email: staffForm.email.trim() || undefined,
          phone: staffForm.phone.trim(),
          designation: staffForm.designation.trim() || undefined,
          positionId: staffForm.positionId || undefined,
          schoolId: staffForm.schoolId || undefined,
          createLogin: staffForm.createLogin,
        }),
      });
      setMessage(`Staff member ${staffForm.firstName} ${staffForm.lastName} registered successfully.`);
      setShowCreateStaffModal(false);
      if (res.setPasswordPath) {
        setPasswordLink({
          url: passwordLinkUrl(res.setPasswordPath),
          email: staffForm.email.trim(),
          name: `${staffForm.firstName.trim()} ${staffForm.lastName.trim()}`.trim(),
        });
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to register staff member.");
    } finally {
      setCreatingStaff(false);
    }
  }

  async function handleConfirmGlobalToggle() {
    if (!toggleTarget) return;
    setToggling(true);
    setError("");
    try {
      await api(`/api/v1/superadmin/registry/${registryType}/${toggleTarget.id}/toggle`, {
        method: "POST",
        body: JSON.stringify({ reason: toggleReason.trim() || undefined }),
      });
      setMessage(
        `Global status for ${toggleTarget.name} updated to ${toggleTarget.globalStatus === "ACTIVE" ? "INACTIVE" : "ACTIVE"
        }.`
      );
      setToggleTarget(null);
      setToggleReason("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to toggle global status.");
    } finally {
      setToggling(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
            <UsersRound className="h-3 w-3" />
            Global Identity Governance
          </div>
          <h3 className="mt-1 text-base sm:text-lg font-bold text-slate-950">
            Organization-Wide Person Registry
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Manage permanent human identities, cross-school assignments, and global deactivation across all network schools.
          </p>
        </div>

        {/* Sub-tabs: Teachers, Staff, Guardians */}
        <div className="flex items-center rounded-2xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setRegistryType("teachers")}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${registryType === "teachers" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
          >
            Teachers
          </button>
          <button
            type="button"
            onClick={() => setRegistryType("staff")}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${registryType === "staff" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
          >
            Staff Members
          </button>
          <button
            type="button"
            onClick={() => setRegistryType("guardians")}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${registryType === "guardians" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
          >
            Parents / Guardians
          </button>
        </div>
      </div>

      {message && (
        <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          {message}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm font-medium text-rose-700">
          <AlertCircle className="h-5 w-5 shrink-0" />
          {error}
        </div>
      )}

      {/* Filter toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load();
          }}
          className="relative min-w-[240px] flex-1"
        >
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, ID, phone, email..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
          />
        </form>

        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-blue-500"
          >
            <option value="ALL">All Global Statuses</option>
            <option value="ACTIVE">Global ACTIVE</option>
            <option value="INACTIVE">Global INACTIVE</option>
          </select>

          {registryType === "teachers" && (
            <button
              type="button"
              onClick={() => {
                setTeacherForm({
                  firstName: "",
                  lastName: "",
                  email: "",
                  phone: "",
                  qualification: "",
                  nationalId: "",
                  address: "",
                  schoolId: "",
                });
                setShowCreateTeacherModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 active:bg-blue-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>+ Register Teacher</span>
            </button>
          )}

          {registryType === "staff" && (
            <button
              type="button"
              onClick={() => {
                setStaffForm({
                  firstName: "",
                  lastName: "",
                  email: "",
                  phone: "",
                  designation: "",
                  positionId: "",
                  schoolId: schools[0]?.id || "",
                  createLogin: true,
                });
                setShowCreateStaffModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 active:bg-blue-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>+ Register Staff Member</span>
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              <tr>
                <th className="py-2.5 px-3.5 whitespace-nowrap">Person Identity</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Role &amp; Position</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Contact Details</th>
                <th className="py-2.5 px-3 whitespace-nowrap w-[90px]">Global Status</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Assigned Schools</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap w-[160px]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {people.map((person) => {
                const profilePath =
                  registryType === "teachers"
                    ? `/school/teachers/${person.id}`
                    : registryType === "guardians"
                      ? `/superadmin/parents/${person.id}`
                      : `/school/staff/${person.id}`;
                return (
                  <tr key={person.id} className="hover:bg-slate-50/70 transition">
                    <td className="py-2.5 px-3.5">
                      <div className="flex items-center gap-3">
                        <AdminAvatar
                          photoUrl={person.photoUrl}
                          name={person.name}
                          role={
                            registryType === "teachers"
                              ? "TEACHER"
                              : registryType === "guardians"
                                ? "PARENT"
                                : "STAFF"
                          }
                          size="sm"
                          className="h-9 w-9 rounded-xl shrink-0 border border-slate-200/70 shadow-2xs"
                        />
                        <div className="min-w-0">
                          <Link
                            to={profilePath}
                            className="font-bold text-slate-900 hover:text-blue-600 transition leading-tight block truncate"
                          >
                            {person.name}
                          </Link>
                          <span className="font-mono text-[10px] text-blue-700 font-bold bg-blue-50 border border-blue-200/80 px-2 py-0.5 rounded-md inline-block mt-0.5 shadow-2xs">
                            {person.publicId}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td className="py-2.5 px-3">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-800 flex items-center gap-1.5">
                          <Briefcase className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                          <span className="truncate">
                            {person.designation ||
                              (registryType === "teachers"
                                ? "Teacher"
                                : registryType === "staff"
                                  ? "Staff Member"
                                  : "Parent / Guardian")}
                          </span>
                        </div>
                        {person.category && (
                          <div className="text-[10px] text-slate-400 font-medium truncate mt-0.5">
                            {person.category}
                          </div>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 text-xs">
                      <div className="text-slate-900 font-semibold flex items-center gap-1.5">
                        <Phone className="h-3 w-3 text-slate-400 shrink-0" />
                        <span>{person.phone || "No phone"}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[170px] mt-0.5">
                        {person.email || "No email"}
                      </div>
                      {person.nationalId && (
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">NIRA: {person.nationalId}</div>
                      )}
                    </td>

                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${person.globalStatus === "ACTIVE"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-rose-50 text-rose-700 border border-rose-200"
                          }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${person.globalStatus === "ACTIVE" ? "bg-emerald-500" : "bg-rose-500"
                            }`}
                        />
                        {person.globalStatus}
                      </span>
                    </td>

                    <td className="py-2.5 px-3">
                      {(person.schools || []).length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {(person.schools || []).map((sc) => (
                            <span
                              key={sc.schoolId}
                              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold border ${sc.relationshipStatus === "ACTIVE"
                                ? "bg-blue-50 text-blue-700 border-blue-200/80"
                                : "bg-slate-100 text-slate-500 border-slate-200"
                                }`}
                            >
                              <Building2 className="h-2.5 w-2.5" />
                              {sc.schoolName}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 italic">No schools assigned</span>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <Link
                          to={profilePath}
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50/80 hover:bg-blue-100 px-2.5 py-1 text-[11px] font-bold text-blue-700 shadow-2xs transition"
                          title="View Full Profile & Positions"
                        >
                          <Eye className="h-3 w-3 text-blue-600" />
                          <span>View</span>
                        </Link>

                        <button
                          type="button"
                          onClick={() => {
                            setToggleTarget(person);
                            setToggleReason("");
                          }}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold shadow-2xs transition active:scale-95 cursor-pointer ${person.globalStatus === "ACTIVE"
                            ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                            : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            }`}
                          title={person.globalStatus === "ACTIVE" ? "Deactivate" : "Activate"}
                        >
                          <Power className="h-3 w-3" />
                          <span>{person.globalStatus === "ACTIVE" ? "Deact" : "Act"}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {!people.length && !loading && (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    No records match your search query in the global {registryType} registry.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Complete Person Profile View Modal */}
      {selectedPerson && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl border border-slate-100">
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-indigo-500 to-blue-600 font-bold text-white text-base shadow-sm ring-2 ring-indigo-100">
                  {((selectedPerson.name || selectedPerson.firstName || "EM") as string).trim().slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-base font-bold text-slate-900">{selectedPerson.name}</h4>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${selectedPerson.globalStatus === "ACTIVE"
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-rose-50 text-rose-700 border border-rose-200"
                        }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${selectedPerson.globalStatus === "ACTIVE" ? "bg-emerald-500" : "bg-rose-500"}`} />
                      {selectedPerson.globalStatus}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-600 text-[11px]">
                      {selectedPerson.publicId}
                    </span>
                    {selectedPerson.designation && (
                      <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                        {selectedPerson.designation}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPerson(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Profile Content */}
            <div className="mt-4 space-y-4 text-xs">
              {/* Contact Information */}
              <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3.5 space-y-2">
                <p className="font-semibold text-slate-800 uppercase tracking-wider text-[10px]">Contact Details</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-600">
                  <div className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>{selectedPerson.phone || <span className="text-slate-400 italic">No phone</span>}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{selectedPerson.email || <span className="text-slate-400 italic">No email</span>}</span>
                  </div>
                  {selectedPerson.nationalId && (
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span className="text-slate-400 font-sans font-medium">National ID:</span>
                      <span>{selectedPerson.nationalId}</span>
                    </div>
                  )}
                  {selectedPerson.userStatus && (
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <span className="text-slate-400 font-medium">Login Account:</span>
                      <span className="font-semibold text-slate-800">{selectedPerson.userStatus}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* School & Branch Assignments */}
              <div>
                <p className="font-semibold text-slate-800 uppercase tracking-wider text-[10px] mb-1.5">
                  Assigned Branches & Positions
                </p>
                <div className="space-y-1.5">
                  {Array.isArray(selectedPerson.schools) && selectedPerson.schools.length > 0 ? (
                    selectedPerson.schools.map((sc: any, idx: number) => (
                      <div
                        key={sc.schoolId || idx}
                        className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-2.5 text-xs shadow-2xs"
                      >
                        <div className="flex items-center gap-2">
                          <Building2 className="h-4 w-4 text-blue-600" />
                          <div>
                            <span className="font-bold text-slate-900">{sc.schoolName || "School Branch"}</span>
                            {sc.position && (
                              <p className="text-[11px] text-slate-500 font-medium">{sc.position}</p>
                            )}
                          </div>
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${sc.relationshipStatus === "ACTIVE"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-500 border border-slate-200"
                            }`}
                        >
                          {sc.relationshipStatus || "ACTIVE"}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="rounded-xl border border-dashed border-slate-200 p-3 text-center text-slate-400 italic">
                      No branches currently assigned.
                    </p>
                  )}
                </div>
              </div>

              {/* Actions & Full Record Link */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                {registryType === "teachers" ? (
                  <Link
                    to={`/school/teachers/${selectedPerson.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition"
                  >
                    <span>Open Full Teacher File</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                ) : registryType === "staff" ? (
                  <Link
                    to={`/school/staff/${selectedPerson.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition"
                  >
                    <span>Open Full Staff File</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                ) : registryType === "guardians" ? (
                  <Link
                    to={`/superadmin/parents/${selectedPerson.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition"
                  >
                    <span>Open Full Parent File</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const p = selectedPerson;
                      setSelectedPerson(null);
                      setToggleTarget(p);
                      setToggleReason("");
                    }}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold shadow-2xs transition cursor-pointer ${selectedPerson.globalStatus === "ACTIVE"
                      ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                      : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      }`}
                  >
                    {selectedPerson.globalStatus === "ACTIVE" ? "Deactivate Globally" : "Reactivate Globally"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPerson(null)}
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Global Deactivation Modal */}
      {toggleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-slate-100">
            <h4 className="text-base font-bold text-slate-900">
              {toggleTarget.globalStatus === "ACTIVE" ? "Deactivate Person Globally" : "Reactivate Person Globally"}
            </h4>
            <p className="mt-1 text-xs text-slate-500">
              {toggleTarget.globalStatus === "ACTIVE"
                ? `Deactivating ${toggleTarget.name} (${toggleTarget.publicId}) sets their Global Status to INACTIVE. All school-specific access across the entire organization will be revoked, and they will not appear in normal school search results.`
                : `Reactivating ${toggleTarget.name} (${toggleTarget.publicId}) sets their Global Status to ACTIVE, allowing schools to search and assign them again.`}
            </p>

            <div className="mt-4">
              <label className="text-xs font-semibold text-slate-700">
                Reason for Global Status Change (Optional)
                <textarea
                  rows={3}
                  placeholder="e.g. Disciplinary suspension, leave of absence, reinstatement..."
                  value={toggleReason}
                  onChange={(e) => setToggleReason(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 text-sm outline-none focus:border-blue-500 focus:bg-white"
                />
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setToggleTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={toggling}
                onClick={handleConfirmGlobalToggle}
                className={`rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-sm transition ${toggleTarget.globalStatus === "ACTIVE"
                  ? "bg-rose-600 hover:bg-rose-500"
                  : "bg-emerald-600 hover:bg-emerald-500"
                  }`}
              >
                {toggling ? "Saving..." : toggleTarget.globalStatus === "ACTIVE" ? "Confirm Deactivation" : "Confirm Reactivation"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUPER ADMIN: REGISTER TEACHER MODAL */}
      {showCreateTeacherModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateTeacher}
            className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 animate-in fade-in"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 text-blue-600">
                  <User className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-slate-900">Register New Teacher</h4>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateTeacherModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <label className="block text-xs font-semibold text-slate-700">
                Branch <span className="font-normal text-slate-400">(Optional)</span>
                <select
                  value={teacherForm.schoolId}
                  onChange={(e) => setTeacherForm({ ...teacherForm, schoolId: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white"
                >
                  <option value="">No Branch Assigned Yet</option>
                  {schools.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700">
                  First Name *
                  <input
                    type="text"
                    required
                    placeholder="e.g. Hamze"
                    value={teacherForm.firstName}
                    onChange={(e) => setTeacherForm({ ...teacherForm, firstName: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Last Name *
                  <input
                    type="text"
                    required
                    placeholder="e.g. mursal"
                    value={teacherForm.lastName}
                    onChange={(e) => setTeacherForm({ ...teacherForm, lastName: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Email Address *
                  <input
                    type="email"
                    required
                    placeholder="teacher@example.com"
                    value={teacherForm.email}
                    onChange={(e) => setTeacherForm({ ...teacherForm, email: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Phone Number *
                  <input
                    type="tel"
                    required
                    placeholder="+252 63..."
                    value={teacherForm.phone}
                    onChange={(e) => setTeacherForm({ ...teacherForm, phone: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white"
                  />
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                Qualification <span className="font-normal text-slate-400">(Optional)</span>
                <input
                  type="text"
                  placeholder="e.g. B.Ed in Science & Mathematics"
                  value={teacherForm.qualification}
                  onChange={(e) => setTeacherForm({ ...teacherForm, qualification: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700">
                  NIRA / National ID <span className="font-normal text-slate-400">(Optional)</span>
                  <input
                    type="text"
                    placeholder="Optional NIRA number"
                    value={teacherForm.nationalId}
                    onChange={(e) => setTeacherForm({ ...teacherForm, nationalId: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Address <span className="font-normal text-slate-400">(Optional)</span>
                  <input
                    type="text"
                    placeholder="District / Street"
                    value={teacherForm.address}
                    onChange={(e) => setTeacherForm({ ...teacherForm, address: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white"
                  />
                </label>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setShowCreateTeacherModal(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingTeacher}
                className="rounded-xl bg-blue-600 hover:bg-blue-500 px-5 py-2 text-xs font-semibold text-white shadow-xs transition disabled:opacity-50 cursor-pointer"
              >
                {creatingTeacher ? "Registering..." : "Register Teacher"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* SUPER ADMIN: REGISTER STAFF MODAL */}
      {showCreateStaffModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateStaff}
            className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 animate-in fade-in"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 text-blue-600">
                  <Briefcase className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-slate-900">Register New Staff Member</h4>
                  <p className="text-xs text-slate-500">Register employee and assign campus &amp; job position.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateStaffModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <label className="block text-xs font-semibold text-slate-700">
                Branch *
                <select
                  required
                  value={staffForm.schoolId}
                  onChange={(e) => setStaffForm({ ...staffForm, schoolId: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white"
                >
                  <option value="">Select branch...</option>
                  {schools.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700">
                  First Name *
                  <input
                    type="text"
                    required
                    placeholder="e.g. Farhan"
                    value={staffForm.firstName}
                    onChange={(e) => setStaffForm({ ...staffForm, firstName: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Last Name *
                  <input
                    type="text"
                    required
                    placeholder="e.g. Jama"
                    value={staffForm.lastName}
                    onChange={(e) => setStaffForm({ ...staffForm, lastName: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Phone Number *
                  <input
                    type="tel"
                    required
                    placeholder="+252 61..."
                    value={staffForm.phone}
                    onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Email Address {staffForm.createLogin ? "*" : "(Optional)"}
                  <input
                    type="email"
                    required={staffForm.createLogin}
                    placeholder="staff@example.com"
                    value={staffForm.email}
                    onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500 focus:bg-white"
                  />
                </label>
              </div>

              {/* Position Combobox with Custom Typing Support */}
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5">
                <EditablePositionCombobox
                  categories={categories}
                  value={staffForm.designation}
                  selectedPositionId={staffForm.positionId}
                  onChange={(desig, posId) => {
                    setStaffForm({ ...staffForm, designation: desig, positionId: posId || "" });
                  }}
                  label="Job Position & Department"
                  placeholder="Select position or type custom..."
                  allowUnassigned={true}
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={staffForm.createLogin}
                  onChange={(e) => setStaffForm({ ...staffForm, createLogin: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-xs font-semibold text-slate-700">
                  Grant portal login access (generates activation link)
                </span>
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setShowCreateStaffModal(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingStaff}
                className="rounded-xl bg-blue-600 hover:bg-blue-500 px-5 py-2 text-xs font-semibold text-white shadow-xs transition disabled:opacity-50 cursor-pointer"
              >
                {creatingStaff ? "Registering..." : "Register Staff Member"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Password Link Dialog */}
      {passwordLink && (
        <PasswordLinkDialog
          url={passwordLink.url}
          email={passwordLink.email}
          name={passwordLink.name}
          onClose={() => setPasswordLink(null)}
        />
      )}
    </div>
  );
}
