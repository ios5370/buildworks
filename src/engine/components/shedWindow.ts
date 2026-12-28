/**
 * Optional rear-wall window in the shed. A documented minimum rough opening
 * is not a fastening, loading, weather or code approval. All framing sections
 * and extension/trim pieces here are planning quantities, not a release.
 */
import type { CutClass, SheetMaterial, Vec3 } from '../types';
import type { Builder } from './helpers';

export const WINDOW_SIZING_SOURCE = 'https://www.andersenwindows.com/-/media/Project/AndersenCorporation/AndersenWindows/AndersenWindows/files/technical-docs/sizing/sizing-windows--100series-hung.pdf';
export const WINDOW_SIZING_REVISION = 'Andersen 2024–25 100 Series Product Guide, sizing chart pp. 1 and 3; retrieved 2026-12-28';
export const SHED_WINDOWS = {
  'andersen-100-sh-2030': { model: '2030', frameW: 23.5, frameH: 35.5, minROWidth: 24, minROHeight: 36 },
  'andersen-100-sh-3030': { model: '3030', frameW: 35.5, frameH: 35.5, minROWidth: 36, minROHeight: 36 },
} as const;
type WindowKey = keyof typeof SHED_WINDOWS;
export type WindowPlan = {
  key: WindowKey; product: typeof SHED_WINDOWS[WindowKey]; x0: number; x1: number; y0: number; y1: number;
  width: number; height: number; headerNominal: '2x6' | '2x8' | '2x10'; headerH: number;
  center: number; regularXs: number[]; crippleXs: number[];
};
const HEADER_HEIGHTS = { '2x6': 5.5, '2x8': 7.25, '2x10': 9.25 } as const;
const T = 1.5;
const EPS = 1e-6;
const GAP = 0.125;

export function planShedRearWindow(
  params: Record<string, unknown>, frameW: number, floorTop: number, studTop: number, regularXs: number[],
): { plan?: WindowPlan; error?: string } {
  const key = params.windowProduct ?? 'none';
  if (key === 'none') return {};
  if (typeof key !== 'string' || !Object.prototype.hasOwnProperty.call(SHED_WINDOWS, key)) {
    return { error: 'Unsupported window product. Select an explicitly sized product.' };
  }
  const product = SHED_WINDOWS[key as WindowKey];
  // Do not clamp an impossible opening into a different design.
  const sill = params.windowSillIn ?? 32;
  const center = params.windowOffsetIn ?? 0;
  const allowance = params.windowAllowanceIn ?? 0;
  const header = params.windowHeaderNominal ?? '2x6';
  if (typeof sill !== 'number' || !Number.isFinite(sill) || sill < 12 || sill > 60 ||
      typeof center !== 'number' || !Number.isFinite(center) ||
      typeof allowance !== 'number' || !Number.isFinite(allowance) || allowance < 0 || allowance > 2 ||
      typeof header !== 'string' || !Object.prototype.hasOwnProperty.call(HEADER_HEIGHTS, header)) {
    return { error: 'Window sill, offset, additional rough opening allowance or provisional header section is invalid.' };
  }
  const headerNominal = header as WindowPlan['headerNominal'];
  const headerH = HEADER_HEIGHTS[headerNominal];
  const width = product.minROWidth + allowance, height = product.minROHeight + allowance;
  const x0 = center - width/2, x1 = center + width/2, y0 = floorTop + sill, y1 = y0 + height;
  // Keep the existing corner studs and wall ends; reserve room for both a jack and a king at each edge.
  if (x0 - 2*T < -frameW/2 + T*2 - EPS || x1 + 2*T > frameW/2 - T*2 + EPS ||
      y0 - T < floorTop + T + EPS || y1 + headerH > studTop + EPS) {
    return { error: 'Window, sill, king/jack studs or provisional header do not fit within the existing back wall. Change location, wall dimensions, or product; no window is emitted.' };
  }
  const keep = regularXs.filter(x => x + T/2 <= x0 - 2*T + EPS || x - T/2 >= x1 + 2*T - EPS);
  const cripples = regularXs.filter(x => x - T/2 >= x0 - EPS && x + T/2 <= x1 + EPS);
  return { plan: { key: key as WindowKey, product, x0, x1, y0, y1, width, height, headerNominal, headerH, center, regularXs: keep, crippleXs: cripples } };
}

