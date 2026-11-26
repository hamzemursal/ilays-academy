import React, { useState, useEffect, useRef } from "react";
import {
  Sparkles,
  Calendar,
  Type,
  Palette,
  Check,
  X,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Building2,
  GraduationCap,
  Bold,
  Italic,
  Quote,
  Heading,
  List,
  Highlighter,
  FileText,
  BadgeCheck,
} from "lucide-react";
import { api } from "../lib/api";

export interface OrganizationHeritage {
  id: string;
  name: string;
  motto?: string | null;
  description?: string | null;
  foundedYear?: number | null;
  descriptionFont?: "sans" | "serif" | "mono" | null;
  descriptionColor?: "blue" | "indigo" | "emerald" | "slate" | null;
  _count?: {
    schools?: number;
    employees?: number;
    schoolAdmins?: number;
  };
}

// ============================================================================
// CLEAN INLINE PARSER (STRIPS ALL RAW ASTERISKS, HASHES, AND SYMBOLS)
// ============================================================================

interface InlineToken {
  type: string;
  color?: string;
  content: string;
}

function parseInlineTokens(text: string): InlineToken[] {
  // First normalize [bold] and [italic] tags
  let clean = text
    .replace(/\[bold\]([\s\S]*?)\[\/bold\]/gi, '**$1**')
    .replace(/\[italic\]([\s\S]*?)\[\/italic\]/gi, '*$1*');

  const regex =
    /\[color=(blue|indigo|emerald|green|amber|gold|rose|red|purple|cyan)\]([\s\S]*?)\[\/color\]|\[font=(serif|mono|sans)\]([\s\S]*?)\[\/font\]|\[badge=(blue|indigo|emerald|amber|gold|rose|purple|slate)\]([\s\S]*?)\[\/badge\]|\[(blue|indigo|emerald|green|amber|gold|rose|red|purple|cyan|serif|mono|sans|highlight|pill|badge|quote|title)\]([\s\S]*?)\[\/\7\]|\{(blue|indigo|emerald|green|amber|gold|rose|red|purple|cyan|serif|mono|sans|highlight|pill|badge|quote|title)\}([\s\S]*?)\{\/\9\}|\*\*(.*?)\*\*|\*(.*?)\*|\b(19\d\d|20\d\d|\d+(?:,\d+)*(?:\+)?(?:\s*(?:years?|students?|campuses?|branches?|graduates?))?)\b/gi;

  let lastIndex = 0;
  const tokens: InlineToken[] = [];
  let match: RegExpExecArray | null;

  while ((match = regex.exec(clean)) !== null) {
    if (match.index > lastIndex) {
      // Strip any stray asterisks or hashes from the raw text
      const rawText = clean.slice(lastIndex, match.index).replace(/[\*#]+/g, "");
      if (rawText) tokens.push({ type: "text", content: rawText });
    }

    if (match[1]) {
      tokens.push({ type: "color", color: match[1].toLowerCase(), content: match[2].replace(/[\*#]+/g, "") });
    } else if (match[3]) {
      tokens.push({ type: "font", color: match[3].toLowerCase(), content: match[4].replace(/[\*#]+/g, "") });
    } else if (match[5]) {
      tokens.push({ type: "badge", color: match[5].toLowerCase(), content: match[6].replace(/[\*#]+/g, "") });
    } else if (match[7]) {
      tokens.push({ type: match[7].toLowerCase(), content: match[8].replace(/[\*#]+/g, "") });
    } else if (match[9]) {
      tokens.push({ type: match[9].toLowerCase(), content: match[10].replace(/[\*#]+/g, "") });
    } else if (match[11] !== undefined) {
      tokens.push({ type: "bold", content: match[11].replace(/[\*#]+/g, "") });
    } else if (match[12] !== undefined) {
      tokens.push({ type: "italic", content: match[12].replace(/[\*#]+/g, "") });
    } else if (match[13] !== undefined) {
      tokens.push({ type: "milestone", content: match[13] });
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < clean.length) {
    const rawText = clean.slice(lastIndex).replace(/[\*#]+/g, "");
    if (rawText) tokens.push({ type: "text", content: rawText });
  }

  return tokens;
}

function renderInline(
  tokens: InlineToken[],
  baseColorScheme: "blue" | "indigo" | "emerald" | "slate" = "blue",
  depth = 0
): React.ReactNode[] {
  return tokens.map((token, idx) => {
    const key = `${depth}-${idx}`;

    let tagType = token.type;
    let colorName = token.color || tagType;
    if (colorName === "green") colorName = "emerald";
    if (colorName === "gold") colorName = "amber";
    if (colorName === "red") colorName = "rose";

    // Text Colors
    const textColors: Record<string, string> = {
      blue: "font-bold text-blue-600",
      indigo: "font-bold text-indigo-600",
      emerald: "font-bold text-emerald-600",
      amber: "font-bold text-amber-600",
      rose: "font-bold text-rose-600",
      purple: "font-bold text-purple-600",
      cyan: "font-bold text-cyan-600",
      slate: "font-bold text-slate-800",
    };

    if (tagType === "color" || textColors[colorName]) {
      const cls = textColors[colorName] || textColors.blue;
      const inner = depth < 2 ? renderInline(parseInlineTokens(token.content), baseColorScheme, depth + 1) : token.content;
      return (
        <span key={key} className={cls}>
          {inner}
        </span>
      );
    }

    // Word Font Styles
    if (tagType === "serif" || (tagType === "font" && token.color === "serif")) {
      const inner = depth < 2 ? renderInline(parseInlineTokens(token.content), baseColorScheme, depth + 1) : token.content;
      return (
        <span key={key} className="font-serif italic text-slate-900 font-semibold px-0.5">
          {inner}
        </span>
      );
    }

    if (tagType === "mono" || (tagType === "font" && token.color === "mono")) {
      const inner = depth < 2 ? renderInline(parseInlineTokens(token.content), baseColorScheme, depth + 1) : token.content;
      return (
        <code key={key} className="font-mono text-[0.88em] bg-slate-100 text-slate-900 px-1.5 py-0.5 rounded border border-slate-200/80 font-bold mx-0.5">
          {inner}
        </code>
      );
    }

    if (tagType === "sans" || (tagType === "font" && token.color === "sans")) {
      const inner = depth < 2 ? renderInline(parseInlineTokens(token.content), baseColorScheme, depth + 1) : token.content;
      return (
        <span key={key} className="font-sans font-semibold">
          {inner}
        </span>
      );
    }

    // Badges / Pills
    if (tagType === "badge" || tagType === "pill") {
      const badgeStyles: Record<string, string> = {
        blue: "bg-blue-100/90 text-blue-900 border-blue-200/90",
        indigo: "bg-indigo-100/90 text-indigo-900 border-indigo-200/90",
        emerald: "bg-emerald-100/90 text-emerald-900 border-emerald-200/90",
        amber: "bg-amber-100/90 text-amber-950 border-amber-200/90",
        rose: "bg-rose-100/90 text-rose-900 border-rose-200/90",
        purple: "bg-purple-100/90 text-purple-900 border-purple-200/90",
        slate: "bg-slate-200 text-slate-900 border-slate-300",
      };
      const style = badgeStyles[colorName] || badgeStyles[baseColorScheme] || badgeStyles.blue;
      const inner = depth < 2 ? renderInline(parseInlineTokens(token.content), baseColorScheme, depth + 1) : token.content;
      return (
        <span
          key={key}
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold border shadow-2xs mx-1 align-baseline ${style}`}
        >
          <Sparkles className="h-2.5 w-2.5 opacity-70 shrink-0" />
          <span>{inner}</span>
        </span>
      );
    }

    // Glowing Highlight
    if (tagType === "highlight") {
      const inner = depth < 2 ? renderInline(parseInlineTokens(token.content), baseColorScheme, depth + 1) : token.content;
      return (
        <mark key={key} className="bg-amber-100 text-amber-950 font-bold px-1.5 py-0.5 rounded border border-amber-300/80 mx-0.5">
          {inner}
        </mark>
      );
    }

    // Bold text (clean bold, NO asterisks!)
    if (tagType === "bold") {
      const boldStyles: Record<string, string> = {
        blue: "text-blue-950 font-black",
        indigo: "text-indigo-950 font-black",
        emerald: "text-emerald-950 font-black",
        slate: "text-slate-950 font-black",
      };
      const cls = boldStyles[baseColorScheme] || boldStyles.blue;
      const inner = depth < 2 ? renderInline(parseInlineTokens(token.content), baseColorScheme, depth + 1) : token.content;
      return (
        <strong key={key} className={cls}>
          {inner}
        </strong>
      );
    }

    // Italic text (clean italic, NO asterisks!)
    if (tagType === "italic") {
      const inner = depth < 2 ? renderInline(parseInlineTokens(token.content), baseColorScheme, depth + 1) : token.content;
      return (
        <em key={key} className="italic text-slate-800 font-medium">
          {inner}
        </em>
      );
    }

    // Milestone Numbers & Years
    if (tagType === "milestone") {
      const milestoneStyles: Record<string, string> = {
        blue: "bg-blue-100/80 text-blue-900 border-blue-200/80",
        indigo: "bg-indigo-100/80 text-indigo-900 border-indigo-200/80",
        emerald: "bg-emerald-100/80 text-emerald-900 border-emerald-200/80",
        slate: "bg-slate-200 text-slate-900 border-slate-300",
      };
      const style = milestoneStyles[baseColorScheme] || milestoneStyles.blue;
      return (
        <span
          key={key}
          className={`inline-flex items-center font-mono text-[11px] font-bold px-1.5 py-0.2 rounded border shadow-2xs mx-0.5 align-baseline ${style}`}
        >
          {token.content}
        </span>
      );
    }

    // Default plain text
    return <React.Fragment key={key}>{token.content}</React.Fragment>;
  });
}

// ============================================================================
// CLEAN DOCUMENT BLOCK PARSER (NO RAW ###, NO RAW *, NO RAW >)
// ============================================================================

interface DocBlock {
  type: "heading" | "quote" | "bullets" | "paragraph";
  text?: string;
  items?: string[];
}

function parseHeritageBlocks(rawText: string): DocBlock[] {
  if (!rawText) return [];

  // Normalize Windows line breaks and split inline titles/quotes onto separate lines
  const normalized = rawText
    .replace(/(?:\r\n|\r)/g, "\n")
    .replace(/(\S)[ \t]*\[title\]/gi, "$1\n[title]")
    .replace(/\[\/title\][ \t]*(\S)/gi, "[/title]\n$1")
    .replace(/(\S)[ \t]*\[quote\]/gi, "$1\n[quote]")
    .replace(/\[\/quote\][ \t]*(\S)/gi, "[/quote]\n$1")
    .replace(/(\S)[ \t]*(#{1,6}\s+)/g, "$1\n$2");

  const lines = normalized.split("\n");
  const blocks: DocBlock[] = [];
  let currentParagraphLines: string[] = [];
  let currentBulletItems: string[] = [];

  function flushParagraph() {
    if (currentParagraphLines.length > 0) {
      const text = currentParagraphLines.join(" ").trim();
      if (text) {
        blocks.push({ type: "paragraph", text });
      }
      currentParagraphLines = [];
    }
  }

  function flushBullets() {
    if (currentBulletItems.length > 0) {
      blocks.push({ type: "bullets", items: [...currentBulletItems] });
      currentBulletItems = [];
    }
  }

  for (const line of lines) {
    const trimmed = line.trim();

    if (!trimmed) {
      flushBullets();
      flushParagraph();
      continue;
    }

    // 1. Heading: starts with ### or ## or # or [title]
    if (/^(?:#{1,6}\s+|\[title\])/i.test(trimmed)) {
      flushBullets();
      flushParagraph();
      const headingText = trimmed
        .replace(/^#{1,6}\s+/g, "")
        .replace(/^\[title\]/i, "")
        .replace(/\[\/title\]$/i, "")
        .replace(/[\*#]+/g, "")
        .trim();
      if (headingText) {
        blocks.push({ type: "heading", text: headingText });
      }
      continue;
    }

    // 2. Blockquote: starts with > or [quote]
    if (/^(?:>\s+|\[quote\])/i.test(trimmed)) {
      flushBullets();
      flushParagraph();
      const quoteText = trimmed
        .replace(/^>\s+/g, "")
        .replace(/^\[quote\]/i, "")
        .replace(/\[\/quote\]$/i, "")
        .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
        .trim();
      if (quoteText) {
        blocks.push({ type: "quote", text: quoteText });
      }
      continue;
    }

    // 3. Bullet items: starts with • or - or *
    if (/^[\*\-•]\s+/i.test(trimmed)) {
      flushParagraph();
      const bulletText = trimmed.replace(/^[\*\-•]\s+/i, "").trim();
      if (bulletText) {
        currentBulletItems.push(bulletText);
      }
      continue;
    }

    // Normal line
    flushBullets();
    currentParagraphLines.push(trimmed);
  }

  flushBullets();
  flushParagraph();

  return blocks;
}

export function formatRichText(
  text: string,
  colorScheme: "blue" | "indigo" | "emerald" | "slate" = "blue"
): React.ReactNode {
  if (!text) return null;

  const blocks = parseHeritageBlocks(text);

  return (
    <div className="space-y-3.5">
      {blocks.map((block, idx) => {
        if (block.type === "heading" && block.text) {
          return (
            <div key={idx} className="pt-2 pb-1 border-b border-slate-200/80 mb-2">
              <h4 className="text-sm sm:text-base font-black text-slate-950 flex items-center gap-2">
                <BadgeCheck className="h-4.5 w-4.5 text-blue-600 shrink-0" />
                <span>{renderInline(parseInlineTokens(block.text), colorScheme)}</span>
              </h4>
            </div>
          );
        }

        if (block.type === "quote" && block.text) {
          return (
            <blockquote
              key={idx}
              className="border-l-4 border-blue-500 bg-blue-50/70 pl-4 pr-3.5 py-2.5 rounded-r-2xl italic font-serif text-slate-900 my-2.5 text-xs sm:text-sm shadow-2xs"
            >
              &ldquo;{renderInline(parseInlineTokens(block.text), colorScheme)}&rdquo;
            </blockquote>
          );
        }

        if (block.type === "bullets" && block.items) {
          return (
            <ul key={idx} className="space-y-1.5 my-2">
              {block.items.map((item, iIdx) => (
                <li key={iIdx} className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-800 leading-relaxed">
                  <span className="h-2 w-2 rounded-full bg-blue-600 mt-1.5 shrink-0 shadow-2xs" />
                  <span className="flex-1">{renderInline(parseInlineTokens(item), colorScheme)}</span>
                </li>
              ))}
            </ul>
          );
        }

        // Paragraph
        if (block.text) {
          return (
            <p key={idx} className="leading-relaxed text-slate-700">
              {renderInline(parseInlineTokens(block.text), colorScheme)}
            </p>
          );
        }

        return null;
      })}
    </div>
  );
}

// ============================================================================
// EXECUTIVE HERITAGE PRESENTATION CARD
// ============================================================================

export function OrganizationHeritageCard({
  organization,
  onEditClick,
  branchCount = 0,
}: {
  organization: OrganizationHeritage | null;
  onEditClick?: () => void;
  branchCount?: number;
}) {
  if (!organization) return null;

  const font = organization.descriptionFont || "sans";
  const color = organization.descriptionColor || "blue";
  const currentYear = new Date().getFullYear();
  const founded = organization.foundedYear || 2012;
  const years = Math.max(1, currentYear - founded);

  const fontClassMap: Record<string, string> = {
    sans: "font-sans",
    serif: "font-serif",
    mono: "font-mono",
  };

  const colorStyles: Record<
    string,
    {
      cardBg: string;
      badgeBg: string;
      badgeText: string;
      border: string;
      iconBg: string;
      iconColor: string;
      textColor: string;
      mottoColor: string;
      accentPill: string;
    }
  > = {
    blue: {
      cardBg: "from-blue-50/70 via-white to-indigo-50/40",
      badgeBg: "bg-blue-100/80 text-blue-800 border-blue-200/80",
      badgeText: "text-blue-900",
      border: "border-blue-200/90",
      iconBg: "bg-blue-600 text-white",
      iconColor: "text-blue-600",
      textColor: "text-slate-700",
      mottoColor: "text-blue-900",
      accentPill: "bg-blue-50 text-blue-700 border-blue-200",
    },
    indigo: {
      cardBg: "from-indigo-50/70 via-white to-purple-50/40",
      badgeBg: "bg-indigo-100/80 text-indigo-800 border-indigo-200/80",
      badgeText: "text-indigo-900",
      border: "border-indigo-200/90",
      iconBg: "bg-indigo-600 text-white",
      iconColor: "text-indigo-600",
      textColor: "text-slate-700",
      mottoColor: "text-indigo-900",
      accentPill: "bg-indigo-50 text-indigo-700 border-indigo-200",
    },
    emerald: {
      cardBg: "from-emerald-50/70 via-white to-teal-50/40",
      badgeBg: "bg-emerald-100/80 text-emerald-800 border-emerald-200/80",
      badgeText: "text-emerald-900",
      border: "border-emerald-200/90",
      iconBg: "bg-emerald-600 text-white",
      iconColor: "text-emerald-600",
      textColor: "text-slate-700",
      mottoColor: "text-emerald-900",
      accentPill: "bg-emerald-50 text-emerald-700 border-emerald-200",
    },
    slate: {
      cardBg: "from-slate-100/80 via-white to-slate-50",
      badgeBg: "bg-slate-200 text-slate-800 border-slate-300",
      badgeText: "text-slate-900",
      border: "border-slate-300/80",
      iconBg: "bg-slate-900 text-white",
      iconColor: "text-slate-800",
      textColor: "text-slate-700",
      mottoColor: "text-slate-950",
      accentPill: "bg-slate-100 text-slate-800 border-slate-200",
    },
  };

  const theme = colorStyles[color] || colorStyles.blue;
  const fontClass = fontClassMap[font] || "font-sans";

  return (
    <article
      className={`relative overflow-hidden rounded-3xl border ${theme.border} bg-gradient-to-br ${theme.cardBg} p-5 sm:p-6 shadow-xs transition-all`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl font-bold shadow-xs ${theme.iconBg}`}>
            <Building2 className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${theme.badgeBg}`}>
                <Sparkles className="h-3 w-3" />
                Universal Institutional Identity
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/90 border border-slate-200 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">
                <GraduationCap className="h-3 w-3 text-blue-600" />
                {branchCount || organization._count?.schools || 1} Branches Managed
              </span>
            </div>

            <h3 className="mt-1 text-xl sm:text-2xl font-black tracking-tight text-slate-950">
              {organization.name || "Ilays Academy"}
            </h3>

            {organization.motto && (
              <p className={`mt-0.5 text-xs sm:text-sm font-semibold italic ${theme.mottoColor}`}>
                &ldquo;{organization.motto}&rdquo;
              </p>
            )}
          </div>
        </div>

        {onEditClick && (
          <button
            type="button"
            onClick={onEditClick}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-bold text-slate-800 shadow-2xs transition-all hover:border-slate-300 cursor-pointer shrink-0 self-start"
          >
            <Palette className="h-3.5 w-3.5 text-blue-600" />
            <span>Customize Identity & Presentation</span>
          </button>
        )}
      </div>

      {/* Meta indicators */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200/60 pt-3 text-xs">
        <span className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${theme.accentPill}`}>
          <Calendar className="h-3 w-3" />
          Established {founded} · {years} Years of Academic Excellence
        </span>

        <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/80 border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 capitalize">
          <Type className="h-3 w-3 text-slate-500" />
          Font: {font === "sans" ? "Modern Sans" : font === "serif" ? "Academic Serif" : "Structured Mono"}
        </span>

        <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/80 border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 capitalize">
          <Palette className="h-3 w-3 text-slate-500" />
          Theme: {color}
        </span>
      </div>

      {/* Rich Narrative Description */}
      {organization.description && (
        <div
          className={`mt-4 rounded-2xl border border-white/80 bg-white/80 p-4 sm:p-5 text-xs sm:text-sm ${theme.textColor} ${fontClass} backdrop-blur-xs shadow-2xs`}
        >
          {formatRichText(organization.description, color)}
        </div>
      )}
    </article>
  );
}

// ============================================================================
// RICH TEXT CUSTOMIZATION MODAL (ZERO CRYPTIC MARKDOWN, CLEAN VISUAL TAGS)
// ============================================================================

export function OrganizationHeritageEditorModal({
  isOpen,
  onClose,
  initialData,
  onSaved,
}: {
  isOpen: boolean;
  onClose: () => void;
  initialData: OrganizationHeritage | null;
  onSaved: (updated: OrganizationHeritage) => void;
}) {
  const [motto, setMotto] = useState(initialData?.motto || "");
  const [foundedYear, setFoundedYear] = useState<number>(initialData?.foundedYear || 2012);
  const [font, setFont] = useState<"sans" | "serif" | "mono">(initialData?.descriptionFont || "sans");
  const [color, setColor] = useState<"blue" | "indigo" | "emerald" | "slate">(initialData?.descriptionColor || "blue");
  const [description, setDescription] = useState(initialData?.description || "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (initialData) {
      setMotto(initialData.motto || "");
      setFoundedYear(initialData.foundedYear || 2012);
      setFont(initialData.descriptionFont || "sans");
      setColor(initialData.descriptionColor || "blue");
      // Clean any raw ### or ** from existing description to ensure pristine visual presentation
      setDescription(
        (initialData.description || "")
          .replace(/^###\s+/gm, "[title]")
          .replace(/^(###[^\n]+)$/gm, "$1[/title]")
          .replace(/\*\*([^*]+)\*\*/g, "[bold]$1[/bold]")
      );
    }
  }, [initialData]);

  if (!isOpen) return null;

  // Tag wrapper helper (ensures clean formatting, no text gluing, clean section breaks)
  function wrapTag(openTag: string, closeTag: string, defaultPlaceholder = "word") {
    const el = textareaRef.current;
    if (!el) return;

    const start = el.selectionStart;
    const end = el.selectionEnd;
    const currentText = el.value;
    const hasSelection = end > start;
    const selectedText = hasSelection ? currentText.slice(start, end) : defaultPlaceholder;

    const isBlock = openTag.includes("[title]") || openTag.includes("[quote]") || openTag.includes("•");
    let prefix = openTag;
    let suffix = closeTag;

    if (isBlock) {
      if (start > 0 && currentText[start - 1] !== "\n") {
        prefix = "\n\n" + prefix;
      }
      if (end < currentText.length && currentText[end] !== "\n") {
        suffix = suffix + "\n";
      }
    } else {
      // Inline tag: if inserting default placeholder and next char is non-whitespace, add trailing space
      const nextChar = currentText[end];
      if (!hasSelection && nextChar && !/\s/.test(nextChar)) {
        suffix = suffix + " ";
      }
    }

    const replacement = `${prefix}${selectedText}${suffix}`;
    const newText = currentText.slice(0, start) + replacement + currentText.slice(end);
    setDescription(newText);

    setTimeout(() => {
      el.focus();
      const newStart = start + prefix.length;
      const newEnd = newStart + selectedText.length;
      el.setSelectionRange(newStart, newEnd);
    }, 40);
  }

  // Pre-load a pristine executive template with ZERO ### and ZERO asterisks
  function loadExecutiveTemplate() {
    const template = `[title]Ilays Academy Heritage & Vision[/title]
[quote]Knowledge, Integrity, and Excellence — Preparing Tomorrow's Leaders[/quote]

[bold]Ilays Academy[/bold] was founded in 2012 with an enduring commitment to academic distinction, ethical integrity, and community empowerment. Over the past [badge=blue]14+ years[/badge], our institution has evolved into a premier educational network encompassing [emerald]modern science laboratories[/emerald], [indigo]certified educational faculty[/indigo], and [amber]comprehensive ethics programs[/amber].

[title]Our Core Academic Standards[/title]
• [blue]Unified Curriculum[/blue] overseen by central academic leadership across all regional campuses
• [emerald]Holistic Student Development[/emerald] nurturing ethical leadership, intellectual curiosity, and moral discipline
• [purple]Advanced Technology & Laboratories[/purple] powering student assessment and modern campus operations

Rooted in prestigious [serif]traditional academic values[/serif] and powered by certified institutional leadership.`;

    setDescription(template);
    setMotto("Knowledge, Integrity, and Excellence");
    setFoundedYear(2012);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);

    try {
      const updated = await api<OrganizationHeritage>("/api/v1/superadmin/organization", {
        method: "PATCH",
        body: JSON.stringify({
          motto: motto.trim() || null,
          foundedYear: Number(foundedYear) || 2012,
          descriptionFont: font,
          descriptionColor: color,
          description: description.trim() || null,
        }),
      });

      setMessage("Institutional presentation saved and applied organization-wide.");
      onSaved(updated);
      setTimeout(() => {
        onClose();
      }, 700);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update presentation.");
    } finally {
      setLoading(false);
    }
  }

  const currentYear = new Date().getFullYear();
  const calculatedYears = Math.max(1, currentYear - (Number(foundedYear) || 2012));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2 sm:p-4 backdrop-blur-xs overflow-hidden">
      <div className="relative w-full max-w-6xl h-[94vh] flex flex-col rounded-3xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="shrink-0 flex items-center justify-between border-b border-slate-100 px-5 py-3.5 bg-slate-50/90">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-blue-600 text-white shadow-xs">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-slate-950">
                Customize Ilays Academy Heritage & Presentation
              </h3>
              <p className="text-xs text-slate-500">
                Professional institutional presentation editor — custom word colors, fonts, and clean visual sections.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadExecutiveTemplate}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 text-xs font-bold text-blue-700 transition cursor-pointer"
              title="Load pristine pre-formatted institutional template"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Load Template</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 transition cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Modal Body - 2 Columns (Left: Editor Controls; Right: Live Real-Time Multi-Branch Preview) */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* LEFT COLUMN: CONTROLS & RICH EDITOR */}
          <div className="lg:col-span-7 flex flex-col h-full border-r border-slate-200 overflow-y-auto p-4 sm:p-5 space-y-4">
            {error && (
              <div className="flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700 font-medium">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {message && (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 font-medium">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>{message}</span>
              </div>
            )}

            {/* Title / Motto */}
            <label className="block text-xs">
              <span className="font-bold text-slate-800">Institutional Motto / Vision Statement</span>
              <input
                type="text"
                value={motto}
                onChange={(e) => setMotto(e.target.value)}
                placeholder="e.g. Knowledge, Integrity, and Excellence"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition"
              />
            </label>

            {/* Founding Year & Calculated Tenure */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="block">
                <span className="font-bold text-slate-800">Founding Year</span>
                <input
                  type="number"
                  min={1900}
                  max={2100}
                  value={foundedYear}
                  onChange={(e) => setFoundedYear(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm font-mono text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition"
                />
              </label>
              <div>
                <span className="font-bold text-slate-500 block">Calculated Tenure</span>
                <div className="mt-1 flex items-center h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700">
                  <span>{calculatedYears} Years of Academic Excellence</span>
                </div>
              </div>
            </div>

            {/* Global Typography & Accent Theme */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="font-bold text-slate-800 block mb-1">Base Typography</span>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFont("sans")}
                    className={`py-1.5 px-2 rounded-lg border text-center transition cursor-pointer ${
                      font === "sans"
                        ? "border-blue-600 bg-blue-50 text-blue-900 font-bold shadow-2xs"
                        : "border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span className="font-sans text-xs">Sans</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFont("serif")}
                    className={`py-1.5 px-2 rounded-lg border text-center transition cursor-pointer ${
                      font === "serif"
                        ? "border-blue-600 bg-blue-50 text-blue-900 font-bold shadow-2xs"
                        : "border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span className="font-serif italic text-xs">Serif</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFont("mono")}
                    className={`py-1.5 px-2 rounded-lg border text-center transition cursor-pointer ${
                      font === "mono"
                        ? "border-blue-600 bg-blue-50 text-blue-900 font-bold shadow-2xs"
                        : "border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span className="font-mono text-xs">Mono</span>
                  </button>
                </div>
              </div>

              <div>
                <span className="font-bold text-slate-800 block mb-1">Base Theme Color</span>
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setColor("blue")}
                    className={`py-1.5 rounded-lg border flex items-center justify-center transition cursor-pointer ${
                      color === "blue" ? "border-blue-600 bg-blue-50 ring-1 ring-blue-600" : "border-slate-200 hover:bg-slate-50"
                    }`}
                    title="Royal Blue"
                  >
                    <span className="h-3.5 w-3.5 rounded-full bg-blue-600" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setColor("indigo")}
                    className={`py-1.5 rounded-lg border flex items-center justify-center transition cursor-pointer ${
                      color === "indigo" ? "border-indigo-600 bg-indigo-50 ring-1 ring-indigo-600" : "border-slate-200 hover:bg-slate-50"
                    }`}
                    title="Imperial Indigo"
                  >
                    <span className="h-3.5 w-3.5 rounded-full bg-indigo-600" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setColor("emerald")}
                    className={`py-1.5 rounded-lg border flex items-center justify-center transition cursor-pointer ${
                      color === "emerald" ? "border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600" : "border-slate-200 hover:bg-slate-50"
                    }`}
                    title="Heritage Emerald"
                  >
                    <span className="h-3.5 w-3.5 rounded-full bg-emerald-600" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setColor("slate")}
                    className={`py-1.5 rounded-lg border flex items-center justify-center transition cursor-pointer ${
                      color === "slate" ? "border-slate-800 bg-slate-100 ring-1 ring-slate-800" : "border-slate-200 hover:bg-slate-50"
                    }`}
                    title="Midnight Slate"
                  >
                    <span className="h-3.5 w-3.5 rounded-full bg-slate-900" />
                  </button>
                </div>
              </div>
            </div>

            {/* RICH FORMATTING TOOLBAR (ZERO CRYPTIC MARKDOWN) */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1">
                  <Palette className="h-3.5 w-3.5 text-blue-600" />
                  Formatting Tools
                </span>
                <span className="text-[10px] text-slate-500">
                  Select text then click any tool
                </span>
              </div>

              {/* Toolbar Row 1: Word Colors */}
              <div className="flex flex-wrap items-center gap-1 text-xs">
                <span className="text-[10px] font-bold text-slate-500 mr-1 uppercase">Word Color:</span>
                <button
                  type="button"
                  onClick={() => wrapTag("[blue]", "[/blue]")}
                  className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 hover:bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-700 transition cursor-pointer"
                  title="Colorize selected word in Blue"
                >
                  <span className="h-2 w-2 rounded-full bg-blue-600" />
                  <span>Blue</span>
                </button>
                <button
                  type="button"
                  onClick={() => wrapTag("[indigo]", "[/indigo]")}
                  className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-700 transition cursor-pointer"
                  title="Colorize selected word in Indigo"
                >
                  <span className="h-2 w-2 rounded-full bg-indigo-600" />
                  <span>Indigo</span>
                </button>
                <button
                  type="button"
                  onClick={() => wrapTag("[emerald]", "[/emerald]")}
                  className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700 transition cursor-pointer"
                  title="Colorize selected word in Emerald"
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-600" />
                  <span>Emerald</span>
                </button>
                <button
                  type="button"
                  onClick={() => wrapTag("[amber]", "[/amber]")}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 hover:bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 transition cursor-pointer"
                  title="Colorize selected word in Gold"
                >
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  <span>Gold</span>
                </button>
                <button
                  type="button"
                  onClick={() => wrapTag("[rose]", "[/rose]")}
                  className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 hover:bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700 transition cursor-pointer"
                  title="Colorize selected word in Rose"
                >
                  <span className="h-2 w-2 rounded-full bg-rose-600" />
                  <span>Rose</span>
                </button>
                <button
                  type="button"
                  onClick={() => wrapTag("[purple]", "[/purple]")}
                  className="inline-flex items-center gap-1 rounded-md border border-purple-200 bg-purple-50 hover:bg-purple-100 px-2 py-0.5 text-[11px] font-bold text-purple-700 transition cursor-pointer"
                  title="Colorize selected word in Purple"
                >
                  <span className="h-2 w-2 rounded-full bg-purple-600" />
                  <span>Purple</span>
                </button>
              </div>

              {/* Toolbar Row 2: In-line Fonts & Embellishments (NO ###, NO *) */}
              <div className="flex flex-wrap items-center gap-1 text-xs border-t border-slate-200/60 pt-2">
                <span className="text-[10px] font-bold text-slate-500 mr-1 uppercase">Word Font:</span>
                <button
                  type="button"
                  onClick={() => wrapTag("[serif]", "[/serif]")}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 px-2 py-0.5 text-[11px] font-serif italic font-bold text-slate-800 transition cursor-pointer"
                  title="Editorial Serif font"
                >
                  <span>Aa Serif</span>
                </button>
                <button
                  type="button"
                  onClick={() => wrapTag("[mono]", "[/mono]")}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 px-2 py-0.5 text-[11px] font-mono font-bold text-slate-800 transition cursor-pointer"
                  title="Monospace font"
                >
                  <span>Aa Mono</span>
                </button>

                <span className="text-slate-300 mx-1">|</span>

                <button
                  type="button"
                  onClick={() => wrapTag("[bold]", "[/bold]")}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 px-2 py-0.5 text-[11px] font-black text-slate-900 transition cursor-pointer"
                  title="Bold Word"
                >
                  <Bold className="h-3 w-3" />
                  <span>Bold</span>
                </button>

                <button
                  type="button"
                  onClick={() => wrapTag("[italic]", "[/italic]")}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 px-2 py-0.5 text-[11px] italic font-semibold text-slate-800 transition cursor-pointer"
                  title="Italic Word"
                >
                  <Italic className="h-3 w-3" />
                  <span>Italic</span>
                </button>

                <button
                  type="button"
                  onClick={() => wrapTag("[badge=blue]", "[/badge]")}
                  className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-100/70 hover:bg-blue-200/80 px-2 py-0.5 text-[11px] font-bold text-blue-900 transition cursor-pointer"
                  title="Badge Chip"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>Badge</span>
                </button>

                <button
                  type="button"
                  onClick={() => wrapTag("[highlight]", "[/highlight]")}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-100 hover:bg-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-900 transition cursor-pointer"
                  title="Golden Highlight"
                >
                  <Highlighter className="h-3 w-3" />
                  <span>Highlight</span>
                </button>

                <button
                  type="button"
                  onClick={() => wrapTag("[title]", "[/title]", "Section Title")}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-800 transition cursor-pointer"
                  title="Section Header"
                >
                  <Heading className="h-3 w-3 text-blue-600" />
                  <span>Section</span>
                </button>

                <button
                  type="button"
                  onClick={() => wrapTag("[quote]", "[/quote]", "Institutional quote")}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 px-2 py-0.5 text-[11px] font-serif italic text-slate-800 transition cursor-pointer"
                  title="Institutional Quote"
                >
                  <Quote className="h-3 w-3 text-blue-600" />
                  <span>Quote</span>
                </button>

                <button
                  type="button"
                  onClick={() => wrapTag("\n• ", "", "Bullet item")}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-800 transition cursor-pointer"
                  title="Bullet List item"
                >
                  <List className="h-3 w-3 text-blue-600" />
                  <span>Bullet</span>
                </button>
              </div>
            </div>

            {/* Textarea Narrative Editor */}
            <div className="flex-1 flex flex-col min-h-[220px]">
              <textarea
                ref={textareaRef}
                rows={9}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Write the founding vision, core values, institutional excellence, and academic philosophy..."
                className="w-full flex-1 rounded-2xl border border-slate-200 p-3.5 text-xs sm:text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 font-sans leading-relaxed transition resize-none"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Notice: All tags are cleanly formatted in the Live Preview on the right and on Branch Settings. No raw symbols like <code className="text-slate-600 font-mono">###</code> or <code className="text-slate-600 font-mono">**</code> will ever appear in the final view.
              </p>
            </div>
          </div>

          {/* RIGHT COLUMN: LIVE REAL-TIME MULTI-BRANCH PREVIEW */}
          <div className="lg:col-span-5 flex flex-col h-full bg-slate-50/70 p-4 sm:p-5 overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-blue-600" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Live Multi-Branch Preview
                </span>
              </div>
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100/80 px-2.5 py-0.5 rounded-full border border-emerald-200">
                Pristine Display
              </span>
            </div>

            <div className="mt-4 flex-1 space-y-4">
              <OrganizationHeritageCard
                organization={{
                  id: "preview",
                  name: "Ilays Academy",
                  motto: motto || "Knowledge, Integrity, and Excellence",
                  description: description || "No institutional description written yet.",
                  foundedYear,
                  descriptionFont: font,
                  descriptionColor: color,
                }}
                branchCount={initialData?._count?.schools || 4}
              />

              <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-3.5 text-xs text-blue-900 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <BadgeCheck className="h-4 w-4 text-blue-600 shrink-0" />
                  <span>How This Appears to School Admins:</span>
                </p>
                <p className="text-[11px] text-blue-800 leading-relaxed">
                  School Admins and visitors will only see clean, professional, styled text with your custom word colors, serif quotes, and section badges. No raw markdown characters are ever shown.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="shrink-0 flex items-center justify-between border-t border-slate-100 px-5 py-3.5 bg-white">
          <div className="text-xs text-slate-500 font-medium hidden sm:block">
            Universal Institutional Heritage · Ilays Academy
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              onClick={handleSave}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 active:bg-blue-700 px-5 py-2 text-xs sm:text-sm font-bold text-white shadow-xs transition cursor-pointer disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Applying Changes...</span>
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" />
                  <span>Save & Apply Across All Branches</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
