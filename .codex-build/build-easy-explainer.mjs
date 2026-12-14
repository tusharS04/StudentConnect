import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const runtime = 'C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1210-742-0_26.1210.742.0_x64__3k8sg7r9htsxt/dependencies';
process.env.RUNTIME_NODE_MODULES = path.join(runtime, 'node/node_modules');
const artifactTool = pathToFileURL(path.join(runtime, 'node/node_modules/@oai/artifact-tool/dist/artifact_tool.mjs')).href;
const { FileBlob, PresentationFile } = await import(artifactTool);
const source = 'C:/Users/hp/Downloads/zero-trust-seminar-template-format.pptx';
const sourceBytes = await fs.readFile(source);
const sourceSha256 = createHash('sha256').update(sourceBytes).digest('hex');
const workspace = 'C:/Users/hp/Downloads/studentconnect';
const buildDir = path.join(workspace, '.codex-build');
const outDir = path.join(workspace, 'deliverables');
const finalPath = path.join(outDir, 'Zero_Trust_Seminar_Easy_Explainer_v2.pptx');
await fs.mkdir(buildDir, { recursive: true });
await fs.mkdir(outDir, { recursive: true });

const presentation = await PresentationFile.importPptx(await FileBlob.load(source));
if (presentation.slides.items.length !== 14) throw new Error(`Expected 14 template slides; found ${presentation.slides.items.length}`);

function setText(slideIndex, name, text) {
  const slide = presentation.slides.items[slideIndex];
  const matches = slide.shapes.items.filter(shape => shape.name === name);
  if (matches.length !== 1) throw new Error(`Slide ${slideIndex + 1}: expected one ${name}; found ${matches.length}`);
  matches[0].text = text;
  return matches[0];
}

// Slide 2: accurate overview and qualified comparison.
setText(1, 'TextBox 47',
  'Why it matters: people, apps and data now work across offices, remote devices, SaaS and cloud.\n' +
  'Zero Trust: being on the office network does not automatically grant access. Each request is checked.\n' +
  'This seminar explains three controls: smaller network zones, ongoing identity checks and access rules.\n' +
  'Main idea: these controls can limit access after a breach, but they take planning and upkeep.');
setText(1, 'TextBox 49', 'Traditional perimeter — trust the network edge');
setText(1, 'TextBox 53', 'Once inside the network, users may reach many resources.');
setText(1, 'TextBox 55', 'Zero Trust — check each resource request');
setText(1, 'TextBox 59', 'Access is allowed only when the request meets the rules.');

// Slide 3: definitions, scope and threat framing.
setText(2, 'TextBox 47',
  'Perimeter controls: firewalls and VPNs manage traffic entering or leaving a network.\n' +
  'Zero Trust: being inside the network does not automatically grant access to an app or file.\n' +
  'Micro-segmentation: divide systems into small zones and allow only needed connections.\n' +
  'Why it matters: people, apps and data now span offices, cloud services and remote devices.\n' +
  'Risk: if an account or device is taken over, broad access can let an attacker reach more systems.');

// Slide 4: clarify the research question and scope.
setText(3, 'TextBox 47',
  'Problem: a network address cannot prove that a user or device is safe. Broad access can expose too many systems if an account is stolen.\n' +
  'Goal 1: explain three controls — small network zones, identity re-checks and access rules.\n' +
  'Goal 2: compare what each control checks, what it can limit and the work it takes to run.\n' +
  'Scope: enterprise and cloud-native systems. This is a review of published material, not a live test.');

// Slide 5: use primary sources and state the seminar's research question.
setText(4, 'TextBox 47',
  '[1] NIST SP 800-207: the policy engine decides; the administrator passes the decision; an enforcement point applies it.\n' +
  '[2] NIST SP 800-207A: identity-based access for cloud and multi-cloud apps.\n' +
  '[3] CISA model: improve five areas over time — identity, devices, networks, apps and data.\n' +
  '[4] Google BeyondCorp: use user and device information instead of trusting office-network location.\n' +
  'Question: how do these controls check access, limit unwanted movement and affect daily work?');