/** Model the actual timber geometry and the matching stock parts for the rear
 * opening. The provisional header section has no span/load/attachment approval. */
export function addShedWindowFraming(b: Builder, win: WindowPlan, wallBottomTop: number, studTop: number, z: number): string[] {
  const parts: string[] = [];
  function timber(key: string, title: string, center: Vec3, size: Vec3, nominal: string, length: number) {
    const part = b.linearPart(title, 'lumber', nominal, length, 1, {id: 'shed-window-'+key, installStepId:'shed-walls'});
    parts.push(part);
    b.addSolid({id:'shed-s-window-'+key, name:title, role:'stud', center, size, materialId:'lumber', partIds:[part]});
  }
  const fullH = studTop-wallBottomTop;
  for (const [side, x, jackX] of [['left',win.x0-2.25,win.x0-.75],['right',win.x1+2.25,win.x1+.75]] as const) {
    timber('king-'+side, 'Window king '+side, [x,wallBottomTop+fullH/2,z],[T,fullH,3.5],'2x4',fullH);
    const len=win.y1-wallBottomTop;
    timber('jack-'+side,'Window jack '+side,[jackX,wallBottomTop+len/2,z],[T,len,3.5],'2x4',len);
  }
  const headerL = win.width+2*T;
  for (const [i,offset] of [[0,-1],[1,1]]) {
    timber('header-'+i,'Provisional window header ply '+(i+1),[win.center,win.y1+win.headerH/2,z+offset],[headerL,win.headerH,T],win.headerNominal,headerL);
  }
  // 2 x 1.5-inch plies leave a half-inch layer in the 3.5-inch wall. No unlisted shim was silently assumed.
  const spacer=b.sheetPart('Provisional window header spacer','plywood',0.5,win.headerH,headerL,1,
    {id:'shed-window-header-spacer',installStepId:'shed-walls',canRotate:false,grain:'none'});
  parts.push(spacer);
  b.addSolid({id:'shed-s-window-header-spacer',name:'Provisional plywood header spacer',role:'stud',center:[win.center,win.y1+win.headerH/2,z],size:[headerL,win.headerH,0.5],materialId:'plywood',partIds:[spacer]});
  timber('sill','Window rough sill',[win.center,win.y0-T/2,z],[win.width,T,3.5],'2x4',win.width);
  const below=win.y0-T-wallBottomTop, above=studTop-(win.y1+win.headerH);
  win.crippleXs.forEach((x,i)=>{
    if (below>EPS) timber('cripple-below-'+i,'Window cripple below sill',[x,wallBottomTop+below/2,z],[T,below,3.5],'2x4',below);
    if (above>EPS) timber('cripple-above-'+i,'Window cripple above header',[x,win.y1+win.headerH+above/2,z],[T,above,3.5],'2x4',above);
  });
  return parts;
}

/** Partition a width/height into stock-sized rectangular strips and explicit
 * 1/8-inch seams. Equal subdivision avoids tiny sliver fillers, but will
 * require rips and is never represented as a no-cut option. */
function partition(start:number,end:number,max:number): Array<[number,number]> {
  if (!(end>start) || !(max>GAP) || !Number.isFinite(max)) return [];
  const span=end-start, count=Math.max(1,Math.ceil((span+GAP)/(max+GAP)-EPS));
  const piece=(span-(count-1)*GAP)/count;
  if (!(piece>0)) return [];
  return Array.from({length:count},(_,i)=>[start+i*(piece+GAP),start+i*(piece+GAP)+piece]);
}

/** Cut rectangles around the window, instead of leaving a solid wall or
 * claiming a rectangle-with-hole is an ordinary rectangular stock unit. */
export function planWindowSheathing(win: WindowPlan, wall: { width:number; floorTop:number; wallTop:number },
  stock: {width:number; length:number}): { x0:number; x1:number; y0:number; y1:number }[] {
  const w0=-wall.width/2,w1=wall.width/2;
  const bands=[
    {x0:w0,x1:win.x0-GAP,y0:wall.floorTop,y1:wall.wallTop},
    {x0:win.x1+GAP,x1:w1,y0:wall.floorTop,y1:wall.wallTop},
    {x0:win.x0,x1:win.x1,y0:wall.floorTop,y1:win.y0-GAP},
    {x0:win.x0,x1:win.x1,y0:win.y1+GAP,y1:wall.wallTop},
  ];
  return bands.flatMap(b=>partition(b.x0,b.x1,stock.width).flatMap(([x0,x1])=>
    partition(b.y0,b.y1,stock.length).map(([y0,y1])=>({x0,x1,y0,y1}))));
}

