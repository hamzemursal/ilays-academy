function parseHeritageDocument(rawText: string) {
  if (!rawText) return [];

  const lines = rawText.split('\n');
  const blocks: any[] = [];
  let currentParagraphLines: string[] = [];
  let currentBulletItems: string[] = [];

  function flushParagraph() {
    if (currentParagraphLines.length > 0) {
      const text = currentParagraphLines.join(' ').trim();
      if (text) {
        blocks.push({ type: 'paragraph', text });
      }
      currentParagraphLines = [];
    }
  }

  function flushBullets() {
    if (currentBulletItems.length > 0) {
      blocks.push({ type: 'bullets', items: [...currentBulletItems] });
      currentBulletItems = [];
    }
  }

  for (let line of lines) {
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
        .replace(/^#{1,6}\s+/g, '')
        .replace(/^\[title\]/i, '')
        .replace(/\[\/title\]$/i, '')
        .trim();
      blocks.push({ type: 'heading', text: headingText });
      continue;
    }

    // 2. Blockquote: starts with > or [quote]
    if (/^(?:>\s+|\[quote\])/i.test(trimmed)) {
      flushBullets();
      flushParagraph();
      const quoteText = trimmed
        .replace(/^>\s+/g, '')
        .replace(/^\[quote\]/i, '')
        .replace(/\[\/quote\]$/i, '')
        .trim();
      blocks.push({ type: 'quote', text: quoteText });
      continue;
    }

    // 3. Bullet items: starts with • or - or *
    if (/^[\*\-•]\s+/i.test(trimmed)) {
      flushParagraph();
      const bulletText = trimmed.replace(/^[\*\-•]\s+/i, '').trim();
      currentBulletItems.push(bulletText);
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

const input = `[title]Ilays Academy Heritage & Vision[/title]
[quote]Knowledge, Integrity, and Excellence — Preparing Tomorrow's Leaders[/quote]

[bold]Ilays Academy[/bold] was founded in 2012 with an enduring commitment to academic distinction, ethical integrity, and community empowerment. Over the past [badge=blue]14+ years[/badge], our institution has evolved into a premier educational network encompassing [emerald]modern science laboratories[/emerald], [indigo]certified educational faculty[/indigo], and [amber]comprehensive ethics programs[/amber].

[title]Our Core Academic Standards[/title]
• [blue]Unified Curriculum[/blue] overseen by central academic leadership across all regional campuses
• [emerald]Holistic Student Development[/emerald] nurturing ethical leadership, intellectual curiosity, and moral discipline
• [purple]Advanced Technology & Laboratories[/purple] powering student assessment and modern campus operations

Rooted in prestigious [serif]traditional academic values[/serif] and powered by certified institutional leadership.`;

console.log(JSON.stringify(parseHeritageDocument(input), null, 2));

