import { useMemo, useState } from "react";
import { Edit3, ListFilter, X } from "lucide-react";

export type CategoryWithPositions = {
  id: string;
  name: string;
  positions: Array<{ id: string; name: string; description?: string | null }>;
};

type Props = {
  categories: CategoryWithPositions[];
  value: string;
  selectedPositionId?: string | null;
  onChange: (designation: string, positionId: string | null) => void;
  label?: string;
  placeholder?: string;
  allowUnassigned?: boolean;
  required?: boolean;
  className?: string;
};

const FALLBACK_CATEGORIES: CategoryWithPositions[] = [
  {
    id: "fallback-admin",
    name: "Administration & Office",
    positions: [
      { id: "pos-principal", name: "Principal / Headmaster" },
      { id: "pos-deputy-principal", name: "Deputy Principal" },
      { id: "pos-admin", name: "School Administrator" },
      { id: "pos-registrar", name: "Registrar / Admissions Officer" },
      { id: "pos-secretary", name: "Secretary / Receptionist" },
      { id: "pos-hr", name: "Human Resources Officer" },
    ],
  },
  {
    id: "fallback-finance",
    name: "Finance & Accounts",
    positions: [
      { id: "pos-accountant", name: "School Accountant" },
      { id: "pos-cashier", name: "Cashier / Bursar" },
      { id: "pos-procurement", name: "Procurement & Storekeeper" },
    ],
  },
  {
    id: "fallback-academic",
    name: "Academic Support & Welfare",
    positions: [
      { id: "pos-librarian", name: "Librarian" },
      { id: "pos-lab-tech", name: "Science Lab Technician" },
      { id: "pos-it-support", name: "IT Support / Computer Lab Attendant" },
      { id: "pos-counselor", name: "Guidance & Student Counselor" },
      { id: "pos-discipline", name: "Discipline & Welfare Master" },
      { id: "pos-matron", name: "Matron / Boarding Master" },
    ],
  },
  {
    id: "fallback-facilities",
    name: "Facilities, Security & Logistics",
    positions: [
      { id: "pos-driver", name: "School Bus Driver" },
      { id: "pos-security", name: "Security Guard / Watchman" },
      { id: "pos-chef", name: "Head Chef / Cook" },
      { id: "pos-kitchen-asst", name: "Kitchen Assistant" },
      { id: "pos-cleaner", name: "Cleaner / Janitor" },
      { id: "pos-electrician", name: "Maintenance & Electrician" },
      { id: "pos-nurse", name: "School Nurse / First Aider" },
    ],
  },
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
  // Use provided categories if available, otherwise use fallback categories
  const activeCategories = useMemo(() => {
    if (categories && categories.length > 0 && categories.some((c) => c.positions && c.positions.length > 0)) {
      return categories;
    }
    return FALLBACK_CATEGORIES;
  }, [categories]);

  // Flattened list of all positions with category name
  const allPositions = useMemo(() => {
    const list: Array<{ id: string; name: string; categoryId: string; categoryName: string }> = [];
    for (const cat of activeCategories) {
      for (const pos of cat.positions) {
        list.push({
          id: pos.id,
          name: pos.name,
          categoryId: cat.id,
          categoryName: cat.name,
        });
      }
    }
    return list;
  }, [activeCategories]);

  // Find matching position id from selectedPositionId or value
  const matchedPos = useMemo(() => {
    if (selectedPositionId) {
      const found = allPositions.find((p) => p.id === selectedPositionId);
      if (found) return found;
    }
    if (value) {
      const found = allPositions.find((p) => p.name.toLowerCase() === value.trim().toLowerCase());
      if (found) return found;
    }
    return null;
  }, [selectedPositionId, value, allPositions]);

  // Determine if we should start in custom typing mode (if value is custom and not in predefined positions)
  const [isCustomMode, setIsCustomMode] = useState(Boolean(value && !matchedPos));

  const currentSelectValue = matchedPos ? matchedPos.id : (value ? "__custom__" : "");

  // Clean label to avoid double asterisks if caller passes "Label *"
  const cleanLabel = label?.replace(/\s*\*+\s*$/, "");

  function handleSelectChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const posId = e.target.value;
    if (posId === "__enter_custom__") {
      setIsCustomMode(true);
      return;
    }
    if (!posId || posId === "__custom__") {
      onChange("", null);
      return;
    }
    const found = allPositions.find((p) => p.id === posId);
    if (found) {
      // If it's a real database position (doesn't start with pos- or fallback-), pass id
      const isRealDbId = !found.id.startsWith("pos-") && !found.categoryId.startsWith("fallback-");
      onChange(found.name, isRealDbId ? found.id : null);
    } else {
      onChange("", null);
    }
  }

  function handleCustomInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value;
    const found = allPositions.find((p) => p.name.toLowerCase() === val.trim().toLowerCase());
    const isRealDbId = found && !found.id.startsWith("pos-") && !found.categoryId.startsWith("fallback-");
    onChange(val, isRealDbId ? found.id : null);
  }

  return (
    <div className={`relative ${className}`}>
      {/* Header with Title and Mode Switch Toggle */}
      <div className="flex items-center justify-between mb-1.5">
        <label className="block text-xs font-bold text-slate-700">
          {cleanLabel} {required && <span className="text-rose-500">*</span>}
        </label>
        <div className="flex items-center gap-2">
          {value && !required && allowUnassigned && (
            <button
              type="button"
              onClick={() => {
                onChange("", null);
                setIsCustomMode(false);
              }}
              className="text-[11px] font-semibold text-slate-400 hover:text-slate-600 transition cursor-pointer"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsCustomMode(!isCustomMode)}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-700 transition cursor-pointer"
          >
            {isCustomMode ? (
              <>
                <ListFilter className="h-3 w-3" />
                <span>Choose from list</span>
              </>
            ) : (
              <>
                <Edit3 className="h-3 w-3" />
                <span>Type custom</span>
              </>
            )}
          </button>
        </div>
      </div>

      {isCustomMode ? (
        /* Free-form Custom Text Input */
        <div className="relative">
          <input
            type="text"
            required={required}
            value={value}
            onChange={handleCustomInputChange}
            placeholder="Type custom position (e.g. Bus Driver, Security Guard, Head Cook)..."
            className="w-full rounded-xl border border-blue-400 bg-white px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-900 focus:border-blue-600 focus:ring-1 focus:ring-blue-500 focus:outline-none transition shadow-2xs"
            autoFocus
          />
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
            <span>Custom position mode</span>
            <button
              type="button"
              onClick={() => setIsCustomMode(false)}
              className="text-blue-600 font-semibold hover:underline"
            >
              Select predefined instead
            </button>
          </div>
        </div>
      ) : (
        /* Predefined Position Dropdown with Categories */
        <select
          value={currentSelectValue}
          onChange={handleSelectChange}
          required={required}
          className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none transition shadow-2xs cursor-pointer"
        >
          <option value="">{placeholder}</option>
          <option value="__enter_custom__" className="text-blue-600 font-bold bg-blue-50">
            ✏️ + Type Custom Position Title...
          </option>
          {value && !matchedPos && (
            <option value="__custom__">
              {value} (Current Custom)
            </option>
          )}
          {activeCategories.map((cat) => (
            <optgroup key={cat.id} label={cat.name}>
              {cat.positions.map((pos) => (
                <option key={pos.id} value={pos.id}>
                  {pos.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      )}
    </div>
  );
}
