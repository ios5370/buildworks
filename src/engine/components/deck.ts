import type { BuildResult, Vec3, LocalSolid } from '../types';
import { Builder, type GenContext } from './helpers';
import type { ParamField } from './fields';

export const DECK_DEFAULTS = { width: 120, height: 36, boardCount: 17, boardGap: 0.125, support: 'freestanding', joistSpacing: 16, postsPerBeam: 3 };
export const DECK_FIELDS: ParamField[] = [
  { key: 'support', label: 'Support concept', type: 'select', options: [{ value:'attached', label:'House ledger + outer beam' }, {value:'freestanding',label:'Independent inner and outer beams'}], group:'Support' },
  { key: 'width', label: 'Width along house', type:'number', min:72, max:140, step:0.5, unit:'in', group:'Decking' },
  { key: 'boardCount', label:'Full-width 2 × 6 deck boards', type:'number', min:11,max:24,step:1, group:'Decking',help:'Depth derives from actual 5.5-inch boards and measured gap; no edge rip or assumed splice.' },
  { key: 'boardGap', label:'Board gap (planning only)', type:'number',min:0.0625,max:0.375,step:0.0625,unit:'in',group:'Decking',help:'Confirm actual moisture, drainage and decking installation instructions before selecting spacing.' },
  { key: 'height',label:'Finished height above grade',type:'number',min:26,max:60,step:0.5,unit:'in',group:'Support',help:'Guard and access design not included; use only as a planning model.' },
  { key: 'joistSpacing',label:'Maximum modeled joist centers',type:'number',min:8,max:16,step:1,unit:'in',group:'Support',help:'Not an approved span or load capacity.' },
  { key: 'postsPerBeam',label:'Post positions per beam',type:'number',min:2,max:4,step:1,group:'Support' },
];

const GUIDE = 'AWC DCA 6 (2015 IRC edition, 2018 printing): https://web-media.awc.org/wp-content/uploads/2022/02/17210514/AWC-DCA62015-DeckGuide-1804.pdf';
const TN = 'Tennessee SFMO Residential Permits: https://www.tn.gov/commerce/fire/residential-permits.html';
const mat = 'treated-lumber' as const;

/** A non-spliced, single-level framed planning specimen. No product selection,
 * soil/structure design, bracing, footing, guard, stair or fastener approval. */
