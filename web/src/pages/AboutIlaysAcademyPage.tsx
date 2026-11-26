import { useEffect, useState, useMemo } from "react";
import {
  Building2,
  Calendar,
  GraduationCap,
  MapPin,
  BookOpen,
  Award,
  Sparkles,
  ArrowRight,
  School,
  Compass,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";
import { api, type SessionUser } from "../lib/api";

type InstitutionStats = {
  institutionName: string;
  established: number;
  totalBranches: number;
};

// Soft UI image component with elegant fallback illustration and multi-format cascading
function SoftImage({
  src,
  alt,
  className = "",
  imageFit = "cover",
  fallbackIcon: FallbackIcon = School,
  fallbackLabel = "Ilays Academy",
}: {
  src: string | string[];
  alt: string;
  className?: string;
  imageFit?: "cover" | "contain";
  fallbackIcon?: React.ComponentType<{ className?: string }>;
  fallbackLabel?: string;
}) {
  const sources = useMemo(() => (Array.isArray(src) ? src : [src]), [JSON.stringify(src)]);
  const [sourceIndex, setSourceIndex] = useState(0);
  const [hasError, setHasError] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setSourceIndex(0);
    setHasError(false);
    setLoaded(false);
  }, [JSON.stringify(src)]);

  const currentSrc = sources[sourceIndex];

  const handleImgError = () => {
    setSourceIndex((prev) => {
      if (prev + 1 < sources.length) {
        return prev + 1;
      }
      setHasError(true);
      return prev;
    });
    setLoaded(false);
  };

  if (hasError || !currentSrc) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-blue-50/80 via-slate-50 to-slate-200/70 p-6 text-center border-b-2 border-slate-200 ${className}`}
      >
        <div className="grid h-16 w-16 place-items-center rounded-2xl bg-white shadow-md border-2 border-slate-200 text-[#1D4ED8]">
          <FallbackIcon className="h-8 w-8" />
        </div>
        <p className="mt-3 text-xs font-bold text-[#173B70]">{fallbackLabel}</p>
        <span className="text-[10px] text-slate-500 font-semibold mt-0.5">Official Institutional Asset</span>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-slate-100 ${className}`}>
      {!loaded && (
        <div className="absolute inset-0 flex items-center justify-center bg-blue-50/50 animate-pulse">
          <FallbackIcon className="h-8 w-8 text-[#1D4ED8]/30" />
        </div>
      )}
      <img
        key={currentSrc}
        src={currentSrc}
        alt={alt}
        className={`h-full w-full ${imageFit === "contain" ? "object-contain" : "object-cover"} transition-opacity duration-300 ${loaded ? "opacity-100" : "opacity-0"}`}
        onLoad={() => setLoaded(true)}
        onError={handleImgError}
      />
    </div>
  );
}

