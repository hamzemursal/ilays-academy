import { useState, useEffect } from "react";
import {
  Calendar,
  Clock,
  Plus,
  AlertCircle,
  CheckCircle2,
  Trash2,
  Coffee,
  X,
  Building2,
  Shield,
  UserCheck,
  Check,
} from "lucide-react";
import { api } from "../lib/api";

export type JobTimeItem = {
  id: string;
  schoolId: string;
  title: string;
  daysOfWeek: string;
  startTime: string;
  endTime: string;
  breakStartTime?: string | null;
  breakEndTime?: string | null;
  responsibility?: string | null;
  description?: string | null;
  isActive: boolean;
};

export type EmployeeScheduleItem = {
  id: string;
  employeeId: string;
  schoolId: string;
  jobTimeId: string;
  assignmentId?: string | null;
  daysOfWeek?: string | null;
  effectiveFrom: string;
  effectiveTo?: string | null;
  isActive: boolean;
  notes?: string | null;
  employee?: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
  };
  jobTime: JobTimeItem;
  assignment?: {
    id: string;
    responsibility: string;
    status: string;
  } | null;
  school?: {
    id: string;
    name: string;
    code: string;
  };
};

export type EmployeeAttendanceItem = {
  id: string;
  employeeId: string;
  schoolId: string;
  date: string;
  status: "PRESENT" | "ABSENT" | "LATE" | "EARLY_DEPARTURE" | "MISSED_CHECK_IN" | "MISSED_CHECK_OUT";
  checkInTime?: string | null;
  checkOutTime?: string | null;
  lateMinutes: number;
  earlyMinutes: number;
  workedMinutes: number;
  notes?: string | null;
  schedule?: {
    jobTime: JobTimeItem;
  } | null;
};

interface EmployeeScheduleModuleProps {
  schoolId: string;
  schoolName: string;
  employeeId: string;
  employeeName: string;
  isPortalView?: boolean;
}

const ALL_DAYS = [
  { code: "SAT", label: "Sabti (Sat)" },
  { code: "SUN", label: "Axad (Sun)" },
  { code: "MON", label: "Isniin (Mon)" },
  { code: "TUE", label: "Talaado (Tue)" },
  { code: "WED", label: "Arbaco (Wed)" },
  { code: "THU", label: "Khamiis (Thu)" },
  { code: "FRI", label: "Jimco (Fri)" },
];

