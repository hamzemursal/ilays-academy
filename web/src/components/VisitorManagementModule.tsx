import { useState, useEffect } from "react";
import {
  Shield,
  UserCheck,
  LogOut,
  LogIn,
  Search,
  Plus,
  Clock,
  Phone,
  User,
  Calendar,
  AlertCircle,
  CheckCircle2,
  X,
} from "lucide-react";
import { api } from "../lib/api";

export type VisitorItem = {
  id: string;
  schoolId: string;
  visitorName: string;
  phone: string;
  nationalId?: string | null;
  purpose: string;
  hostPersonName?: string | null;
  status: "EXPECTED" | "CHECKED_IN" | "CHECKED_OUT" | "CANCELLED";
  expectedAt?: string | null;
  checkInAt?: string | null;
  checkOutAt?: string | null;
  notes?: string | null;
  school?: { id: string; name: string; code: string };
};

interface VisitorManagementModuleProps {
  schoolId: string;
  schoolName: string;
  roleType: "GUARD" | "RECEPTIONIST";
}

export function VisitorManagementModule({ schoolId, schoolName, roleType }: VisitorManagementModuleProps) {
  const [visitors, setVisitors] = useState<VisitorItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [form, setForm] = useState({
    visitorName: "",
    phone: "",
    nationalId: "",
    purpose: "",
    hostPersonName: "",
    status: roleType === "GUARD" ? "CHECKED_IN" : "EXPECTED",
    expectedAt: new Date().toISOString().slice(0, 16),
    notes: "",
  });

  async function loadVisitors() {
    setLoading(true);
    setError("");
    try {
      const data = await api<VisitorItem[]>(
        `/api/v1/visitors?schoolId=${schoolId}&status=${statusFilter}&q=${encodeURIComponent(searchQuery)}`
      );
      setVisitors(data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load visitors");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (schoolId) {
      loadVisitors();
    }
  }, [schoolId, statusFilter]);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    await loadVisitors();
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    setSuccess("");
    try {
      await api("/api/v1/visitors", {
        method: "POST",
        body: JSON.stringify({
          schoolId,
          ...form,
          status: form.status,
          expectedAt: form.status === "EXPECTED" ? new Date(form.expectedAt).toISOString() : undefined,
        }),
      });

      setSuccess(`Soo-booqde "${form.visitorName}" si guul leh ayaa loo diiwaangeliyey.`);
      setShowRegisterModal(false);
      setForm({
        visitorName: "",
        phone: "",
        nationalId: "",
        purpose: "",
        hostPersonName: "",
        status: roleType === "GUARD" ? "CHECKED_IN" : "EXPECTED",
        expectedAt: new Date().toISOString().slice(0, 16),
        notes: "",
      });
      await loadVisitors();
      setTimeout(() => setSuccess(""), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Diiwaangelinta soo-booqdaha waa lagu guuldarraystay.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCheckIn(id: string) {
    setError("");
    try {
      await api(`/api/v1/visitors/${id}/check-in`, { method: "POST" });
      setSuccess("Soo-booqdihii wuu soo galay (Checked In).");
      await loadVisitors();
      setTimeout(() => setSuccess(""), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Check-in failed.");
    }
  }

  async function handleCheckOut(id: string) {
    setError("");
    try {
      await api(`/api/v1/visitors/${id}/check-out`, { method: "POST" });
      setSuccess("Soo-booqdihii wuu baxay (Checked Out).");
      await loadVisitors();
      setTimeout(() => setSuccess(""), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Check-out failed.");
    }
  }

  async function handleCancel(id: string) {
    setError("");
    try {
      await api(`/api/v1/visitors/${id}/cancel`, { method: "POST" });
      setSuccess("Balantii soo-booqdaha waa la joojiyey (Cancelled).");
      await loadVisitors();
      setTimeout(() => setSuccess(""), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cancel failed.");
    }
  }

  const activeVisitorsCount = visitors.filter((v) => v.status === "CHECKED_IN").length;
  const expectedVisitorsCount = visitors.filter((v) => v.status === "EXPECTED").length;

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs mt-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className={`grid h-9 w-9 place-items-center rounded-xl ${roleType === "GUARD" ? "bg-amber-50 text-amber-600" : "bg-purple-50 text-purple-600"}`}>
            {roleType === "GUARD" ? <Shield className="h-5 w-5" /> : <UserCheck className="h-5 w-5" />}
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              {roleType === "GUARD" ? "Maamulka Soo-booqdayaasha & Irridda (Guard Portal)" : "Soo-dhoweynta & Ballamaha (Receptionist Portal)"}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Xarunta: <span className="font-semibold text-slate-700">{schoolName}</span> · Diiwaangelinta, soo-gelitaanka iyo bixitaanka.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowRegisterModal(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>{roleType === "GUARD" ? "Diiwaangeli Soo-gal (Check In)" : "Diiwaangeli Booqde Cusub"}</span>
        </button>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 my-3.5">
        <div className="p-3 bg-emerald-50/60 border border-emerald-100 rounded-xl">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Hadda Gudaha Ku Jira</span>
          <p className="text-xl font-black text-emerald-950 mt-0.5">{activeVisitorsCount} Booqde</p>
        </div>
        <div className="p-3 bg-blue-50/60 border border-blue-100 rounded-xl">
          <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">La Filyo (Expected)</span>
          <p className="text-xl font-black text-blue-950 mt-0.5">{expectedVisitorsCount} Ballamo</p>
        </div>
        <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl col-span-2 sm:col-span-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Wadarta Diiwaanka</span>
          <p className="text-xl font-black text-slate-900 mt-0.5">{visitors.length} Diiwaan</p>
        </div>
      </div>

      {/* Alerts */}
      {error && (
        <div className="mb-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="mb-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3">
        <form onSubmit={handleSearch} className="flex items-center gap-2 flex-1 max-w-md">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Raadi magac, taleefan, ujeeddo..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-8.5 pr-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-hidden"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Raadi
          </button>
        </form>

        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-bold text-slate-500">Status:</span>
          {["ALL", "CHECKED_IN", "EXPECTED", "CHECKED_OUT"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                statusFilter === st
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {st === "ALL" ? "Dhammaan" : st.replace("_", " ")}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <div className="p-8 text-center text-xs text-slate-400">Soo dejinaya diiwaanka soo-booqdayaasha...</div>
      ) : visitors.length > 0 ? (
        <div className="overflow-hidden rounded-xl border border-slate-200/90">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 px-3">Soo-booqdaha (Visitor)</th>
                  <th className="py-2.5 px-3">Ujeeddada (Purpose)</th>
                  <th className="py-2.5 px-3">Qofka Loo Socdo (Host)</th>
                  <th className="py-2.5 px-3">Xaaladda (Status)</th>
                  <th className="py-2.5 px-3">Wakhtiga (Timing)</th>
                  <th className="py-2.5 px-3 text-right">Ficilka (Actions)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visitors.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/50">
                    <td className="py-3 px-3">
                      <div className="font-bold text-slate-900">{v.visitorName}</div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                        <Phone className="h-3 w-3 text-slate-400" />
                        <span>{v.phone}</span>
                        {v.nationalId && <span className="font-mono text-slate-400">· ID: {v.nationalId}</span>}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-800">{v.purpose}</td>
                    <td className="py-3 px-3 text-slate-600 font-medium">
                      {v.hostPersonName || <span className="text-slate-400 italic">Guud</span>}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          v.status === "CHECKED_IN"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : v.status === "EXPECTED"
                            ? "bg-blue-50 text-blue-700 border border-blue-200"
                            : "bg-slate-100 text-slate-600 border border-slate-200"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            v.status === "CHECKED_IN"
                              ? "bg-emerald-500"
                              : v.status === "EXPECTED"
                              ? "bg-blue-500"
                              : "bg-slate-400"
                          }`}
                        />
                        {v.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-[11px] text-slate-500">
                      {v.checkInAt && <div>Soo galay: {new Date(v.checkInAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>}
                      {v.checkOutAt && <div>Baxay: {new Date(v.checkOutAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>}
                      {v.expectedAt && !v.checkInAt && <div>Balanta: {new Date(v.expectedAt).toLocaleDateString()}</div>}
                    </td>
                    <td className="py-3 px-3 text-right">
                      {v.status === "EXPECTED" && (
                        <div className="inline-flex items-center gap-1.5 justify-end">
                          <button
                            type="button"
                            onClick={() => handleCheckIn(v.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-white shadow-2xs transition cursor-pointer"
                          >
                            <LogIn className="h-3 w-3" />
                            <span>Check In</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCancel(v.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 px-2 py-1 text-[11px] font-bold text-rose-700 shadow-2xs transition cursor-pointer"
                            title="Cancel appointment"
                          >
                            <X className="h-3 w-3" />
                            <span>Cancel</span>
                          </button>
                        </div>
                      )}
                      {v.status === "CHECKED_IN" && (
                        <button
                          type="button"
                          onClick={() => handleCheckOut(v.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-white shadow-2xs transition cursor-pointer"
                        >
                          <LogOut className="h-3 w-3" />
                          <span>Check Out</span>
                        </button>
                      )}
                      {v.status === "CHECKED_OUT" && (
                        <span className="text-[11px] text-slate-400 italic">Dhammaystirmay</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
          Wax booqdayaal ah lagama helin xaruntan oo shuruudahaas buuxiya.
        </div>
      )}

      {/* Registration Modal */}
      {showRegisterModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 animate-in fade-in">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {roleType === "GUARD" ? "Diiwaangeli Soo-gal (Guard Check In)" : "Diiwaangeli Soo-booqde / Balan"}
              </h3>
              <button
                type="button"
                onClick={() => setShowRegisterModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleRegister} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Magaca Soo-booqdaha *</label>
                <input
                  type="text"
                  required
                  placeholder="Tusaale: Maxamed Cali Cilmi"
                  value={form.visitorName}
                  onChange={(e) => setForm({ ...form, visitorName: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Taleefanka *</label>
                  <input
                    type="tel"
                    required
                    placeholder="+25261..."
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">ID Card / Passport No</label>
                  <input
                    type="text"
                    placeholder="Ikhtiyaari"
                    value={form.nationalId}
                    onChange={(e) => setForm({ ...form, nationalId: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Ujeeddada Booqashada *</label>
                <input
                  type="text"
                  required
                  placeholder="Tusaale: Diiwaangelin arday, Kulan maamule, Hawl shaqo..."
                  value={form.purpose}
                  onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Qofka / Qeybta Loo Socdo</label>
                <input
                  type="text"
                  placeholder="Tusaale: Maamulaha Dugsiga, Xisaabiyaha, Macallin..."
                  value={form.hostPersonName}
                  onChange={(e) => setForm({ ...form, hostPersonName: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Nooca Diiwaanka</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as any })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-hidden"
                  >
                    <option value="CHECKED_IN">Toos U Soo Galay (Check In Now)</option>
                    <option value="EXPECTED">Ballan / La Filyo (Expected Appointment)</option>
                  </select>
                </div>

                {form.status === "EXPECTED" && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Wakhtiga La Filyo</label>
                    <input
                      type="datetime-local"
                      value={form.expectedAt}
                      onChange={(e) => setForm({ ...form, expectedAt: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-hidden"
                    />
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowRegisterModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Ka noqo
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? "Diiwaangelinaya..." : "Diiwaangeli"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
