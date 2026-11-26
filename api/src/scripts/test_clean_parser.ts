function cleanAndFormat(rawText: string) {
  if (!rawText) return [];

  // Split into lines first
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
      const headingText = trimmed.replace(/^#{1,6}\s+/g, '').replace(/^\[title\]/i, '').replace(/\[\/title\]$/i, '').trim();
      blocks.push({ type: 'heading', text: headingText });
      continue;
    }

    // 2. Blockquote: starts with > or [quote]
    if (/^(?:>\s+|\[quote\])/i.test(trimmed)) {
      flushBullets();
      flushParagraph();
      const quoteText = trimmed.replace(/^>\s+/g, '').replace(/^\[quote\]/i, '').replace(/\[\/quote\]$/i, '').trim();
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

const sample = `### Ilays Academy Heritage & Vision
[quote]Knowledge, Integrity, and Excellence[/quote]

**Ilays Academy** was founded in 2012 in [emerald]Hargeisa[/emerald].
* Item 1 with **bold** text
* Item 2 with [blue]blue text[/blue]

Another normal paragraph here.`;

console.log(JSON.stringify(cleanAndFormat(sample), null, 2));