export function addWindowSheathing(b: Builder, win: WindowPlan, wall: {width:number; floorTop:number; wallTop:number; z:number},
  stock: {width:number; length:number; thickness:number; material:SheetMaterial; purchaseKey:string}): { parts:string[]; fasteners:number } {
  const pieces=planWindowSheathing(win,wall,stock);
  const parts:string[]=[];
  let fasteners=0;
  pieces.forEach((r,i)=>{
    const w=r.x1-r.x0,h=r.y1-r.y0;
    const ops: CutClass[]=[];
    if (Math.abs(w-stock.width)>EPS) ops.push('rip');
    if (Math.abs(h-stock.length)>EPS) ops.push('crosscut');
    const id=b.sheetPart('Rear wall window sheathing panel '+(i+1),stock.material,stock.thickness,w,h,1,
      {id:'shed-window-sheathing-'+i,installStepId:'shed-sheathing',purchaseKey:stock.purchaseKey,cutOps:ops.length?ops:['none'],canRotate:false,
       note:'Rectangular panel; verify backed edges and approved fasteners at opening and seams before cutting.',requiresTools:ops.includes('rip')?['table-saw']:undefined});
    b.addSolid({id:'shed-s-window-sheathing-'+i,name:'Rear wall window sheathing panel '+(i+1),role:'sheathing',
      center:[(r.x0+r.x1)/2,(r.y0+r.y1)/2,wall.z],size:[w,h,stock.thickness],materialId:stock.material,partIds:[id]});
    parts.push(id);
    // Existing shed quantity estimator, not a prescribed schedule.
    const edgeBandArea=w*h-Math.max(0,w-12)*Math.max(0,h-12);
    fasteners+=Math.ceil(2*(w+h)/6+edgeBandArea/72+Math.max(0,w-12)*Math.max(0,h-12)/144);
  });
  const area=pieces.reduce((sum,r)=>sum+(r.x1-r.x0)*(r.y1-r.y0),0);
  b.check('shed.window-panel-seams','warning','geometry','Rear window panel backing not verified',
    'Window sheathing comprises real rectangular pieces with open seams. Panel edge backing, fastening, braced-wall capacity, and jamb/sill treatment require review; panel widths are not silently stretched.',
    {panelCount:pieces.length,netPanelAreaSqIn:area,openingAreaSqIn:win.width*win.height,seamAndEdgeAreaSqIn:wall.width*(wall.wallTop-wall.floorTop)-win.width*win.height-area});
  return {parts,fasteners};
}

export function windowExteriorBuildOut(b: Builder): number | null {
  const layers=b.project.envelope?.layers ?? [];
  // Existing structural wall sheathing is already at the wall datum. Only
  // additional exterior layers that are physically present move the trim.
  const relevant=layers.filter(l=>l.system==='wall'&&l.present&&l.side!=='interior'&&!l.cavity&&
    l.role!=='sheathing'&&l.role!=='structure'&&l.role!=='air-barrier'&&l.role!=='interior-finish');
  if (relevant.some(l=>!Number.isFinite(l.thicknessIn)||l.thicknessIn<0||(l.coveragePct??100)!==100)) return null;
  return relevant.reduce((n,l)=>n+l.thicknessIn,0);
}