// Slide 6: transparent desk-review method.
setText(5, 'TextBox 47',
  'Method: review four published sources ([1]–[4]); no experiment was run.\n' +
  'Comparison: what information each control uses, what it protects, user impact and operating effort.\n' +
  'Evidence: findings are descriptions, not test scores, vendor rankings or cost estimates.\n' +
  'Limit: written guidance and one company example cannot predict every organization’s results.');

// Slide 7: accurately describe mechanisms and all CISA pillars.
setText(6, 'TextBox 47',
  'Perimeter controls: a firewall or VPN controls traffic at the network boundary.\n' +
  'Micro-segmentation: divides a network into small zones and limits connections between them.\n' +
  'Continuous authentication: re-checks identity or device information when risk changes; timing depends on policy.\n' +
  'Policy engine + enforcement point: one part decides; a gateway or proxy allows or blocks the request.\n' +
  'These controls can work together. Compare their access limits, user impact and upkeep.');
setText(6, 'Rounded Rectangle 61', 'CISA areas: Identity · Devices · Networks · Apps · Data');

// Slide 8: make the NIST decision and enforcement roles explicit.
setText(7, 'Rounded Rectangle 50', 'Gateway pauses\nthe request');
setText(7, 'Rounded Rectangle 53', 'Policy engine decides;\nadministrator passes it on');
setText(7, 'TextBox 54', 'allow or block');
setText(7, 'TextBox 65',
  '1. Request: a person or device asks to open an app or data.\n' +
  '2. Check: the policy engine looks at identity, device, resource and available risk information.\n' +
  '3. Decide: the administrator sends the decision to the gateway, which allows or blocks access.\n' +
  'Access can be checked again when conditions change. Good identity records and an up-to-date app list help.');

// Slide 9: replace unsupported illustrative bar scores with a qualitative table.
const title9 = setText(8, 'TextBox 46', 'Qualitative comparison of controls');
const slide9 = presentation.slides.items[8];
if (slide9.tables.items.length !== 1) throw new Error(`Expected one comparison table; found ${slide9.tables.items.length}`);
const table = slide9.tables.items[0];
const tableValues = [
  ['Approach', 'What it checks', 'What it can do', 'User impact', 'Work to run'],
  ['Perimeter controls', 'Network boundary', 'Control traffic entering or leaving', 'VPN sign-in', 'Maintain firewall and VPN rules'],
  ['Micro-segmentation', 'Allowed connections', 'Limit which systems can connect', 'Mostly in background', 'Map connections; maintain rules'],
  ['Continuous authentication', 'User and device details', 'Re-check access when needed', 'Extra prompts may occur', 'Connect identity and device systems'],
  ['Policy engine + gateway', 'Identity and access rules', 'Allow or block each resource request', 'Depends on rule design', 'Keep rules and signals up to date'],
];
for (let r = 0; r < tableValues.length; r++) {
  for (let c = 0; c < tableValues[r].length; c++) table.cells.set(r, c, tableValues[r][c]);
}
const records9 = await presentation.inspect({
  select: '$.slides[8].elements[*]',
  include: ['id', 'kind', 'name', 'position', 'text'],
});
const obsoleteChartShapes = new Set([
  'TextBox 48', 'Rectangle 49', 'TextBox 50', 'Rectangle 51', 'TextBox 52', 'Rectangle 53', 'TextBox 54',
  'Rectangle 55', 'Rectangle 56', 'Rectangle 57', 'TextBox 58', 'Rectangle 59', 'Rectangle 60', 'Rectangle 61',
  'TextBox 62', 'Rectangle 63', 'Rectangle 64', 'Rectangle 65', 'TextBox 66', 'Rectangle 67', 'Rectangle 68',
  'Rectangle 69', 'TextBox 70', 'Connector 71',
]);
const deleteRecords = records9.records.filter(e => obsoleteChartShapes.has(e.name));
if (deleteRecords.length !== obsoleteChartShapes.size) throw new Error(`Expected ${obsoleteChartShapes.size} legacy chart shapes; found ${deleteRecords.length}`);
presentation.delete(deleteRecords);
const insight = setText(8, 'TextBox 72',
  'Use the controls together: segmentation limits connections, while identity-based rules decide who can open a resource.\n' +
  'The result depends on setup. This review did not measure breach reduction.');
