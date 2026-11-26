import { useEffect, useState } from "react";
import {
  GraduationCap,
  Building2,
  Award,
  BookOpen,
  Search,
  X,
  Filter,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  RefreshCw,
  School,
  AlertCircle,
  FileText,
} from "lucide-react";
import { api } from "../lib/api";

export type AlumniItem = {
  id: string;
  studentId: string;
  permanentId: string;
  fullName: string;
  firstName: string;
  fatherName: string;
  grandfatherName: string;
  gender: "MALE" | "FEMALE";
  phone: string;
  dateOfBirth?: string;
  schoolId: string;
  schoolName: string;
  schoolCode?: string;
  academicYearId: string;
  graduationYear: string;
  fromLevel: string;
  levelFormatted: string;
  className: string;
  sectionName: string;
  reason: string;
  completedAt: string;
  enrollmentsHistory: Array<{
    id: string;
    schoolName: string;
    level: string;
    className: string;
    sectionName: string;
    yearName: string;
    status: string;
  }>;
};

type AlumniResponse = {
  total: number;
  alumni: AlumniItem[];
  branches: Array<{ id: string; name: string; code?: string }>;
  years: string[];
};

export function SuperAdminAlumniTab() {
  const [alumni, setAlumni] = useState<AlumniItem[]>([]);
  const [branches, setBranches] = useState<Array<{ id: string; name: string; code?: string }>>([]);
  const [years, setYears] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [levelFilter, setLevelFilter] = useState("ALL");
  const [yearFilter, setYearFilter] = useState("ALL");

  // Detail Modal
  const [selectedAlumni, setSelectedAlumni] = useState<AlumniItem | null>(null);

  async function loadData() {
    setLoading(true);
    setError("");
    try {
      const res = await api<AlumniResponse>("/api/v1/superadmin/alumni");
      setAlumni(res.alumni || []);
      setBranches(res.branches || []);
      setYears(res.years || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load alumni records.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  // Filter items in frontend
  const filtered = alumni.filter((item) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesQ =
      !q ||
      item.fullName.toLowerCase().includes(q) ||
      item.permanentId.toLowerCase().includes(q) ||
      item.schoolName.toLowerCase().includes(q) ||
      item.className.toLowerCase().includes(q);
    const matchesBranch = branchFilter === "ALL" || item.schoolId === branchFilter;
    const matchesLevel =
      levelFilter === "ALL" ||
      (levelFilter === "SECONDARY" && item.fromLevel.startsWith("FORM_")) ||
      (levelFilter === "PRIMARY" && item.fromLevel.startsWith("CLASS_")) ||
      item.fromLevel === levelFilter;
    const matchesYear = yearFilter === "ALL" || item.graduationYear === yearFilter;
    return matchesQ && matchesBranch && matchesLevel && matchesYear;
  });

  const secondaryCount = alumni.filter((a) => a.fromLevel.startsWith("FORM_")).length;
  const primaryCount = alumni.filter((a) => a.fromLevel.startsWith("CLASS_")).length;
  const uniqueCampuses = new Set(alumni.map((a) => a.schoolId)).size;

  return (
    <section className="space-y-4">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base sm:text-lg font-bold text-slate-950">Alumni & Graduates Directory</h3>
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-800">
              {alumni.length} Certified Graduates
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Organization-wide registry of graduated students across all campuses, class levels, and academic years.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition cursor-pointer"
            title="Refresh alumni records"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-slate-500 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700 font-medium">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Metric Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">Total Alumni</span>
            <div className="grid h-7 w-7 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
              <GraduationCap className="h-3.5 w-3.5" />
            </div>
          </div>
          <p className="mt-1.5 text-xl font-black text-slate-900">{alumni.length}</p>
          <p className="mt-0.5 text-[11px] text-indigo-600 font-medium">Certified graduates</p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Form 4 (Secondary)</span>
            <div className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-50 text-emerald-600">
              <Award className="h-3.5 w-3.5" />
            </div>
          </div>
          <p className="mt-1.5 text-xl font-black text-slate-900">{secondaryCount}</p>
          <p className="mt-0.5 text-[11px] text-emerald-600 font-medium">Completed Form 4</p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Class 8 (Primary)</span>
            <div className="grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-600">
              <BookOpen className="h-3.5 w-3.5" />
            </div>
          </div>
          <p className="mt-1.5 text-xl font-black text-slate-900">{primaryCount}</p>
          <p className="mt-0.5 text-[11px] text-blue-600 font-medium">Completed Class 8</p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Campuses</span>
            <div className="grid h-7 w-7 place-items-center rounded-lg bg-amber-50 text-amber-600">
              <School className="h-3.5 w-3.5" />
            </div>
          </div>
          <p className="mt-1.5 text-xl font-black text-slate-900">{uniqueCampuses}</p>
          <p className="mt-0.5 text-[11px] text-amber-600 font-medium">Branches with graduates</p>
        </div>
      </div>

      {/* Search and Filters Toolbar */}
      <div className="flex flex-col sm:flex-row items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-2.5 sm:p-3 shadow-2xs">
        <div className="relative flex-1 w-full">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search alumni by student name, ID, or campus..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-1.5 pl-9 pr-8 text-xs text-slate-900 outline-none focus:border-blue-500 focus:bg-white transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {/* Branch Filter */}
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700">
            <Building2 className="h-3.5 w-3.5 text-slate-400" />
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="bg-transparent font-medium text-slate-800 outline-none cursor-pointer"
            >
              <option value="ALL">All Branches ({branches.length})</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          {/* Level Filter */}
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700">
            <Filter className="h-3.5 w-3.5 text-slate-400" />
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="bg-transparent font-medium text-slate-800 outline-none cursor-pointer"
            >
              <option value="ALL">All Levels</option>
              <option value="SECONDARY">Form 4 (Secondary)</option>
              <option value="PRIMARY">Class 8 (Primary)</option>
            </select>
          </div>

          {/* Year Filter */}
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700">
            <Calendar className="h-3.5 w-3.5 text-slate-400" />
            <select
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="bg-transparent font-medium text-slate-800 outline-none cursor-pointer"
            >
              <option value="ALL">All Years</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Alumni Directory Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              <tr>
                <th className="py-2 px-3 whitespace-nowrap w-[110px]">Student ID</th>
                <th className="py-2 px-3 whitespace-nowrap">Student Name</th>
                <th className="py-2 px-3 whitespace-nowrap">Branch / Campus</th>
                <th className="py-2 px-3 whitespace-nowrap">Class & Section</th>
                <th className="py-2 px-3 whitespace-nowrap w-[90px]">Year</th>
                <th className="py-2 px-3 whitespace-nowrap w-[100px]">Status</th>
                <th className="py-2 px-3 text-right whitespace-nowrap w-[130px]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                    <div className="inline-flex items-center gap-2">
                      <div className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
                      <span>Loading alumni records...</span>
                    </div>
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                    <div className="mx-auto grid h-9 w-9 place-items-center rounded-xl bg-slate-100 text-slate-400 mb-1.5">
                      <GraduationCap className="h-4 w-4" />
                    </div>
                    <p className="font-semibold text-slate-700">
                      {searchQuery || branchFilter !== "ALL" || levelFilter !== "ALL" || yearFilter !== "ALL"
                        ? "No alumni match your filter criteria."
                        : "No Alumni records registered in the system."}
                    </p>
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const initials =
                    item.fullName
                      .split(" ")
                      .filter(Boolean)
                      .map((p) => p[0])
                      .slice(0, 2)
                      .join("")
                      .toUpperCase() || "AL";

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition">
                      {/* Permanent ID */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedAlumni(item)}
                          className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-800 hover:bg-indigo-100 transition cursor-pointer"
                          title="Click to view full academic progression history"
                        >
                          <GraduationCap className="h-3 w-3 text-indigo-600" />
                          <span>{item.permanentId}</span>
                        </button>
                      </td>

                      {/* Student Name */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-gradient-to-tr from-indigo-600 via-blue-600 to-indigo-500 text-[10px] font-bold text-white shadow-2xs">
                            {initials}
                          </div>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => setSelectedAlumni(item)}
                              className="font-bold text-slate-900 hover:text-indigo-600 transition text-left cursor-pointer truncate block leading-tight text-xs"
                            >
                              {item.fullName}
                            </button>
                            <div className="flex items-center gap-1.5 text-[10px] text-slate-500 mt-0.5">
                              <span
                                className={`inline-flex items-center px-1 rounded font-semibold text-[9px] ${
                                  item.gender === "FEMALE" ? "bg-pink-50 text-pink-700" : "bg-blue-50 text-blue-700"
                                }`}
                              >
                                {item.gender === "FEMALE" ? "Female" : "Male"}
                              </span>
                              {item.phone && item.phone !== "—" && <span>· {item.phone}</span>}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Branch / Campus */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Building2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <div>
                            <p className="font-semibold text-slate-800 text-xs">{item.schoolName}</p>
                            {item.schoolCode && (
                              <p className="text-[10px] text-slate-400 font-mono">{item.schoolCode}</p>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Class / Form & Section */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50/80 px-2 py-0.5 text-[11px] font-semibold text-slate-800 shadow-2xs">
                          <BookOpen className="h-3 w-3 text-indigo-500 shrink-0" />
                          <span>{item.className}</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-indigo-700 font-bold">Sec {item.sectionName}</span>
                        </div>
                      </td>

                      {/* Graduation Year */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1 text-xs text-slate-700 font-medium">
                          <Calendar className="h-3 w-3 text-slate-400" />
                          <span>{item.graduationYear}</span>
                        </div>
                      </td>

                      {/* Completion Status */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                          <span>{item.reason || "Graduated"}</span>
                        </span>
                      </td>

                      {/* Action */}
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedAlumni(item)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 shadow-2xs transition cursor-pointer hover:border-indigo-300 hover:text-indigo-600"
                        >
                          <Eye className="h-3 w-3 text-slate-400" />
                          <span>History</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ACADEMIC HISTORY MODAL */}
      {selectedAlumni && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-100 bg-white p-5 sm:p-6 shadow-2xl space-y-4">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-white font-bold text-base shadow-sm">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-base font-bold text-slate-950">{selectedAlumni.fullName}</h4>
                    <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.2 font-mono text-[11px] font-bold text-indigo-700">
                      {selectedAlumni.permanentId}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedAlumni.schoolName} · Graduated {selectedAlumni.graduationYear}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAlumni(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Quick Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Completion</p>
                <p className="text-xs font-bold text-slate-900 mt-0.5">{selectedAlumni.className}</p>
                <p className="text-[10px] text-indigo-600 font-medium">Sec {selectedAlumni.sectionName}</p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Campus</p>
                <p className="text-xs font-bold text-slate-900 mt-0.5 truncate">{selectedAlumni.schoolName}</p>
                <p className="text-[10px] text-slate-500">{selectedAlumni.schoolCode || "Active"}</p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Academic Year</p>
                <p className="text-xs font-bold text-slate-900 mt-0.5">{selectedAlumni.graduationYear}</p>
                <p className="text-[10px] text-emerald-600 font-semibold">Certified</p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Gender / Phone</p>
                <p className="text-xs font-bold text-slate-900 mt-0.5 capitalize">{selectedAlumni.gender.toLowerCase()}</p>
                <p className="text-[10px] text-slate-500 truncate">{selectedAlumni.phone}</p>
              </div>
            </div>

            {/* Complete Chronological Academic History Timeline */}
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Clock className="h-4 w-4 text-indigo-600" />
                <h5 className="text-sm font-bold text-slate-900">Complete Academic Progression History</h5>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                  {selectedAlumni.enrollmentsHistory.length} Recorded Stages
                </span>
              </div>

              <div className="relative pl-6 space-y-4 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-indigo-200">
                {selectedAlumni.enrollmentsHistory.map((enr, idx) => {
                  const isGrad = enr.status === "ALUMNI" || idx === selectedAlumni.enrollmentsHistory.length - 1;
                  return (
                    <div key={enr.id || idx} className="relative">
                      {/* Timeline dot */}
                      <div
                        className={`absolute -left-6 top-1.5 h-4 w-4 rounded-full border-2 border-white shadow-xs ${
                          isGrad ? "bg-emerald-500" : "bg-indigo-600"
                        }`}
                      />
                      <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs hover:border-indigo-200 transition">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-slate-900">{enr.level}</span>
                            <span className="text-xs text-slate-400">·</span>
                            <span className="text-xs font-semibold text-indigo-700">Section {enr.sectionName}</span>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                              isGrad
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : "bg-blue-50 text-blue-700 border border-blue-200"
                            }`}
                          >
                            {isGrad ? "GRADUATED / ALUMNI" : enr.status}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                          <span className="flex items-center gap-1">
                            <Building2 className="h-3.5 w-3.5 text-slate-400" />
                            <span>{enr.schoolName}</span>
                          </span>
                          <span className="flex items-center gap-1 font-mono text-slate-600">
                            <Calendar className="h-3.5 w-3.5 text-slate-400" />
                            <span>{enr.yearName}</span>
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Close Button */}
            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedAlumni(null)}
                className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

