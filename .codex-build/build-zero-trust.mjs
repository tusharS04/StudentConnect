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
const finalPath = path.join(outDir, 'Zero_Trust_Seminar_Group_2.pptx');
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
  'Why it matters: enterprise users, services and data now span offices, remote devices, SaaS and cloud.\n' +
  'Zero Trust principle: network location alone does not grant trust; access decisions use identity, device and resource context.\n' +
  'This seminar examines micro-segmentation, continuous authentication and policy engines with enforcement points.\n' +
  'Published guidance shifts protection toward individual resources; effectiveness depends on policy, signals and implementation.');
setText(1, 'TextBox 49', 'Traditional perimeter — network-edge controls');
setText(1, 'TextBox 53', 'Network location alone does not authorize every resource.');
setText(1, 'TextBox 55', 'Zero Trust — resource-focused access decisions');
setText(1, 'TextBox 59', 'Access is evaluated for a resource using policy and available context.');

// Slide 3: definitions, scope and threat framing.
setText(2, 'TextBox 47',
  'Perimeter controls: firewalls and VPNs manage traffic at network boundaries; they remain useful but do not establish trust for every internal resource.\n' +
  'Zero Trust: no implicit trust from location or ownership; authenticate and authorize access to protected resources.\n' +
  'Micro-segmentation: granular network or workload boundaries restrict permitted communication paths.\n' +
  'Cloud-native relevance: users, services and data span on-premises systems, SaaS and multiple clouds.\n' +
  'Threat model: after a credential or device compromise, segmentation and policy enforcement can reduce available paths; no control guarantees containment.');

// Slide 4: clarify the research question and scope.
setText(3, 'TextBox 47',
  'Problem: network location is a weak proxy for trust. Compromised credentials or workloads can expose additional resources when access controls are too broad.\n' +
  'Objective 1: explain micro-segmentation, continuous authentication and policy engines with policy enforcement points.\n' +
  'Objective 2: compare their decision inputs, enforcement scope, user impact and operational demands with perimeter controls.\n' +
  'Scope: enterprise and cloud-native environments. This is a literature-based comparison, not a product evaluation or live deployment test.');

// Slide 5: use primary sources and state the seminar's research question.
setText(4, 'TextBox 47',
  '[1] NIST SP 800-207 defines Zero Trust principles and the policy engine, policy administrator and policy enforcement point.\n' +
  '[2] NIST SP 800-207A applies identity-centered policies to cloud-native and multi-cloud microservices.\n' +
  '[3] CISA Zero Trust Maturity Model v2.0 organizes planning across identity, devices, networks, applications/workloads and data.\n' +
  '[4] Google BeyondCorp describes a production shift from network location toward user and device context.\n' +
  'Research question: how do the three controls differ in access enforcement, containment potential and operational effort?');

// Slide 6: transparent desk-review method.
setText(5, 'TextBox 47',
  'Method: desk review of primary architecture guidance, a maturity model and a published enterprise case study (sources [1]–[4]).\n' +
  'Comparison criteria: decision inputs, enforcement scope, response to changing context and operational considerations.\n' +
  'Evidence handling: findings are qualitative summaries of published guidance; no scores, benchmarks or cost estimates were generated.\n' +
  'Limit: one company case study and standards guidance do not establish results for every enterprise or deployment.');

// Slide 7: accurately describe mechanisms and all CISA pillars.
setText(6, 'TextBox 47',
  'Perimeter controls: firewalls and VPNs protect network boundaries; network location is only one input to access decisions.\n' +
  'Micro-segmentation: restricts permitted network or workload communication paths; rules require discovery and maintenance.\n' +
  'Continuous authentication: identity and device signals can trigger re-evaluation or step-up checks; cadence is policy-dependent.\n' +
  'Policy engine + enforcement point: evaluates access policy and directs a point such as a gateway or proxy to allow or block.\n' +
  'Compare by access scope, likely containment contribution, user impact and implementation effort—not a universal security ranking.');
setText(6, 'Rounded Rectangle 61', 'CISA pillars: Identity · Devices · Networks · Apps/Workloads · Data');

// Slide 8: make the NIST decision and enforcement roles explicit.
setText(7, 'Rounded Rectangle 50', 'Policy Enforcement Point\nintercepts request');
setText(7, 'Rounded Rectangle 53', 'Policy Engine decides;\nAdministrator instructs PEP');
setText(7, 'TextBox 54', 'allow / deny decision');
setText(7, 'TextBox 65',
  'Input: access request plus identity, device, resource and other available signals.\n' +
  'Decision: the policy engine evaluates the request; the policy administrator communicates the decision to the enforcement point.\n' +
  'Enforcement: the PEP allows or blocks the connection and can apply later policy updates. Reliable identities and resource inventory support sound decisions.');

// Slide 9: replace unsupported illustrative bar scores with a qualitative table.
const title9 = setText(8, 'TextBox 46', 'Qualitative comparison of controls');
const slide9 = presentation.slides.items[8];
if (slide9.tables.items.length !== 1) throw new Error(`Expected one comparison table; found ${slide9.tables.items.length}`);
const table = slide9.tables.items[0];
const tableValues = [
  ['Approach', 'Decision input', 'Control contribution', 'User impact', 'Operations'],
  ['Perimeter controls', 'Network location', 'Manage access at network edges', 'VPN workflow varies', 'Existing firewall and VPN rules'],
  ['Micro-segmentation', 'Network / workload context', 'Restrict permitted traffic paths', 'Primarily backend control', 'Map dependencies; maintain rules'],
  ['Continuous authentication', 'Identity + device context', 'Reassess access as signals change', 'Step-up prompts may occur', 'Integrate identity and posture signals'],
  ['Policy engine + PEP', 'Policy + available signals', 'Apply resource-level allow / deny', 'Depends on policy design', 'Integrate signals and enforcement'],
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
  'Interpretation: these controls complement one another. Segmentation limits permitted paths; identity-aware policy evaluates resource access.\n' +
  'Effectiveness depends on inventory, policy quality and enforcement. This qualitative review claims no measured breach reduction.');