insight.position = { left: 52.8, top: 420, width: 920, height: 210 };

// Slide 10: discuss trade-offs without asserting universal outcomes.
setText(9, 'TextBox 47',
  'What changes: access depends more on the user, device and requested app or data—not just network location.\n' +
  'Trade-offs: teams must map systems, connect identity tools and update rules. Older apps may need extra work; checks can add delay.\n' +
  'User impact: good rules can avoid unnecessary prompts; poorly designed rules can interrupt work.\n' +
  'Limit: we did not build a prototype, run an attack test or measure cost or user experience.\n' +
  'Question: which important systems should an organization protect first, given its risks and available resources?');

// Slide 11: distinguish promising directions from proven outcomes.
setText(10, 'TextBox 47',
  'Adaptive access: change the checks when risk signals change; test for incorrect blocks and false alarms.\n' +
  'Passkeys: sign in without a reusable password. They can resist phishing, but do not secure every part of a system.\n' +
  'ZTNA: give access to specific apps instead of a whole network; some uses may still need a VPN.\n' +
  'Workload identity: give apps and services identities so they can verify each other.\n' +
  'Pilot first: measure wrong allows or blocks, delays and extra sign-in prompts.');

// Slide 12: conclusions grounded in the reviewed evidence.
setText(11, 'TextBox 47',
  'Core answer: Zero Trust checks access to each app or data resource. Network location by itself is not enough.\n' +
  'Small network zones limit which systems can connect. Access rules decide who can reach each resource. The controls add layers.\n' +
  'This review summarizes published guidance; it did not measure results or prove one design is best for everyone.\n' +
  'Takeaway: list important apps, data and users, then improve protection step by step based on risk and readiness.');

// Slide 13: full, traceable references with verified publication metadata.
setText(12, 'TextBox 47',
  '[1] Rose et al. NIST SP 800-207, Zero Trust Architecture (2020). https://doi.org/10.6028/NIST.SP.800-207\n' +
  '[2] Chandramouli & Butcher. NIST SP 800-207A, cloud-native and multi-cloud access control (2023). https://doi.org/10.6028/NIST.SP.800-207A\n' +
  '[3] CISA. Zero Trust Maturity Model, Version 2.0 (April 2023). https://www.cisa.gov/sites/default/files/2023-04/zero_trust_maturity_model_v2_508.pdf\n' +
  '[4] Ward & Beyer. “BeyondCorp: A New Approach to Enterprise Security.” ;login:, vol. 39, no. 6, pp. 6–11 (2014). https://research.google/pubs/beyondcorp-a-new-approach-to-enterprise-security/');

