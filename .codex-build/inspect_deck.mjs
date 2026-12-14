import fs from 'node:fs/promises';
import { Presentation } from '@oai/artifact-tool';

const src = 'C:/Users/hp/Downloads/zero-trust-seminar-template-format.pptx';
const out = 'C:/Users/hp/Downloads/studentconnect/.codex-build/inspect';
await fs.mkdir(out, { recursive: true });
const presentation = await Presentation.load(src);
const snapshot = await presentation.inspect({
  select: '$.slides[*]',
  include: ['id', 'index', 'layout', 'elements.id', 'elements.kind', 'elements.name', 'elements.text', 'elements.position', 'elements.style', 'notes.text'],
});
await fs.writeFile(`${out}/snapshot.json`, JSON.stringify(snapshot.records, null, 2));
const montage = await presentation.export({ format: 'webp', montage: true, scale: 1 });
await fs.writeFile(`${out}/montage.webp`, new Uint8Array(await montage.arrayBuffer()));
for (const i of [0, 1, 8, 13]) {
  const blob = await presentation.export({ slide: i, format: 'png', scale: 1 });
  await fs.writeFile(`${out}/slide-${i + 1}.png`, new Uint8Array(await blob.arrayBuffer()));
}
console.log(JSON.stringify({slides: presentation.slides.items.length, inspect: snapshot.recordCount, out}));