insight.position = { left: 52.8, top: 420, width: 920, height: 210 };

// Slide 10: discuss trade-offs without asserting universal outcomes.
setText(9, 'TextBox 47',
  'Interpretation: Zero Trust moves access decisions toward identities, devices, services and protected resources.\n' +
  'Trade-offs: inventory, integration, policy upkeep and legacy applications can increase migration effort; checks may add latency.\n' +
  'User impact depends on policy design. Risk-based step-up checks can reduce unnecessary prompts while preserving stronger verification when needed.\n' +
  'Limit: this review includes no prototype, controlled attack test, user study or measured deployment cost.\n' +
  'Open question: which migration path best fits a particular organization’s highest-risk resources and technical constraints?');

// Slide 11: distinguish promising directions from proven outcomes.
setText(10, 'TextBox 47',
  'Adaptive policy: test identity, device and resource signals with explainability, human override and false-positive monitoring.\n' +
  'Passkeys: phishing-resistant authentication can reduce password-based risk; it does not replace device and session controls.\n' +
  'ZTNA: app-scoped access may replace some VPN paths; assess legacy, administrative and service-to-service needs.\n' +
  'Workload identity: NIST SP 800-207A describes identity-tier policies, gateways and service-mesh components for cloud-native systems.\n' +
  'Evaluate pilots using policy errors, access coverage, lateral reach, latency and user friction.');

// Slide 12: conclusions grounded in the reviewed evidence.
setText(11, 'TextBox 47',
  'For hybrid and cloud-native systems, network perimeter controls alone do not cover distributed resources; Zero Trust adds resource-focused access principles.\n' +
  'Micro-segmentation can restrict allowed paths, while policy engines and enforcement points make contextual access decisions. These controls work together.\n' +
  'No universal ranking or rollout sequence follows from this desk review. Results depend on implementation, coverage and operating context.\n' +
  'Practical takeaway: inventory critical resources, strengthen identity and device signals, then mature the CISA pillars according to risk and readiness.');

// Slide 13: full, traceable references with verified publication metadata.
setText(12, 'TextBox 47',
  '[1] Rose et al. NIST SP 800-207, Zero Trust Architecture (2020). https://doi.org/10.6028/NIST.SP.800-207\n' +
  '[2] Chandramouli & Butcher. NIST SP 800-207A, cloud-native and multi-cloud access control (2023). https://doi.org/10.6028/NIST.SP.800-207A\n' +
  '[3] CISA. Zero Trust Maturity Model, Version 2.0 (April 2023). https://www.cisa.gov/sites/default/files/2023-04/zero_trust_maturity_model_v2_508.pdf\n' +
  '[4] Ward & Beyer. “BeyondCorp: A New Approach to Enterprise Security.” ;login:, vol. 39, no. 6, pp. 6–11 (2014). https://research.google/pubs/beyondcorp-a-new-approach-to-enterprise-security/');

// Presenter notes preserve cues and identify the sources behind each claim.
const notes = [
  'Introduce Group 2 and the assigned research topic.\nSources: assignment brief shown in the supplied screenshot; seminar template.',
  'Explain that resource access is the focus and perimeter controls remain one useful layer. The figure is a conceptual contrast, not a measured outcome.\nSources: [1].',
  'Define the terms and connect them to distributed services and remote access. Emphasize that controls can reduce paths but cannot guarantee containment.\nSources: [1], [2].',
  'State the research objectives and method boundary. This deck compares published guidance; it does not rank products or report experimental results.\nSources: [1]–[4].',
  'Summarize what each source contributes: NIST architecture, NIST cloud-native guidance, CISA planning model and Google case study.\nSources: [1]–[4].',
  'Describe the desk review and qualitative criteria. Note that one case study is not evidence that all deployments achieve the same outcomes.\nSources: [1]–[4].',
  'Explain the controls as distinct mechanisms that can be combined. CISA pillars are a planning model, not a mandatory order of adoption.\nSources: [1]–[3].',
  'Walk through the NIST roles: PE decides, PA configures or communicates changes to the PEP, and PEP enforces. The diagram is simplified.\nSources: [1], [2].',
  'Read the comparison as qualitative. Avoid presenting it as measured effectiveness or a universal ranking; the table describes possible contributions and implementation considerations.\nSources: [1]–[3].',
  'Discuss integration, legacy compatibility and user experience as organization-specific trade-offs. State clearly that no live tests or cost measurements were conducted.\nSources: [1]–[3].',
  'Present these as directions to evaluate. Passkeys reduce password-based phishing exposure but do not remove all identity risk; ZTNA can complement or replace selected VPN use cases.\nSources: [2], [3].',
  'Conclude that the guidance supports resource-focused controls as a complement to boundary protections. Avoid claiming measured superiority or a fixed pillar sequence.\nSources: [1]–[3].',
  'Point the audience to the four primary references.\nSources: [1] Rose et al.; [2] Chandramouli and Butcher; [3] CISA; [4] Ward and Beyer.',
  'Thank the guide and audience. For discussion, recommend prioritizing high-risk resources, identity visibility and operational readiness rather than prescribing one universal first pillar.',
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
  receiptPath: path.join(finalizerDir, 'validation.json'),
});
console.log(JSON.stringify({ finalPath, slideCount: presentation.slides.items.length, result }, null, 2));
