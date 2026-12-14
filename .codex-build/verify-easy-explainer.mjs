import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const runtime='C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1210-742-0_26.1210.742.0_x64__3k8sg7r9htsxt/dependencies';
const {FileBlob,PresentationFile}=await import(pathToFileURL(path.join(runtime,'node/node_modules/@oai/artifact-tool/dist/artifact_tool.mjs')).href);
const file='C:/Users/hp/Downloads/studentconnect/deliverables/Zero_Trust_Seminar_Easy_Explainer_v2.pptx';
const out='C:/Users/hp/Downloads/studentconnect/.codex-build/easy-final-render-v2';
await fs.mkdir(out,{recursive:true});
const p=await PresentationFile.importPptx(await FileBlob.load(file));
const res=await p.inspect({select:'$.slides[*]',include:['id','index','title','elements.id','elements.kind','elements.name','elements.text','notes.text']});
console.log(JSON.stringify({slideCount:p.slides.items.length,notesCount:res.records.filter(s=>s.notes?.text).length,slide9:res.records[8].elements.filter(e=>e.text).map(e=>e.text)}));
for(const [i,slide] of p.slides.items.entries()){
 const blob=await p.export({slide,format:'png',scale:1});
 await fs.writeFile(path.join(out,`slide-${String(i+1).padStart(2,'0')}.png`),new Uint8Array(await blob.arrayBuffer()));
}
const montage=await p.export({format:'png',montage:true,scale:1});
await fs.writeFile(path.join(out,'montage.png'),new Uint8Array(await montage.arrayBuffer()));
