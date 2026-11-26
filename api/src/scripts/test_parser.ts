function parseInline(text: string) {
  // Regex that captures all supported tags and auto-number highlights
  const tagRegex = /\[(blue|indigo|emerald|green|amber|gold|rose|red|purple|cyan|serif|mono|sans|highlight|pill|quote|title)\]([\s\S]*?)\[\/\1\]|\[badge=(blue|emerald|amber|purple|rose|slate)\]([\s\S]*?)\[\/badge\]|\{(blue|indigo|emerald|green|amber|gold|rose|red|purple|cyan|serif|mono|sans|highlight|pill|quote|title)\}([\s\S]*?)\{\/\5\}|\*\*(.*?)\*\*|\*(.*?)\*|\b(19\d\d|20\d\d|\d+(?:,\d+)*(?:\+)?(?:\s*(?:years?|students?|campuses?|branches?|graduates?))?)\b/gi;

  let lastIndex = 0;
  const tokens: any[] = [];
  let match;

  while ((match = tagRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', content: text.slice(lastIndex, match.index) });
    }

    if (match[1]) {
      // [tag]content[/tag]
      tokens.push({ type: match[1].toLowerCase(), content: match[2] });
    } else if (match[3]) {
      // [badge=color]content[/badge]
      tokens.push({ type: 'badge', color: match[3], content: match[4] });
    } else if (match[5]) {
      // {tag}content{/tag}
      tokens.push({ type: match[5].toLowerCase(), content: match[6] });
    } else if (match[7] !== undefined) {
      // **bold**
      tokens.push({ type: 'bold', content: match[7] });
    } else if (match[8] !== undefined) {
      // *italic*
      tokens.push({ type: 'italic', content: match[8] });
    } else if (match[9] !== undefined) {
      // auto milestone number/year
      tokens.push({ type: 'milestone', content: match[9] });
    }

    lastIndex = tagRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', content: text.slice(lastIndex) });
  }

  return tokens;
}

const testSample = `[title]Ilays Academy Heritage[/title]
**Ilays Academy** was founded in 2012 in [emerald]Hargeisa[/emerald] with over [badge=blue]5,000+ graduates[/badge].
[quote]Knowledge, Integrity, and Excellence[/quote]
Written in [serif]prestigious academic serif[/serif] and [mono]ADM-00001[/mono] code.`;

console.log(JSON.stringify(parseInline(testSample), null, 2));