// Presenter notes preserve cues and identify the sources behind each claim.
const notes = [
  'Opening: “Our seminar looks at a simple security question: how can an organization decide who should access each app or file?” Introduce the team and guide.',
  'Explain the drawing: one model trusts the network boundary; Zero Trust checks each resource request. This is a concept picture, not measured test data.\nSources: [1].',
  'Define the key idea: network location alone does not show that a user or device is safe. Small zones can limit where an intruder moves, but cannot guarantee safety.\nSources: [1], [2].',
  'State the two goals: explain the controls and compare their use and effort. Clarify that this is a review of published sources, not a live system test.\nSources: [1]–[4].',
  'In one sentence each: NIST explains the architecture; NIST 800-207A covers cloud-native systems; CISA offers a planning model; Google describes a company example.\nSources: [1]–[4].',
  'Walk through the method: read four sources, compare them using the same criteria, and report descriptions rather than experimental scores.\nSources: [1]–[4].',
  'Explain the controls simply: boundary firewall/VPN, smaller network zones, identity re-checks, and rules applied by a gateway. These can be layered.\nSources: [1]–[3].',
  'Follow the arrows: a request arrives, the policy engine checks available information, then the gateway allows or blocks. Accurate identity and app records matter.\nSources: [1], [2].',
  'Read across the table: each row answers what the control checks, what it can do, what users may notice, and what the team must maintain. These are qualitative descriptions, not scores.\nSources: [1]–[3].',
  'Explain the trade-off: stronger checks need accurate information and upkeep. Poorly designed checks can delay users. We did not test or measure these effects.\nSources: [1]–[3].',
  'Describe each item as an area to explore, not a guaranteed improvement. A pilot should check mistakes, delays and user prompts before expansion.\nSources: [2], [3].',
  'Summarize: check each request, restrict unnecessary connections, and build in stages. The right design depends on the organization and its systems.\nSources: [1]–[3].',
  'Point out that the slide lists the publications behind the seminar. Invite the audience to use the full titles and links for further reading.\nSources: [1]–[4].',
  'Thank the audience and invite discussion. If asked where to begin, suggest mapping critical apps, data and identities, then choosing a first step based on local risk and readiness.',
];
for (let i = 0; i < presentation.slides.items.length; i++) {
  presentation.slides.items[i].speakerNotes.text = notes[i];
}

// Save an editable draft and render every slide for visual review.
const draftPath = path.join(buildDir, 'zero-trust-group2-draft.pptx');
await (await PresentationFile.exportPptx(presentation)).save(draftPath);
const draftRenderDir = path.join(buildDir, 'draft-render');
await fs.mkdir(draftRenderDir, { recursive: true });
for (const [i, slide] of presentation.slides.items.entries()) {
  const png = await presentation.export({ slide, format: 'png', scale: 1 });
  await fs.writeFile(path.join(draftRenderDir, `slide-${String(i+1).padStart(2,'0')}.png`), new Uint8Array(await png.arrayBuffer()));
}
const montage = await presentation.export({ format: 'png', montage: true, scale: 1 });
await fs.writeFile(path.join(draftRenderDir, 'montage.png'), new Uint8Array(await montage.arrayBuffer()));

// Finalize to a separate deliverable; the provided template remains intact.
const skillDir = 'C:/Users/hp/.codex/plugins/cache/openai-primary-runtime/presentations/26.1210.11222/skills/presentations';
const { finalizePresentation } = await import(pathToFileURL(path.join(skillDir, 'container_tools/artifact_tool_utils.mjs')).href);
const finalizerDir = path.join(buildDir, 'finalizer');
await fs.mkdir(finalizerDir, { recursive: true });
const result = await finalizePresentation({
  workspaceDir: workspace,
  candidatePath: draftPath,
  finalPath,
  pythonExecutable: path.join(runtime, 'python/python.exe'),
  integrityValidatorPath: path.join(skillDir, 'container_tools/inspect_presentation_package_integrity.py'),
  layoutValidatorPath: path.join(skillDir, 'container_tools/inspect_presentation_layout_geometry.py'),
  layoutArgs: ['--expected-slide-size-emu', '12188952,6858000', '--validate-bullet-geometry', '--cover-role', 'preserve'],
  sourcePresentationPath: source,
  sourceTemplatePath: source,
  approvedFixedTemplateSlideCount: 14,
  requestedSlideCount: 14,
  fontPolicy: { basis: 'reference', families: ['Calibri'], referencePath: source, referenceSha256: sourceSha256 },
  verifyArtifactToolImport: true,
  receiptPath: path.join(finalizerDir, 'validation-v2.json'),
});
console.log(JSON.stringify({ finalPath, slideCount: presentation.slides.items.length, result }, null, 2));
