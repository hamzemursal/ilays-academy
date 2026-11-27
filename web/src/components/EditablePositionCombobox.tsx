import { useMemo } from "react";

export type CategoryWithPositions = {
  id: string;
  name: string;
  positions: Array<{ id: string; name: string; description?: string | null }>;
};

type Props = {
  categories?: CategoryWithPositions[];
  value: string;
  selectedPositionId?: string | null;
  onChange: (designation: string, positionId: string | null) => void;
  label?: string;
  placeholder?: string;
  allowUnassigned?: boolean;
  required?: boolean;
  className?: string;
};

// The 3 standard operational staff roles strictly allowed in the institution
export const STANDARD_STAFF_ROLES = [
  { id: "std-attendance", name: "Attendance", description: "Class Attendance Tracking & Verification" },
  { id: "std-accountant", name: "Accountant", description: "Finance, Billing & Fee Accounting" },
  { id: "std-guard", name: "Guard", description: "Campus Security & Gate Control" },
];

export function EditablePositionCombobox({
  categories,
  value,
  selectedPositionId,
  onChange,
  label = "Job Position & Department",
  placeholder = "Select position...",
  allowUnassigned = true,
  required = false,
  className = "",
}: Props) {
  // Extract positions from database categories if they exist, or use the 3 standard roles
  const standardPositions = useMemo(() => {
    const list: Array<{ id: string; name: string }> = [];
    if (categories && categories.length > 0) {
      for (const cat of categories) {
        for (const pos of cat.positions || []) {
          list.push({ id: pos.id, name: pos.name });
        }
      }
    }
    // If database returned standard roles, use them; otherwise use the standard 3 roles
    if (list.length > 0) {
      return list;
    }
    return STANDARD_STAFF_ROLES;
  }, [categories]);

  // Clean label to avoid double asterisks if caller passes "Label *"
  const cleanLabel = label?.replace(/\s*\*+\s*$/, "");

  // Check if current value matches one of the standard positions
  const matched = standardPositions.find(
    (p) => (selectedPositionId && p.id === selectedPositionId) || (value && p.name.toLowerCase() === value.trim().toLowerCase())
  );

  return (
    <div className={`relative ${className}`}>
      {cleanLabel && (
        <label className="block text-xs font-bold text-slate-700 mb-1.5">
          {cleanLabel} {required && <span className="text-rose-500">*</span>}
        </label>
      )}

      <select
        value={matched ? matched.name : (value || "")}
        onChange={(e) => {
          const selectedName = e.target.value;
          if (!selectedName || selectedName === "Not Assigned") {
            onChange(allowUnassigned ? "Not Assigned" : "", null);
            return;
          }
          const found = standardPositions.find((p) => p.name === selectedName);
          const isRealDbId = found && !found.id.startsWith("std-");
          onChange(selectedName, isRealDbId ? found.id : null);
        }}
        required={required}
        className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none transition shadow-2xs cursor-pointer"
      >
        <option value="">{placeholder}</option>
        {allowUnassigned && <option value="Not Assigned">Not Assigned</option>}
        {/* If current value is legacy/unrecognized, show it as an option until changed */}
        {value && value !== "Not Assigned" && !matched && (
          <option value={value}>{value} (Current)</option>
        )}
        {standardPositions.map((pos) => (
          <option key={pos.id} value={pos.name}>
            {pos.name}
          </option>
        ))}
      </select>
    </div>
  );
}
