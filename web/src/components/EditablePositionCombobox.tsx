import { useMemo } from "react";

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
  // Flattened list of all positions with category name
  const allPositions = useMemo(() => {
    const list: Array<{ id: string; name: string; categoryId: string; categoryName: string }> = [];
    for (const cat of categories) {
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
  }, [categories]);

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

  const currentSelectValue = matchedPos ? matchedPos.id : (value ? "__custom__" : "");

  // Clean label to avoid double asterisks if caller passes "Label *"
  const cleanLabel = label?.replace(/\s*\*+\s*$/, "");

  function handleSelectChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const posId = e.target.value;
    if (!posId || posId === "__custom__") {
      onChange("", null);
      return;
    }
    const found = allPositions.find((p) => p.id === posId);
    if (found) {
      onChange(found.name, found.id);
    } else {
      onChange("", null);
    }
  }

  return (
    <div className={`relative ${className}`}>
      {cleanLabel && (
        <div className="flex items-center justify-between mb-1.5">
          <label className="block text-xs font-bold text-slate-700">
            {cleanLabel} {required && <span className="text-rose-500">*</span>}
          </label>
          {value && !required && allowUnassigned && (
            <button
              type="button"
              onClick={() => onChange("", null)}
              className="text-[11px] font-semibold text-slate-400 hover:text-slate-600 transition cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      )}

      <select
        value={currentSelectValue}
        onChange={handleSelectChange}
        required={required}
        className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none transition shadow-2xs cursor-pointer"
      >
        <option value="">{placeholder}</option>
        {value && !matchedPos && (
          <option value="__custom__" disabled>
            {value} (Current)
          </option>
        )}
        {categories.map((cat) => (
          <optgroup key={cat.id} label={cat.name}>
            {cat.positions.map((pos) => (
              <option key={pos.id} value={pos.id}>
                {pos.name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
}