export function buildDeck(params: Record<string, unknown>, ctx: GenContext): BuildResult {
  const b = new Builder(ctx);
  // Reject malformed or unsupported inputs instead of silently clamping dimensions.
  for (const field of DECK_FIELDS) {
    const raw = params[field.key] ?? DECK_DEFAULTS[field.key as keyof typeof DECK_DEFAULTS];
    if (field.type === 'number' && (typeof raw !== 'number' || !Number.isFinite(raw) || raw < field.min! || raw > field.max! ||
      (['boardCount','postsPerBeam'].includes(field.key) && !Number.isInteger(raw)))) {
      b.check('deck.invalid','error','geometry','Unsupported deck parameter',`${field.label} must be a finite number in the range ${field.min}–${field.max}.`);
      return b.result();
    }
  }
  const support = params.support ?? DECK_DEFAULTS.support;
  if (support !== 'attached' && support !== 'freestanding') {
    b.check('deck.invalid','error','geometry','Unknown support concept','Choose attached or freestanding; no geometry has been generated.');return b.result();
  }
  const W = (params.width ?? DECK_DEFAULTS.width) as number;
  const H = (params.height ?? DECK_DEFAULTS.height) as number;
  const N = (params.boardCount ?? DECK_DEFAULTS.boardCount) as number;
  const gap = (params.boardGap ?? DECK_DEFAULTS.boardGap) as number;
  const spacing = (params.joistSpacing ?? DECK_DEFAULTS.joistSpacing) as number;
  const postCount = (params.postsPerBeam ?? DECK_DEFAULTS.postsPerBeam) as number;
  const D = 5.5*N + gap*(N-1);
  const jT = 1.5, jH = 7.25, beamH = 9.25, beamT=3, deckT = 1.5, postW=5.5;
  const jTop=H-deckT, joistBottom=jTop-jH, beamBottom=joistBottom-beamH;
  const beamSetback=8;
  // Not a specified connector standoff: planning datum of 1 in above modeled grade.
  const postBottom=1, postLength=beamBottom-postBottom;
  const attached=support==='attached';
  const front=-D/2, back=D/2;
  const jd=D-2*jT;
  const intervals=Math.ceil((W-jT)/spacing);
  const joistCount=intervals+1;
  const actualSpacing=(W-jT)/intervals;
  const partIds: Record<string,string[]>={deck:[],joists:[],support:[],review:[]};
  const board=(id:string, label:string, nominal:string, length:number, center:Vec3, size:Vec3, step:'deck'|'joists'|'support', role:LocalSolid['role']='frame')=>{
    const sid='deck-solid-'+id;
    const pid=b.linearPart(label,mat,nominal,length,1,{id:'deck-part-'+id,installStepId:'deck-step-'+step,solidIds:[sid]});
    partIds[step].push(pid);
    b.addSolid({id:sid,name:label,role,center,size,materialId:mat,partIds:[pid]});
  };
  for (let i=0;i<N;i++)
    board('board-'+i,'Deck board '+(i+1),'2x6',W,[0,H-deckT/2,front+2.75+i*(5.5+gap)],[W,deckT,5.5],'deck','top');
  board('front-rim','Outer rim','2x8',W,[0,jTop-jH/2,front+jT/2],[W,jH,jT],'joists');
  board('back-rim',attached?'House ledger — substrate not verified':'Independent inner rim','2x8',W,[0,jTop-jH/2,back-jT/2],[W,jH,jT],'joists');
  for(let i=0;i<joistCount;i++){
    const x=-W/2+jT/2+i*actualSpacing;
    board('joist-'+i,(i===0||i===joistCount-1?'Side rim / joist ':'Deck joist ')+(i+1),'2x8',jd,[x,jTop-jH/2,0],[jT,jH,jd],'joists');
  }
  const beamCenters = attached ? [front+beamSetback] : [front+beamSetback,back-beamSetback];
  for(let i=0;i<beamCenters.length;i++){
    const z=beamCenters[i];
    const tag=i===0?'outer':'inner';
    for(let ply=0;ply<2;ply++){
      board(tag+'-beam-'+ply,tag+' beam ply '+(ply+1),'2x10',W,[0,joistBottom-beamH/2,z-beamT/2+0.75+1.5*ply],[W,beamH,1.5],'support');
    }
    const edge=postW/2+3;
    for(let j=0;j<postCount;j++){
      const x=-W/2+edge+j*(W-2*edge)/(postCount-1);
      board(tag+'-post-'+j,tag+' independent post '+(j+1),'6x6',postLength,[x,postBottom+postLength/2,z],[postW,postLength,postW],'support');
    }
  }
  const connections = {
    ledgerJoistSeats:attached?joistCount:0,
    joistBeamBearingPositions:joistCount*beamCenters.length,
    beamPostPositions:postCount*beamCenters.length,
    footingPostPositions:postCount*beamCenters.length,
    beamPostCentersIn:(W-postW-6)/(postCount-1),
    clearJoistDistanceIn:attached ? D-beamSetback-jT-beamT/2 : D-2*beamSetback-beamT,
    actualJoistCentersIn:actualSpacing,
    widthIn:W,depthIn:D,heightIn:H
  };
  // A support location is counted, not a selected connector quantity or fastener specification.
  b.check('deck.connection-schedule','warning','assembly','Required connection schedule — product selection held',
    `Determine compatible joist hangers/ledger anchorage (${connections.ledgerJoistSeats} ledger joist locations), ${connections.joistBeamBearingPositions} joist/beam bearing locations, ${connections.beamPostPositions} beam/post locations and ${connections.footingPostPositions} post/base/footing locations. Confirm actual product models, approved fasteners, coating compatibility, species, wet-service conditions, end distances, uplift and lateral transfer. No connector part is selected or represented as safe.`,connections);
  b.check('deck.gravity-concept','warning','structural','Gravity load path modeled only',
    attached?'Deck boards → joists → ledger/rear house framing and outer beam → posts → unknown footings/soil. The house substrate and actual ledger attachment are not modeled or verified.':
      'Deck boards → joists → two beams → independent posts → unknown footings/soil. No support is taken from the house; independent lateral and uplift resistance remains unverified.',connections);
  b.check('deck.site','warning','code','Deck design and site approval required',
    `Verify actual municipality/county, applicable IRC edition and amendments, site loads, species, grade, treatment, soils and frost criteria. DCA6 2015 IRC is limited to house-attached residential wood decks resisting lateral loads through the house; it is not a freestanding deck approval or Tennessee's current adopted code. ${GUIDE}. ${TN}.`);
  b.check('deck.access-fall','warning','safety','Unmodeled guard / stairs / safe access',
    'Do not occupy the model as a deck. Guard, handrail, stairs, landing, access and fall-protection requirements must be independently resolved for actual grade and finished height. No compliant guard or stair assembly is included.',{heightIn:H});
  b.check('deck.footing','warning','structural','Footing / bracing / soil design not included',
    `Provide ${connections.footingPostPositions} engineered footing locations with actual soil, depth, concrete, anchor and base details. The 1 in post-bottom datum is illustrative, not an approved base detail. Required concrete and bracing are not yet in takeoff.`);
  if(attached) b.check('deck.house-substrate','warning','structural','Ledger substrate and drainage unverified',
    'Verify an attachable house rim/band/header and wall construction, not a veneer or unsupported wall. Determine attachment, corrosion-safe flashing, drainage, lateral tension and water-resistive barrier continuity. No ledger bolts, lateral anchors or flashing quantities are specified.');
  else b.check('deck.independent-lateral','warning','structural','Independent lateral / uplift load path unverified',
    'Posts and beams in this model are gravity members only. Design independent lateral bracing, connections, uplift resistance, footings and any separation from the existing house. The prescriptive DCA6 house-attached lateral details are not a freestanding solution.');
  b.addStep({id:'deck-step-review',title:'Hold before buying or building',instruction:'Have the exact site, design loads, actual lumber and all rated connections and access details reviewed. Obtain footing, guard/stair, waterproofing and lateral load path drawings where required. The steps below represent dependency order only, not permission to construct.',tools:[],hardware:[],partIds:[],reviewPoint:true});
  b.addStep({id:'deck-step-support',title:'Support concept (planning)',instruction:'After unresolved footing, bracing and rated connections are designed, locate and inspect all support positions. This model counts posts and beam plies only.',tools:['tape-measure','square','circular-saw'],hardware:[],partIds:partIds.support,dependsOn:['deck-step-review'],reviewPoint:true});
  b.addStep({id:'deck-step-joists',title:attached?'Ledger, outer rim and joist layout':'Independent rim and joist layout',instruction:'Confirm actual approved span and support spacing. Inspect bearing, attachment, beam-ply fastening and moisture details under approved referenced instructions before cutting.',tools:['tape-measure','square','circular-saw'],hardware:[],partIds:partIds.joists,dependsOn:['deck-step-support'],reviewPoint:true});
  b.addStep({id:'deck-step-deck',title:'Model deck board layout',instruction:'Check actual deck boards, allowable spacing, approved fasteners and safe access details. Confirm finished height and no longitudinal rips in this model.',tools:['tape-measure','square'],hardware:[],partIds:partIds.deck,dependsOn:['deck-step-joists'],reviewPoint:true});
  return b.result();
}
