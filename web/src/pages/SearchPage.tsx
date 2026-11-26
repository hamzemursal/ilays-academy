import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Search, GraduationCap, Users, Briefcase } from "lucide-react";
import { api } from "../lib/api";

type SearchResult = {
  students: Array<{ id: string; permanentId: string; name: string; year: string; level: string; section: string }>;
  teachers: Array<{ id: string; publicId: string; name: string; email: string }>;
  staff: Array<{ id: string; publicId: string; name: string; role: string; designation: string }>;
};

export function SearchPage() {
  const [params] = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [result, setResult] = useState<SearchResult>({ students: [], teachers: [], staff: [] });
  const [error, setError] = useState("");

  useEffect(() => {
    if (query.trim().length < 2) {
      setResult({ students: [], teachers: [], staff: [] });
      return;
    }
    const handle = setTimeout(() => {
      api<SearchResult>(`/api/v1/search?q=${encodeURIComponent(query.trim())}`)
        .then(setResult)
        .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Search failed."));
    }, 250);
    return () => clearTimeout(handle);
  }, [query]);

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 py-2 text-xs sm:text-sm text-slate-900 shadow-2xs outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-100 placeholder:text-slate-400"
          placeholder="Search student ID, name, guardian phone, teacher, staff..."
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {error ? <p className="text-xs font-medium text-rose-600 rounded-xl bg-rose-50 p-2.5">{error}</p> : null}

      <section className="space-y-2.5">
        <div className="flex items-center gap-2">
          <GraduationCap className="h-4 w-4 text-blue-600" />
          <h2 className="text-sm font-bold text-slate-900">Students ({result.students.length})</h2>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {result.students.map((student) => (
            <Link key={student.id} to={`/school/students/${student.id}`} className="block rounded-xl border border-slate-200/90 bg-white p-3 shadow-2xs hover:border-blue-300 hover:shadow-xs transition">
              <p className="font-bold text-xs text-slate-900 hover:text-blue-600">{student.name}</p>
              <p className="mt-0.5 font-mono text-[11px] text-blue-700 font-semibold">{student.permanentId}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">{student.year} · {student.level} {student.section}</p>
            </Link>
          ))}
        </div>
        {!result.students.length && query.trim().length >= 2 ? <p className="text-xs text-slate-400 italic">No students matched.</p> : null}
      </section>

      <section className="space-y-2.5">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-emerald-600" />
          <h2 className="text-sm font-bold text-slate-900">Teachers ({result.teachers.length})</h2>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {result.teachers.map((teacher) => (
            <Link key={teacher.id} to={`/school/teachers/${teacher.id}`} className="block rounded-xl border border-slate-200/90 bg-white p-3 shadow-2xs hover:border-emerald-300 hover:shadow-xs transition">
              <p className="font-bold text-xs text-slate-900 hover:text-emerald-700">{teacher.name}</p>
              <p className="mt-0.5 font-mono text-[11px] text-emerald-700 font-semibold">{teacher.publicId}</p>
              <p className="mt-0.5 text-[11px] text-slate-500 truncate">{teacher.email}</p>
            </Link>
          ))}
        </div>
        {!result.teachers.length && query.trim().length >= 2 ? <p className="text-xs text-slate-400 italic">No teachers matched.</p> : null}
      </section>

      <section className="space-y-2.5">
        <div className="flex items-center gap-2">
          <Briefcase className="h-4 w-4 text-purple-600" />
          <h2 className="text-sm font-bold text-slate-900">Staff Members ({result.staff.length})</h2>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {result.staff.map((row) => (
            <Link key={row.id} to={`/school/staff/${row.id}`} className="block rounded-xl border border-slate-200/90 bg-white p-3 shadow-2xs hover:border-purple-300 hover:shadow-xs transition">
              <p className="font-bold text-xs text-slate-900 hover:text-purple-700">{row.name}</p>
              <p className="mt-0.5 font-mono text-[11px] text-purple-700 font-semibold">{row.publicId}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">{row.role} · {row.designation}</p>
            </Link>
          ))}
        </div>
        {!result.staff.length && query.trim().length >= 2 ? <p className="text-xs text-slate-400 italic">No staff matched.</p> : null}
      </section>
    </div>
  );
}
