import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { FileBlob, PresentationFile } = await import(pathToFileURL('C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1210-742-0_26.1210.742.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules/@oai/artifact-tool/dist/artifact_tool.mjs').href);

const src = 'C:/Users/hp/Downloads/zero-trust-seminar-template-format.pptx';
const out = 'C:/Users/hp/Downloads/studentconnect/.codex-template-inspect';
await fs.mkdir(out, { recursive: true });
const p = await PresentationFile.importPptx(await FileBlob.load(src));
const inspected = await p.inspect({ select: '$.slides[*]', include: ['id','index','layout','title','elements.id','elements.kind','elements.name','elements.text','elements.position','elements.style','notes.text'] });
console.log('slide 9 collection summary', JSON.stringify({shapes:p.slides.items[8].shapes.items.filter(s=>s.position?.top>380).map(s=>({name:s.name,text:String(s.text??''),position:s.position})),tables:p.slides.items[8].tables.items.map(t=>({name:t.name,id:t.id,rows:t.rowCount,cols:t.columnCount})),charts:p.slides.items[8].charts.items.map(c=>({name:c.name,id:c.id,position:c.position}))},null,2));
console.log(JSON.stringify(inspected.records.map(x => ({index:x.index,id:x.id,title:x.title,layout:x.layout,notes:x.notes?.text,elements:(x.elements??[]).filter(e=>e.text).map(e=>({id:e.id,name:e.name,text:e.text,position:e.position,style:e.style}))})), null, 2));
const montage = await p.export({ format: 'png', montage: true, scale: 1 });
await fs.writeFile(`${out}/montage.png`, new Uint8Array(await montage.arrayBuffer()));
for (const [i,s] of p.slides.items.entries()) {
  const png = await p.export({ slide: s, format: 'png', scale: 1 });
  await fs.writeFile(`${out}/slide-${i+1}.png`, new Uint8Array(await png.arrayBuffer()));
}