export function AboutIlaysAcademyPage({ user: _user }: { user?: SessionUser }) {
  const [stats, setStats] = useState<InstitutionStats>({
    institutionName: "Ilays Academy",
    established: 2017,
    totalBranches: 8,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<InstitutionStats>("/api/v1/dashboard/about-institution")
      .then((data) => {
        if (data && typeof data.totalBranches === "number") {
          setStats(data);
        }
      })
      .catch(() => {
        // Fallback default
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    // Background: Soft slate/neutral background so all white cards stand out with crisp distinction
    <div className="w-full bg-[#F8FAFC] text-[#475569] antialiased">
      {/* Container with generous professional padding */}
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8 space-y-10 sm:space-y-12">

        {/* =========================================================================
            SECTION A: HERO SECTION
        ========================================================================= */}
        <section className="relative overflow-hidden rounded-3xl border-2 border-slate-200/90 bg-white p-6 sm:p-10 shadow-sm">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7 space-y-5">
              {/* Institutional Pill Badges */}
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex items-center gap-2 rounded-full bg-[#EFF6FF] px-3.5 py-1 text-xs font-bold text-[#1D4ED8] border-2 border-blue-200">
                  <span className="h-2 w-2 rounded-full bg-[#1D4ED8] animate-pulse" />
                  <span>Official Institution Profile</span>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-50 px-3 py-1 text-xs font-semibold text-[#173B70] border-2 border-slate-200">
                  <Calendar className="h-3.5 w-3.5 text-[#1D4ED8]" />
                  <span>Established 2017</span>
                </div>
              </div>

              {/* Institution Identity & Title */}
              <div>
                <div className="flex items-center gap-3 mb-2">
                  <img
                    src="/school-logo.svg"
                    alt="Ilays Academy Logo"
                    className="h-10 w-10 sm:h-12 sm:w-12 rounded-xl object-contain shadow-xs border border-slate-200"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = "none";
                    }}
                  />
                  <span className="text-xs font-black uppercase tracking-widest text-[#1D4ED8]">
                    ILAYS ACADEMY
                  </span>
                </div>

                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-[#173B70] leading-[1.15]">
                  About Ilays Academy
                </h1>
                <p className="mt-2.5 text-lg sm:text-xl font-medium italic text-[#1D4ED8]">
                  &ldquo;Building Knowledge. Inspiring Futures.&rdquo;
                </p>
              </div>

              {/* Location & Brief */}
              <p className="text-sm sm:text-base text-[#475569] leading-relaxed">
                A premier educational institution established in 2017, dedicated to academic excellence,
                intellectual growth, and empowering future generations with comprehensive education
                from foundational primary studies to higher university degrees.
              </p>

              <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-2 text-xs sm:text-sm font-semibold text-[#173B70]">
                <MapPin className="h-4 w-4 text-[#1D4ED8] shrink-0" />
                <span>Laascaanood, Gobolka Sool, Maamulka Waqooyi Bari, Somalia</span>
              </div>
            </div>

            {/* Hero Campus Image Container */}
            <div className="lg:col-span-5">
              <div className="relative overflow-hidden rounded-3xl border-2 border-slate-200 bg-slate-100 shadow-md group">
                <SoftImage
                  src={[
                    "/images/about/campus-hero.svg",
                    "/images/about/campus-hero.jpg",
                    "/images/about/campus-hero.png",
                  ]}
                  alt="Ilays Academy Campus"
                  className="h-72 sm:h-80 w-full"
                  fallbackIcon={Building2}
                  fallbackLabel="Ilays Academy Main Campus"
                />

                {/* Floating Inner Card (High-Contrast, Clearly Defined, Never Merged) */}
                <div className="absolute bottom-3 left-3 right-3 rounded-2xl bg-white/95 backdrop-blur-md p-3 sm:p-3.5 border border-slate-200/90 shadow-lg flex items-center justify-between z-20">
                  <div className="min-w-0 pr-2">
                    <p className="text-xs sm:text-sm font-extrabold text-[#173B70] truncate">
                      Ilays Academy Campus
                    </p>
                    <p className="text-[11px] font-medium text-slate-500 truncate flex items-center gap-1 mt-0.5">
                      <MapPin className="h-3 w-3 text-[#1D4ED8] shrink-0" />
                      Laascaanood, Sool · Somalia
                    </p>
                  </div>
                  <span className="shrink-0 rounded-xl bg-blue-50 border border-blue-200 px-2.5 py-1 text-[11px] font-extrabold text-[#1D4ED8] shadow-2xs">
                    Est. 2017
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* =========================================================================
            SECTION B: WHO WE ARE (OVERVIEW)
        ========================================================================= */}
        <section className="rounded-3xl border-2 border-slate-200/90 bg-white p-6 sm:p-10 shadow-sm">
          <div className="max-w-3xl space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
              <Sparkles className="h-4 w-4" />
              <span>Institutional Overview</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#173B70]">
              Who We Are
            </h2>
            <div className="space-y-4 text-sm sm:text-base text-[#475569] leading-relaxed pt-2">
              <p>
                Ilays Academy is a distinguished educational institution committed to quality education, academic
                development, and expanding educational opportunities across the region. Founded on core principles
                of academic integrity, student discipline, and lifelong learning, the academy nurtures young minds
                to achieve their highest potential.
              </p>
              <p>
                The institution started its educational journey in 2017 with two branches in Laascaanood. Through
                unwavering dedication from leadership, educators, and the community, Ilays Academy has systematically
                grown into a modern educational network of eight branches, providing continuous learning pathways
                from early primary instruction through secondary excellence and higher education.
              </p>
            </div>

            {/* Inner Distinct Highlight Card */}
            <div className="mt-5 rounded-2xl border-2 border-blue-100 bg-[#EFF6FF]/60 p-4 sm:p-5 flex items-start gap-3.5">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#1D4ED8] text-white shadow-xs">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-[#173B70]">
                  Commitment to Educational Excellence
                </h4>
                <p className="mt-1 text-xs sm:text-sm text-[#475569] leading-relaxed">
                  Every branch operates under standardized academic curricula, certified instructional staff, and modern learning environments to prepare students for impactful leadership in their communities.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* =========================================================================
            SECTION C: INSTITUTIONAL STATISTICS
        ========================================================================= */}
        <section className="grid gap-6 sm:grid-cols-2">
          {/* Total Branches (DYNAMIC from database) */}
          <div className="relative overflow-hidden rounded-3xl border-2 border-slate-200/90 bg-white p-6 sm:p-8 shadow-sm hover:border-blue-400 hover:shadow-md transition-all">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8] bg-blue-50 px-3 py-1 rounded-full border border-blue-200/70">
                Current Structure
              </span>
              <div className="grid h-11 w-11 place-items-center rounded-2xl bg-[#EFF6FF] text-[#1D4ED8] border-2 border-blue-200">
                <Building2 className="h-5 w-5" />
              </div>
            </div>

            {/* Inner Stat Display Box */}
            <div className="mt-4 rounded-2xl border-2 border-slate-200/80 bg-slate-50/70 p-4 sm:p-5">
              <div className="flex items-baseline gap-2">
                <span className="text-4xl sm:text-5xl font-black tracking-tight text-[#173B70]">
                  {loading ? "..." : stats.totalBranches}
                </span>
                <span className="text-base font-bold text-[#1D4ED8]">Branches</span>
              </div>
              <p className="mt-2 text-xs sm:text-sm text-[#475569] leading-relaxed">
                Active educational branches operating under the unified academic administration of Ilays Academy.
              </p>
            </div>

            <div className="mt-4 pt-3 border-t-2 border-slate-100 flex items-center justify-between text-[11px] text-[#475569]">
              <span className="font-medium">Dynamic Database Count</span>
              <span className="font-bold text-[#1D4ED8] flex items-center gap-1 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">
                <CheckCircle2 className="h-3.5 w-3.5" /> Live Verified
              </span>
            </div>
          </div>

          {/* Established Year (STATIC) */}
          <div className="relative overflow-hidden rounded-3xl border-2 border-slate-200/90 bg-white p-6 sm:p-8 shadow-sm hover:border-blue-400 hover:shadow-md transition-all">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#173B70] bg-slate-100 px-3 py-1 rounded-full border border-slate-200">
                Institutional Foundation
              </span>
              <div className="grid h-11 w-11 place-items-center rounded-2xl bg-slate-100 text-[#173B70] border-2 border-slate-200">
                <Calendar className="h-5 w-5" />
              </div>
            </div>

            {/* Inner Stat Display Box */}
            <div className="mt-4 rounded-2xl border-2 border-slate-200/80 bg-slate-50/70 p-4 sm:p-5">
              <div className="flex items-baseline gap-2">
                <span className="text-4xl sm:text-5xl font-black tracking-tight text-[#173B70]">
                  2017
                </span>
                <span className="text-base font-bold text-[#173B70]">Year Established</span>
              </div>
              <p className="mt-2 text-xs sm:text-sm text-[#475569] leading-relaxed">
                Founded in Laascaanood with a progressive mission to elevate regional educational standards.
              </p>
            </div>

            <div className="mt-4 pt-3 border-t-2 border-slate-100 flex items-center justify-between text-[11px] text-[#475569]">
              <span className="font-medium">Official Founding Year</span>
              <span className="font-bold text-[#173B70] bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                Laascaanood, Somalia
              </span>
            </div>
          </div>
        </section>

        {/* =========================================================================
            SECTION D: OUR HISTORY & GROWTH (WITH CLEAR VISIBLE NESTED CARDS)
        ========================================================================= */}
        <section className="rounded-3xl border-2 border-slate-200/90 bg-white p-6 sm:p-10 shadow-sm">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
              <Compass className="h-4 w-4" />
              <span>Milestones</span>
            </div>
            <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#173B70]">
              Our History
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-[#475569]">
              The strategic evolution and structured growth of Ilays Academy from its inception to the present day.
            </p>
          </div>

          {/* Timeline Grid: Horizontal on Desktop, Vertical on Mobile */}
          <div className="grid gap-6 md:grid-cols-3 relative">
            {/* Desktop Connector Line */}
            <div className="hidden md:block absolute top-7 left-12 right-12 h-0.5 bg-slate-200 -z-0" />

            {/* Step 1: 2017 - The Beginning (Nested Card with Distinct Border & Contrast) */}
            <div className="relative z-10 flex flex-col items-start md:items-center text-left md:text-center p-6 rounded-2xl border-2 border-slate-200 bg-slate-50/80 shadow-xs hover:border-blue-300 hover:bg-white transition-all">
              <div className="grid h-14 w-14 place-items-center rounded-2xl bg-[#EFF6FF] text-[#1D4ED8] font-bold text-sm border-2 border-blue-200 shadow-xs">
                2017
              </div>
              <h3 className="mt-4 text-base font-bold text-[#173B70]">
                The Beginning
              </h3>
              <p className="mt-2 text-xs sm:text-sm text-[#475569] leading-relaxed">
                Ilays Academy began its educational journey in 2017 with two branches in Laascaanood, setting high academic standards from day one.
              </p>
            </div>

            {/* Step 2: Growth and Development (Nested Card with Distinct Border & Contrast) */}
            <div className="relative z-10 flex flex-col items-start md:items-center text-left md:text-center p-6 rounded-2xl border-2 border-slate-200 bg-slate-50/80 shadow-xs hover:border-blue-300 hover:bg-white transition-all">
              <div className="grid h-14 w-14 place-items-center rounded-2xl bg-[#EFF6FF] text-[#1D4ED8] font-bold text-sm border-2 border-blue-200 shadow-xs">
                <ArrowRight className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-bold text-[#173B70]">
                Growth and Development
              </h3>
              <p className="mt-2 text-xs sm:text-sm text-[#475569] leading-relaxed">
                The institution expanded its educational services, broadened its institutional reach, and strengthened its organizational structure.
              </p>
            </div>

            {/* Step 3: Today - Institutional Growth (Nested Card with Distinct Tint & Border) */}
            <div className="relative z-10 flex flex-col items-start md:items-center text-left md:text-center p-6 rounded-2xl border-2 border-blue-200 bg-[#EFF6FF]/60 shadow-xs hover:border-blue-400 hover:bg-[#EFF6FF]/90 transition-all">
              <div className="grid h-14 w-14 place-items-center rounded-2xl bg-[#1D4ED8] text-white font-bold text-sm border-2 border-white shadow-xs">
                Today
              </div>
              <h3 className="mt-4 text-base font-bold text-[#173B70]">
                Institutional Growth
              </h3>
              <p className="mt-2 text-xs sm:text-sm text-[#475569] leading-relaxed">
                Ilays Academy has grown to eight branches, covering primary, secondary, and university-level education through Ilays National University.
              </p>
            </div>
          </div>
        </section>

        {/* =========================================================================
            SECTION E: FOUNDER PROFILE
        ========================================================================= */}
        <section className="rounded-3xl border-2 border-slate-200/90 bg-white p-6 sm:p-10 shadow-sm">
          <div className="grid gap-8 md:grid-cols-12 md:items-center">
            {/* Founder Photograph Container (Nested Card) */}
            <div className="md:col-span-5 flex justify-center">
              <div className="relative w-full max-w-sm overflow-hidden rounded-3xl border-2 border-slate-200 bg-slate-50 shadow-md">
                <SoftImage
                  src={[
                    "/images/about/founder-tungub.svg",
                    "/images/about/founder-tungub.jpg",
                    "/images/about/founder-tungub.png",
                    "/images/about/founder-tungub.webp",
                  ]}
                  alt="Professor Cabdisalaan Maxamed Xuseen Tungub"
                  className="aspect-square w-full bg-white p-2"
                  imageFit="contain"
                  fallbackIcon={Award}
                  fallbackLabel="Professor Cabdisalaan M. Xuseen Tungub"
                />
                <div className="p-4 bg-white border-t-2 border-slate-200 text-center">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
                    Founder & Visionary
                  </span>
                  <p className="mt-0.5 text-xs text-[#475569] font-medium">Ilays Academy</p>
                </div>
              </div>
            </div>

            {/* Founder Description */}
            <div className="md:col-span-7 space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
                <Award className="h-4 w-4" />
                <span>Leadership & Vision</span>
              </div>

              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#173B70]">
                Our Founder
              </h2>

              {/* Nested Bio Card */}
              <div className="rounded-2xl border-2 border-blue-200/90 bg-[#EFF6FF]/70 p-5 space-y-1.5 shadow-xs">
                <h3 className="text-lg sm:text-xl font-bold text-[#173B70]">
                  Professor Cabdisalaan Maxamed Xuseen Tungub
                </h3>
                <p className="text-xs font-semibold text-[#1D4ED8]">
                  Founder of Ilays Academy
                </p>
                <p className="text-[11px] text-slate-600 font-medium">
                  Established the institution in 2017 in Laascaanood, Somalia.
                </p>
              </div>

              <p className="text-sm sm:text-base text-[#475569] leading-relaxed">
                Under the visionary leadership and academic stewardship of Professor Cabdisalaan Maxamed Xuseen Tungub,
                Ilays Academy was founded with the resolute belief that accessible, high-quality education is the
                most powerful catalyst for societal advancement and community empowerment.
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-3 text-xs font-semibold text-[#173B70]">
                <span className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 shadow-2xs">
                  <CheckCircle2 className="h-4 w-4 text-[#1D4ED8]" />
                  Educational Leadership
                </span>
                <span className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 shadow-2xs">
                  <CheckCircle2 className="h-4 w-4 text-[#1D4ED8]" />
                  Institutional Stewardship
                </span>
                <span className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 shadow-2xs">
                  <CheckCircle2 className="h-4 w-4 text-[#1D4ED8]" />
                  Continuous Academic Development
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* =========================================================================
            SECTION F: OUR EDUCATIONAL JOURNEY (ACROSS ALL LEVELS)
        ========================================================================= */}
        <section className="space-y-8">
          <div className="text-center max-w-2xl mx-auto">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
              <GraduationCap className="h-4 w-4" />
              <span>Academic Spectrum</span>
            </div>
            <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#173B70]">
              Educational Excellence Across All Levels
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-[#475569]">
              Comprehensive learning pathways designed to guide students from early childhood to professional university degrees.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            {/* 1. Primary Education Card */}
            <article className="group flex flex-col overflow-hidden rounded-3xl border-2 border-slate-200/90 bg-white shadow-sm hover:border-blue-400 hover:shadow-lg hover:-translate-y-1 transition-all duration-200">
              <SoftImage
                src={[
                  "/images/about/primary-education.svg",
                  "/images/about/primary-education.jpg",
                  "/images/about/primary-education.png",
                ]}
                alt="Primary Education at Ilays Academy"
                className="h-48 w-full object-cover border-b-2 border-slate-200"
                fallbackIcon={BookOpen}
                fallbackLabel="Primary Education"
              />
              <div className="flex flex-1 flex-col p-6">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                  Foundation
                </span>
                <h3 className="mt-1 text-lg font-bold text-[#173B70]">
                  Primary Education
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-[#475569] leading-relaxed flex-1">
                  Focusing on foundational literacy, numeracy, ethical character development, and interactive learning environments that spark curiosity in young learners.
                </p>
                <div className="mt-4 pt-3 border-t-2 border-slate-100 flex items-center justify-between text-[11px] text-[#475569]">
                  <span className="font-medium">Foundational Tier</span>
                  <span className="font-bold text-[#1D4ED8] bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">
                    Core Curriculum
                  </span>
                </div>
              </div>
            </article>

            {/* 2. Secondary Education Card */}
            <article className="group flex flex-col overflow-hidden rounded-3xl border-2 border-slate-200/90 bg-white shadow-sm hover:border-blue-400 hover:shadow-lg hover:-translate-y-1 transition-all duration-200">
              <SoftImage
                src={[
                  "/images/about/secondary-education.svg",
                  "/images/about/secondary-education.jpg",
                  "/images/about/secondary-education.png",
                ]}
                alt="Secondary Education at Ilays Academy"
                className="h-48 w-full object-cover border-b-2 border-slate-200"
                fallbackIcon={School}
                fallbackLabel="Secondary Education"
              />
              <div className="flex flex-1 flex-col p-6">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                  Academic Growth
                </span>
                <h3 className="mt-1 text-lg font-bold text-[#173B70]">
                  Secondary Education
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-[#475569] leading-relaxed flex-1">
                  Rigorous academic curriculum, scientific laboratory experiments, critical thinking, and disciplined exam preparation that prepares scholars for higher education.
                </p>
                <div className="mt-4 pt-3 border-t-2 border-slate-100 flex items-center justify-between text-[11px] text-[#475569]">
                  <span className="font-medium">Advanced Tier</span>
                  <span className="font-bold text-[#1D4ED8] bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">
                    Science & Arts
                  </span>
                </div>
              </div>
            </article>

            {/* 3. Higher Education – Ilays National University */}
            <article className="group flex flex-col overflow-hidden rounded-3xl border-2 border-blue-200 bg-gradient-to-b from-[#EFF6FF]/40 via-white to-white shadow-sm hover:border-blue-400 hover:shadow-lg hover:-translate-y-1 transition-all duration-200">
              <SoftImage
                src={[
                  "/images/about/university-education.svg",
                  "/images/about/university-education.jpg",
                  "/images/about/university-education.png",
                ]}
                alt="Ilays National University"
                className="h-48 w-full object-cover border-b-2 border-blue-200"
                fallbackIcon={GraduationCap}
                fallbackLabel="Ilays National University"
              />
              <div className="flex flex-1 flex-col p-6">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                  Higher Education
                </span>
                <h3 className="mt-1 text-lg font-bold text-[#173B70]">
                  Ilays National University
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-[#475569] leading-relaxed flex-1">
                  Extending the educational journey through specialized university degrees, professional development, and community-centered higher academic excellence.
                </p>
                <div className="mt-4 pt-3 border-t-2 border-blue-100 flex items-center justify-between text-[11px] text-[#475569]">
                  <span className="font-medium">Tertiary Level</span>
                  <span className="font-bold text-[#1D4ED8] bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                    University Degree
                  </span>
                </div>
              </div>
            </article>
          </div>
        </section>

        {/* =========================================================================
            SECTION G: FOOTER
        ========================================================================= */}
        <footer className="rounded-3xl border-2 border-slate-200/90 bg-white p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
            <div className="flex items-center gap-3">
              <img
                src="/school-logo.svg"
                alt="Ilays Academy Logo"
                className="h-9 w-9 rounded-xl object-contain shadow-2xs border border-slate-200"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = "none";
                }}
              />
              <div>
                <p className="text-sm font-extrabold text-[#173B70] tracking-tight">
                  ILAYS ACADEMY
                </p>
                <p className="text-xs italic text-[#1D4ED8]">
                  &ldquo;Building Knowledge. Inspiring Futures.&rdquo;
                </p>
              </div>
            </div>

            <div className="text-xs text-[#475569] space-y-0.5">
              <p className="font-semibold text-[#173B70]">Laascaanood, Somalia</p>
              <p className="text-slate-500 font-medium">Established 2017 · 8 Educational Branches</p>
            </div>
          </div>
        </footer>

      </div>
    </div>
  );
}