export function EmployeeScheduleModule({
  schoolId,
  schoolName,
  employeeId,
  employeeName,
  isPortalView = false,
}: EmployeeScheduleModuleProps) {
  const [schedules, setSchedules] = useState<EmployeeScheduleItem[]>([]);
  const [jobTimes, setJobTimes] = useState<JobTimeItem[]>([]);
  const [attendances, setAttendances] = useState<EmployeeAttendanceItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Create Schedule Modal State
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [selectedJobTimeId, setSelectedJobTimeId] = useState("");
  const [customDays, setCustomDays] = useState<string[]>([]);
  const [scheduleNotes, setScheduleNotes] = useState("");
  const [savingSchedule, setSavingSchedule] = useState(false);

  // Create Shift (JobTime) Modal State
  const [showShiftModal, setShowShiftModal] = useState(false);
  const [newShift, setNewShift] = useState({
    title: "",
    daysOfWeek: ["SAT", "SUN", "MON", "TUE", "WED"],
    startTime: "07:30",
    endTime: "12:30",
    breakStartTime: "",
    breakEndTime: "",
    responsibility: "GENERAL",
    description: "",
  });
  const [savingShift, setSavingShift] = useState(false);

  // Manual Attendance Modal State
  const [showAttendanceModal, setShowAttendanceModal] = useState(false);
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [attCheckIn, setAttCheckIn] = useState("");
  const [attCheckOut, setAttCheckOut] = useState("");
  const [attStatus, setAttStatus] = useState<string>("PRESENT");
  const [savingAttendance, setSavingAttendance] = useState(false);

  async function loadData() {
    setLoading(true);
    setError("");
    try {
      if (isPortalView) {
        const myScheds = await api<EmployeeScheduleItem[]>("/api/v1/staff-portal/my-schedule");
        setSchedules(myScheds || []);
      } else {
        const [schedData, jtData, attData] = await Promise.all([
          api<EmployeeScheduleItem[]>(
            `/api/v1/branches/${schoolId}/schedules?employeeId=${employeeId}&activeOnly=false`
          ).catch(() => []),
          api<JobTimeItem[]>(`/api/v1/branches/${schoolId}/job-times`).catch(() => []),
          api<EmployeeAttendanceItem[]>(
            `/api/v1/branches/${schoolId}/employee-attendance?employeeId=${employeeId}`
          ).catch(() => []),
        ]);
        setSchedules(schedData || []);
        setJobTimes(jtData || []);
        setAttendances(attData || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load schedule data.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [schoolId, employeeId, isPortalView]);

  async function handleCreateShift(e: React.FormEvent) {
    e.preventDefault();
    setSavingShift(true);
    setError("");
    setSuccess("");
    try {
      await api(`/api/v1/branches/${schoolId}/job-times`, {
        method: "POST",
        body: JSON.stringify({
          title: newShift.title,
          daysOfWeek: newShift.daysOfWeek.join(","),
          startTime: newShift.startTime,
          endTime: newShift.endTime,
          breakStartTime: newShift.breakStartTime || null,
          breakEndTime: newShift.breakEndTime || null,
          responsibility: newShift.responsibility === "GENERAL" ? null : newShift.responsibility,
          description: newShift.description || null,
        }),
      });

      setSuccess(`Shift template "${newShift.title}" created successfully.`);
      setShowShiftModal(false);
      setNewShift({
        title: "",
        daysOfWeek: ["SAT", "SUN", "MON", "TUE", "WED"],
        startTime: "07:30",
        endTime: "12:30",
        breakStartTime: "",
        breakEndTime: "",
        responsibility: "GENERAL",
        description: "",
      });
      await loadData();
      setTimeout(() => setSuccess(""), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create shift.");
    } finally {
      setSavingShift(false);
    }
  }

  async function handleAssignSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedJobTimeId) {
      setError("Please select a work shift.");
      return;
    }
    setSavingSchedule(true);
    setError("");
    setSuccess("");
    try {
      await api(`/api/v1/branches/${schoolId}/schedules`, {
        method: "POST",
        body: JSON.stringify({
          employeeId,
          jobTimeId: selectedJobTimeId,
          daysOfWeek: customDays.length > 0 ? customDays.join(",") : undefined,
          notes: scheduleNotes || undefined,
        }),
      });

      setSuccess("Work schedule has been successfully assigned to staff member.");
      setShowScheduleModal(false);
      setSelectedJobTimeId("");
      setCustomDays([]);
      setScheduleNotes("");
      await loadData();
      setTimeout(() => setSuccess(""), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to assign schedule.");
    } finally {
      setSavingSchedule(false);
    }
  }

  async function handleDeactivateSchedule(id: string) {
    if (!confirm("Are you sure you want to deactivate this work schedule?")) return;
    setError("");
    try {
      await api(`/api/v1/branches/${schoolId}/schedules/${id}`, { method: "DELETE" });
      setSuccess("Schedule deactivated (History preserved).");
      await loadData();
      setTimeout(() => setSuccess(""), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to deactivate schedule.");
    }
  }

  async function handleRecordAttendance(e: React.FormEvent) {
    e.preventDefault();
    setSavingAttendance(true);
    setError("");
    setSuccess("");
    try {
      await api(`/api/v1/branches/${schoolId}/employee-attendance`, {
        method: "POST",
        body: JSON.stringify({
          employeeId,
          date: attDate,
          checkInTime: attCheckIn ? `${attDate}T${attCheckIn}:00.000Z` : undefined,
          checkOutTime: attCheckOut ? `${attDate}T${attCheckOut}:00.000Z` : undefined,
          status: attStatus,
        }),
      });

      setSuccess("Staff attendance record saved successfully.");
      setShowAttendanceModal(false);
      setAttCheckIn("");
      setAttCheckOut("");
      await loadData();
      setTimeout(() => setSuccess(""), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record attendance.");
    } finally {
      setSavingAttendance(false);
    }
  }

  async function handleClockIn() {
    setError("");
    try {
      await api("/api/v1/staff-portal/clock-in", {
        method: "POST",
        body: JSON.stringify({ schoolId }),
      });
      setSuccess("Clock-in recorded successfully.");
      await loadData();
      setTimeout(() => setSuccess(""), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Clock-in failed.");
    }
  }

  async function handleClockOut() {
    setError("");
    try {
      await api("/api/v1/staff-portal/clock-out", {
        method: "POST",
        body: JSON.stringify({ schoolId }),
      });
      setSuccess("Clock-out recorded successfully.");
      await loadData();
      setTimeout(() => setSuccess(""), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Clock-out failed.");
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 text-blue-600">
            <Clock className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {isPortalView ? "My Duty Schedule" : `Work Schedule & Shift Timing (${schoolName})`}
            </h3>
            <p className="text-xs text-slate-500">
              {isPortalView
                ? "Working hours, assigned shifts, and daily attendance tracking"
                : `Configured shifts, active working days, and attendance tracking for ${employeeName}`}
            </p>
          </div>
        </div>

        {!isPortalView && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowShiftModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 shadow-2xs transition cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create Shift</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowScheduleModal(true);
                setSelectedJobTimeId(jobTimes[0]?.id || "");
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition cursor-pointer"
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>Assign Schedule</span>
            </button>
          </div>
        )}

        {isPortalView && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClockIn}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Clock In</span>
            </button>
            <button
              type="button"
              onClick={handleClockOut}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition cursor-pointer"
            >
              <Clock className="h-3.5 w-3.5" />
              <span>Clock Out</span>
            </button>
          </div>
        )}
      </div>

      {/* Notifications */}
      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
          <span>{success}</span>
        </div>
      )}

      {/* ACTIVE SCHEDULES LIST */}
      <div>
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5 flex items-center gap-1.5">
          <Calendar className="h-3.5 w-3.5 text-slate-400" />
          <span>Active Assigned Schedules</span>
        </h4>

        {loading ? (
          <div className="p-6 text-center text-xs text-slate-400">Loading schedules...</div>
        ) : schedules.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {schedules.map((s) => (
              <div
                key={s.id}
                className={`p-3.5 rounded-xl border transition ${
                  s.isActive
                    ? "bg-slate-50/70 border-slate-200/90 hover:border-blue-300 hover:bg-white"
                    : "bg-slate-100/60 border-slate-200 opacity-60"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-xs sm:text-sm text-slate-900">{s.jobTime.title}</span>
                      {s.school && isPortalView && (
                        <span className="rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold px-2 py-0.5 border border-blue-200">
                          {s.school.name}
                        </span>
                      )}
                    </div>
                    {s.assignment && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 mt-0.5">
                        <Shield className="h-3 w-3" /> {s.assignment.responsibility}
                      </span>
                    )}
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      s.isActive
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {s.isActive ? "Active" : "Inactive"}
                  </span>
                </div>

                <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs text-slate-600 pt-2 border-t border-slate-200/60">
                  <div className="flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-blue-500" />
                    <span className="font-bold text-slate-900">
                      {s.jobTime.startTime} - {s.jobTime.endTime}
                    </span>
                  </div>
                  {s.jobTime.breakStartTime && (
                    <div className="flex items-center gap-1 text-slate-500">
                      <Coffee className="h-3.5 w-3.5 text-amber-500" />
                      <span>
                        Break: {s.jobTime.breakStartTime} - {s.jobTime.breakEndTime}
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-2 text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-700">Days: </span>
                  {s.daysOfWeek || s.jobTime.daysOfWeek}
                </div>

                {!isPortalView && s.isActive && (
                  <div className="mt-2.5 pt-2 border-t border-slate-200/60 flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleDeactivateSchedule(s.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Deactivate Schedule</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="p-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
            No work schedule assigned to this staff member yet.
          </div>
        )}
      </div>

      {/* ATTENDANCE HISTORY (FOR ADMIN VIEW) */}
      {!isPortalView && (
        <div className="pt-2">
          <div className="flex items-center justify-between pb-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-slate-400" />
              <span>Recent Attendance &amp; Shift Records</span>
            </h4>
            <button
              type="button"
              onClick={() => setShowAttendanceModal(true)}
              className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>+ Manual Attendance</span>
            </button>
          </div>

          {attendances.length > 0 ? (
            <div className="overflow-hidden rounded-xl border border-slate-200/90 mt-1">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3">Check-In</th>
                    <th className="py-2 px-3">Check-Out</th>
                    <th className="py-2 px-3">Late (mins)</th>
                    <th className="py-2 px-3">Hours Worked</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {attendances.slice(0, 10).map((att) => (
                    <tr key={att.id} className="hover:bg-slate-50/50">
                      <td className="py-2.5 px-3 font-medium text-slate-900">
                        {new Date(att.date).toLocaleDateString()}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            att.status === "PRESENT"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : att.status === "LATE"
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : att.status === "EARLY_DEPARTURE"
                              ? "bg-orange-50 text-orange-700 border border-orange-200"
                              : "bg-rose-50 text-rose-700 border border-rose-200"
                          }`}
                        >
                          {att.status.replace("_", " ")}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {att.checkInTime ? new Date(att.checkInTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "-"}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {att.checkOutTime ? new Date(att.checkOutTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "-"}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-amber-600">
                        {att.lateMinutes > 0 ? `${att.lateMinutes} mins` : "On Time"}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-slate-900">
                        {att.workedMinutes > 0 ? `${(att.workedMinutes / 60).toFixed(1)} hrs` : "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-slate-400 py-3 text-center border border-dashed border-slate-200 rounded-xl">
              No attendance records found for this staff member yet.
            </p>
          )}
        </div>
      )}

      {/* MODAL 1: ASSIGN SCHEDULE */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 animate-in fade-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Calendar className="h-5 w-5 text-blue-600" />
                <h3 className="text-base font-bold text-slate-900">Assign Duty Schedule</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAssignSchedule} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Select Shift Template</label>
                <select
                  value={selectedJobTimeId}
                  onChange={(e) => setSelectedJobTimeId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800 bg-white focus:outline-hidden focus:border-blue-500"
                  required
                >
                  <option value="">-- Select Shift --</option>
                  {jobTimes
                    .filter((jt) => jt.isActive)
                    .map((jt) => (
                      <option key={jt.id} value={jt.id}>
                        {jt.title} ({jt.startTime} - {jt.endTime}) - {jt.daysOfWeek}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Custom Working Days (Optional override)
                </label>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {ALL_DAYS.map((d) => (
                    <label key={d.code} className="flex items-center gap-2 p-2 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer hover:bg-slate-100 transition">
                      <input
                        type="checkbox"
                        checked={customDays.includes(d.code)}
                        onChange={(e) => {
                          if (e.target.checked) setCustomDays([...customDays, d.code]);
                          else setCustomDays(customDays.filter((c) => c !== d.code));
                        }}
                        className="rounded text-blue-600 cursor-pointer"
                      />
                      <span>{d.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Notes &amp; Instructions</label>
                <input
                  type="text"
                  value={scheduleNotes}
                  onChange={(e) => setScheduleNotes(e.target.value)}
                  placeholder="Details or special instructions for this schedule..."
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800 focus:outline-hidden focus:border-blue-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowScheduleModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSchedule}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                >
                  {savingSchedule ? "Assigning..." : "Assign Schedule"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: CREATE NEW SHIFT (BRANCH JOB TIME) */}
      {showShiftModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 animate-in fade-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-blue-600" />
                <h3 className="text-base font-bold text-slate-900">Create New Shift Template</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowShiftModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateShift} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Shift Title</label>
                <input
                  type="text"
                  value={newShift.title}
                  onChange={(e) => setNewShift({ ...newShift, title: e.target.value })}
                  placeholder="e.g. Morning Guard Shift, Office Hours..."
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800 focus:outline-hidden focus:border-blue-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Start Time</label>
                  <input
                    type="time"
                    value={newShift.startTime}
                    onChange={(e) => setNewShift({ ...newShift, startTime: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">End Time</label>
                  <input
                    type="time"
                    value={newShift.endTime}
                    onChange={(e) => setNewShift({ ...newShift, endTime: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Break Start Time (Optional)</label>
                  <input
                    type="time"
                    value={newShift.breakStartTime}
                    onChange={(e) => setNewShift({ ...newShift, breakStartTime: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Break End Time (Optional)</label>
                  <input
                    type="time"
                    value={newShift.breakEndTime}
                    onChange={(e) => setNewShift({ ...newShift, breakEndTime: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Responsibility Scope</label>
                <select
                  value={newShift.responsibility}
                  onChange={(e) => setNewShift({ ...newShift, responsibility: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800 bg-white"
                >
                  <option value="GENERAL">General (All Roles)</option>
                  <option value="GUARD">GUARD — Campus Security &amp; Gates</option>
                  <option value="RECEPTIONIST">RECEPTIONIST — Front Desk &amp; Visitors</option>
                  <option value="ATTENDANCE">ATTENDANCE — Attendance Officer</option>
                  <option value="FINANCE">FINANCE — Fees &amp; Billing</option>
                  <option value="ACCOUNTING">ACCOUNTING — Financial Ledger</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Working Days</label>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {ALL_DAYS.map((d) => (
                    <label key={d.code} className="flex items-center gap-2 p-2 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer hover:bg-slate-100 transition">
                      <input
                        type="checkbox"
                        checked={newShift.daysOfWeek.includes(d.code)}
                        onChange={(e) => {
                          if (e.target.checked) setNewShift({ ...newShift, daysOfWeek: [...newShift.daysOfWeek, d.code] });
                          else setNewShift({ ...newShift, daysOfWeek: newShift.daysOfWeek.filter((c) => c !== d.code) });
                        }}
                        className="rounded text-blue-600 cursor-pointer"
                      />
                      <span>{d.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowShiftModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingShift}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                >
                  {savingShift ? "Creating..." : "Create Shift"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: MANUAL ATTENDANCE RECORDING */}
      {showAttendanceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 animate-in fade-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-blue-600" />
                <h3 className="text-base font-bold text-slate-900">Record Manual Attendance</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAttendanceModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleRecordAttendance} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Attendance Date</label>
                <input
                  type="date"
                  value={attDate}
                  onChange={(e) => setAttDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Check-In Time</label>
                  <input
                    type="time"
                    value={attCheckIn}
                    onChange={(e) => setAttCheckIn(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Check-Out Time</label>
                  <input
                    type="time"
                    value={attCheckOut}
                    onChange={(e) => setAttCheckOut(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Attendance Status</label>
                <select
                  value={attStatus}
                  onChange={(e) => setAttStatus(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800 bg-white"
                >
                  <option value="PRESENT">Present</option>
                  <option value="LATE">Late</option>
                  <option value="EARLY_DEPARTURE">Early Departure</option>
                  <option value="ABSENT">Absent</option>
                  <option value="MISSED_CHECK_IN">Missed Check-In</option>
                  <option value="MISSED_CHECK_OUT">Missed Check-Out</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAttendanceModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAttendance}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                >
                  {savingAttendance ? "Saving..." : "Save Attendance"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