export function addShedWindowFinish(b: Builder, win: WindowPlan, D: number) {
  const stepId='shed-window-finish';
  const measuredExtension=windowExteriorBuildOut(b);
  const ext=measuredExtension??0;
  if (measuredExtension===null) b.check('shed.window-extension-unverified','warning','code','Exterior window extension depth unresolved',
    'Nonuniform or invalid exterior layer build-out does not support one fixed jamb depth; window dimensions shown at base datum only.');
  const exteriorZ=D/2+ext;
  b.addItem({id:'shed-window-product',itemKey:win.key,qty:1,description:'Andersen 100 Series single-hung '+win.product.model+' size reference; exact frame option, color, glazing, SKU, price, stock and site suitability remain open.'});
  // A thin visual reference uses documented frame width/height only. Depth and
  // real hardware motion are not asserted; there is no false clearance pass.
  b.addSolid({id:'shed-s-window-product-reference',name:'Window product reference — width & height only',role:'decor',
    center:[win.center,(win.y0+win.y1)/2,D/2],size:[win.product.frameW,win.product.frameH,0.0625],color:'#7bb8d9',opacity:.65,
    weightLb:0,visualOnly:true,partIds:[]});
  const partIds:string[]=[];
  const addTrim=(key:string,name:string,center:Vec3,size:Vec3,length:number)=>{
    const id=b.linearPart(name,'lumber','1x2',length,1,{id:'shed-window-'+key,installStepId:stepId});
    partIds.push(id);b.addSolid({id:'shed-s-window-'+key,name,role:'trim',center,size,materialId:'lumber',partIds:[id]});
  };
  for(const [side,x] of [['left',win.x0-.75],['right',win.x1+.75]] as const) addTrim('trim-'+side,'Provisional window side trim '+side,
    [x,(win.y0+win.y1)/2,exteriorZ+.375],[1.5,win.height,.75],win.height);
  for(const [side,y] of [['head',win.y1+.75],['sill',win.y0-.75]] as const) addTrim('trim-'+side,'Provisional window '+side+' trim',
    [win.center,y,exteriorZ+.375],[win.width+3,1.5,.75],win.width+3);
  if (ext>EPS) {
    const addReveal=(key:string,name:string,center:Vec3,size:Vec3,len:number)=>{
      // Explicit draft liner strip; not an approved exterior material specification.
      const id=b.sheetPart(name,'plywood',.5,ext,len,1,{id:'shed-window-'+key,installStepId:stepId,canRotate:false,
        note:'Draft jamb extension; verify product, exterior moisture durability, support and attachment. Not a finished installation detail.'});
      partIds.push(id);b.addSolid({id:'shed-s-window-'+key,name,role:'trim',center,size,materialId:'plywood',partIds:[id]});
    };
    for(const [side,x] of [['left',win.x0-.25],['right',win.x1+.25]] as const) addReveal('extension-'+side,'Provisional jamb extension '+side,
      [x,(win.y0+win.y1)/2,D/2+ext/2],[.5,win.height,ext],win.height);
    for(const [side,y] of [['head',win.y1+.25],['sill',win.y0-.25]] as const) addReveal('extension-'+side,'Provisional '+side+' extension',
      [win.center,y,D/2+ext/2],[win.width+1,.5,ext],win.width+1);
  }
  b.addStep({id:stepId,title:'Review rear window and finish details before installation',
    instruction:'Confirm the exact Andersen model/frame option, site loads and rough-opening allowance. Resolve the product-specific installation detail, framing supports, jamb extensions, water/air barrier returns and protected drainage before cutting or fastening. The modeled trim/extensions are planning pieces only.',
    partIds,dependsOn:['shed-sheathing'],tools:['tape-measure','level','square'],hardware:[win.key],reviewPoint:true,
    checkMeasurement:`Check rough opening ${win.width.toFixed(3)} × ${win.height.toFixed(3)} in, exterior extension depth ${ext.toFixed(3)} in, and verify diagonal measurements against the selected product installation guide.`,
    caution:'Do not rely on these draft sections or material choices as an approved header, waterproofing, fastener, sill slope, egress or bracing design.'});
  b.check('shed.window-product-install','warning','code','Window product dimensions documented; installation held',
    `${WINDOW_SIZING_REVISION}. ${win.product.model}: frame ${win.product.frameW} × ${win.product.frameH} in, minimum rough opening ${win.product.minROWidth} × ${win.product.minROHeight} in for documented flange frame configurations. Actual product RO may need additional allowance for wraps, brackets and sill pan. Exact flange set-back, frame depth, glazing, drainage, air sealing, finish, anchorage, fasteners and Tennessee jurisdiction/local amendments unverified. No construction approval.`,
    {model:win.product.model,source:WINDOW_SIZING_SOURCE,measuredROWidthIn:win.width,measuredROHeightIn:win.height,
      exteriorBuildOutIn:measuredExtension,outerTrimZIn:exteriorZ,minimumROWidthIn:win.product.minROWidth,minimumROHeightIn:win.product.minROHeight,
      headAndJambSillFlashingPerimeterIn:2*(win.width+win.height)});
  b.check('shed.window-support','warning','structural','Window support and wall bracing unresolved',
    'King/jack/header/sill/cripple stock is actual draft geometry. No span, header load, jack count, wall bracing, wind, connection capacity or local approval is established by a fitted opening.');
}
