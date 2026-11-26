function parseInlineContent(text: string, baseColor = "blue") {
  // First normalize [bold] and [italic] to avoid needing asterisks
  let clean = text
    .replace(/\[bold\]([\s\S]*?)\[\/bold\]/gi, '**$1**')
    .replace(/\[italic\]([\s\S]*?)\[\/italic\]/gi, '*$1*');

  const regex =
    /\[color=(blue|indigo|emerald|green|amber|gold|rose|red|purple|cyan)\]([\s\S]*?)\[\/color\]|\[font=(serif|mono|sans)\]([\s\S]*?)\[\/font\]|\[badge=(blue|indigo|emerald|amber|gold|rose|purple|slate)\]([\s\S]*?)\[\/badge\]|\[(blue|indigo|emerald|green|amber|gold|rose|red|purple|cyan|serif|mono|sans|highlight|pill|badge|quote|title)\]([\s\S]*?)\[\/\7\]|\{(blue|indigo|emerald|green|amber|gold|rose|red|purple|cyan|serif|mono|sans|highlight|pill|badge|quote|title)\}([\s\S]*?)\{\/\9\}|\*\*(.*?)\*\*|\*(.*?)\*|\b(19\d\d|20\d\d|\d+(?:,\d+)*(?:\+)?(?:\s*(?:years?|students?|campuses?|branches?|graduates?))?)\b/gi;

  let lastIndex = 0;
  const tokens: any[] = [];
  let match: RegExpExecArray | null;

  while ((match = regex.exec(clean)) !== null) {
    if (match.index > lastIndex) {
      let rawPiece = clean.slice(lastIndex, match.index);
      // Clean any stray asterisks or hashes from raw text
      rawPiece = rawPiece.replace(/[\*#]+/g, '');
      if (rawPiece) tokens.push({ type: "text", content: rawPiece });
    }

    if (match[1]) {
      tokens.push({ type: "color", color: match[1].toLowerCase(), content: match[2].replace(/[\*#]+/g, '') });
    } else if (match[3]) {
      tokens.push({ type: "font", color: match[3].toLowerCase(), content: match[4].replace(/[\*#]+/g, '') });
    } else if (match[5]) {
      tokens.push({ type: "badge", color: match[5].toLowerCase(), content: match[6].replace(/[\*#]+/g, '') });
    } else if (match[7]) {
      tokens.push({ type: match[7].toLowerCase(), content: match[8].replace(/[\*#]+/g, '') });
    } else if (match[9]) {
      tokens.push({ type: match[9].toLowerCase(), content: match[10].replace(/[\*#]+/g, '') });
    } else if (match[11] !== undefined) {
      tokens.push({ type: "bold", content: match[11].replace(/[\*#]+/g, '') });
    } else if (match[12] !== undefined) {
      tokens.push({ type: "italic", content: match[12].replace(/[\*#]+/g, '') });
    } else if (match[13] !== undefined) {
      tokens.push({ type: "milestone", content: match[13] });
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < clean.length) {
    let rawPiece = clean.slice(lastIndex).replace(/[\*#]+/g, '');
    if (rawPiece) tokens.push({ type: "text", content: rawPiece });
  }

  return tokens;
}

const testText = `### Ilays Academy Heritage & Vision
[quote]Knowledge, Integrity, and Excellence[/quote]

**Ilays Academy** was founded in 2012 in [emerald]Hargeisa[/emerald] with over [badge=blue]5,000+ graduates[/badge].
* Modern science laboratories and equipment
* Certified faculty and unified curriculum

Stray ** characters or * should not appear.`;

console.log(JSON.stringify(parseInlineContent(testText), null, 2));

