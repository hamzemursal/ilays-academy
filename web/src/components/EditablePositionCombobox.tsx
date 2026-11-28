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

// The ONLY 3 standard staff roles allowed across the entire institution
export const STANDARD_STAFF_ROLES = [
  { id: "std-attendance", name: "Attendance" },
  { id: "std-accountant", name: "Accountant" },
  { id: "std-guard", name: "Guard" },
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
  // Strictly filter positions: ONLY Attendance, Accountant, and Guard are EVER allowed!
  const standardPositions = useMemo(() => {
    const dbPositions: Array<{ id: string; name: string }> = [];
    if (categories && categories.length > 0) {
      for (const cat of categories) {
        for (const pos of cat.positions || []) {
          dbPositions.push({ id: pos.id, name: pos.name });
        }
      }
    }

    return STANDARD_STAFF_ROLES.map((std) => {
      const match = dbPositions.find(
        (dbp) => dbp.name.trim().toLowerCase() === std.name.toLowerCase()
      );
      return match || std;
    });
  }, [categories]);

  // Clean label to avoid double asterisks if caller passes "Label *"
  const cleanLabel = label?.replace(/\s*\*+\s*$/, "");

  // Check if current value matches one of the 3 standard positions
  const matched = standardPositions.find(
    (p) =>
      (selectedPositionId && p.id === selectedPositionId) ||
      (value && p.name.toLowerCase() === value.trim().toLowerCase())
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
        {!matched && value && value.trim() !== "Not Assigned" && (
          <option value={value} disabled>
            {value} (Legacy / Not Allowed — Please select below)
          </option>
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
